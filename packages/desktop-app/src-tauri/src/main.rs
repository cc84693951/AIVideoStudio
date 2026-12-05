#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use serde::Serialize;
use sha2::{Digest, Sha256};
use std::{fs, io::{Read,Write}, net::{TcpListener,TcpStream,SocketAddr}, path::{Path,PathBuf}, process::{Child, Command, Stdio}, sync::Mutex, time::{Duration,Instant,SystemTime,UNIX_EPOCH}};
use tauri::{path::BaseDirectory, Manager, RunEvent};

struct Sidecar(Mutex<Child>);
struct RuntimeEndpoints {sidecar_port:u16,gateway_port:u16,instance_id:String,local_auth_capability:String}
struct NativeInstanceLock {_file:fs::File}

fn native_data_directory(app:&tauri::App)->Result<PathBuf,Box<dyn std::error::Error>> {
    let error=match app.path().app_local_data_dir(){Ok(directory)=>return Ok(directory),Err(error)=>error};
    #[cfg(target_os="macos")]
    if let Some(account_directory)=std::env::var_os("HOME").map(PathBuf::from).filter(|directory|directory.is_absolute()){
        return Ok(account_directory.join("Library/Application Support").join(&app.config().identifier));
    }
    Err(format!("无法定位本机数据目录: {error}").into())
}

fn bundled_sidecar_directory(app:&tauri::App)->Result<PathBuf,Box<dyn std::error::Error>> {
    let node=if cfg!(windows){"node.exe"}else{"node"};
    let reason=match app.path().resolve("sidecar",BaseDirectory::Resource){
        Ok(directory) if directory.join(node).is_file()=>return Ok(directory),
        Ok(directory)=>format!("组件目录缺失: {}",directory.display()),
        Err(error)=>error.to_string()
    };
    // Resolve from the running .app as well when Tauri's early path cache is
    // unavailable, including copies installed from a mounted disk image.
    #[cfg(target_os="macos")]
    if let Ok(executable)=std::env::current_exe(){
        if let Some(macos)=executable.parent().filter(|directory|directory.file_name().is_some_and(|name|name=="MacOS")){
            if let Some(contents)=macos.parent().filter(|directory|directory.file_name().is_some_and(|name|name=="Contents")){
                let directory=contents.join("Resources/sidecar");
                if directory.join(node).is_file(){return Ok(directory);}
            }
        }
    }
    Err(format!("无法定位内置服务组件，请完整安装应用: {reason}").into())
}

fn lock_instance(app:&tauri::App)->Result<NativeInstanceLock,Box<dyn std::error::Error>> {
    let base=native_data_directory(app)?;
    let state=std::env::var_os("STUDIO_STATE_ROOT").map(std::path::PathBuf::from).unwrap_or_else(||base.join(".studio-state"));
    let state=if state.is_absolute(){state}else{base.join(state)};fs::create_dir_all(&state)?;
    let mut options=fs::OpenOptions::new();options.read(true).write(true).create(true);
    #[cfg(windows)] {use std::os::windows::fs::OpenOptionsExt;options.share_mode(0);}
    let file=options.open(state.join(".native-instance.lock")).map_err(|_|"工作台已在运行，请切换到已打开的窗口")?;
    #[cfg(unix)] {use std::os::fd::AsRawFd;if unsafe{libc::flock(file.as_raw_fd(),libc::LOCK_EX|libc::LOCK_NB)}!=0{return Err("工作台已在运行，请切换到已打开的窗口".into());}}
    Ok(NativeInstanceLock{_file:file})
}

fn launch_sidecar(app: &tauri::App, endpoints:&RuntimeEndpoints) -> Result<Child, Box<dyn std::error::Error>> {
    let mut command;
    let cwd;
    if cfg!(debug_assertions) {
        cwd = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../..").canonicalize()?;
        command = Command::new("node");
        command.args(["--import", "tsx", "packages/agent-interface/src/sidecar-server.ts"]);
    } else {
        cwd = native_data_directory(app)?;
        fs::create_dir_all(&cwd)?;
        let resource = bundled_sidecar_directory(app)?;
        command = Command::new(resource.join(if cfg!(windows){"node.exe"}else{"node"}));
        // Preserve the entry path: Node's realpath traversal can fail at an exFAT drive root.
        command.arg("--preserve-symlinks-main").arg(resource.join("sidecar.mjs")).arg("--serve");
        command.env("STUDIO_MEDIA_MODULES",resource.join("python"));
        command.env("STUDIO_BUNDLED_RUNTIME",resource.join("runtime"));
    }

    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        command.creation_flags(0x08000000);
    }
    #[cfg(unix)] {use std::os::unix::process::CommandExt;command.process_group(0);}

    let log = fs::OpenOptions::new().create(true).append(true).open(cwd.join(".sidecar.log"))?;
    let mut child=command.env("SIDECAR_PORT", endpoints.sidecar_port.to_string()).env("STUDIO_GATEWAY_PORT",endpoints.gateway_port.to_string())
        .env("STUDIO_GATEWAY_BASE",format!("http://127.0.0.1:{}",endpoints.gateway_port)).env("STUDIO_NATIVE_INSTANCE",&endpoints.instance_id)
        .env("STUDIO_LOCAL_AUTH_CAPABILITY",&endpoints.local_auth_capability).env("STUDIO_AUTO_GATEWAY","1").env("NEOWOW_ALLOW_PAID_DISPATCH","0").env("NODE_TLS_REJECT_UNAUTHORIZED","1").env("NODE_USE_SYSTEM_CA","1").current_dir(cwd)
        .stdin(Stdio::null()).stdout(log.try_clone()?).stderr(log).spawn()?;
    let deadline=Instant::now()+Duration::from_secs(90);
    while Instant::now()<deadline {
        if let Some(status)=child.try_wait()? {return Err(format!("本机服务启动失败 ({status})，请检查 .sidecar.log").into());}
        if owned_service_ready(endpoints.sidecar_port,&endpoints.instance_id,child.id()) && owned_service_ready(endpoints.gateway_port,&endpoints.instance_id,child.id()) {return Ok(child);}
        std::thread::sleep(Duration::from_millis(100));
    }
    stop_sidecar(&mut child);
    Err("本机服务启动超时，未连接其他已运行的工作台".into())
}

fn owned_service_ready(port:u16,instance:&str,pid:u32)->bool {
    let address:SocketAddr=([127,0,0,1],port).into();
    let Ok(mut stream)=TcpStream::connect_timeout(&address,Duration::from_millis(100)) else{return false;};
    let _=stream.set_read_timeout(Some(Duration::from_millis(1500)));let _=stream.set_write_timeout(Some(Duration::from_millis(500)));
    if stream.write_all(b"GET /health HTTP/1.0\r\nHost: 127.0.0.1\r\nConnection: close\r\n\r\n").is_err(){return false;}
    let mut response=String::new();if stream.take(65536).read_to_string(&mut response).is_err(){return false;}
    let Some((headers,body))=response.split_once("\r\n\r\n") else{return false;};if !headers.lines().next().unwrap_or("").contains(" 200 "){return false;}
    let Ok(value)=serde_json::from_str::<serde_json::Value>(body) else{return false;};
    value["instanceId"].as_str()==Some(instance)&&value["pid"].as_u64()==Some(pid as u64)&&value["status"].as_str()==Some("ok")
}

fn stop_sidecar(child: &mut Child) {
    if !matches!(child.try_wait(), Ok(None)) {
        return;
    }
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        let _ = Command::new("taskkill.exe")
            .args(["/PID", &child.id().to_string(), "/T", "/F"])
            .creation_flags(0x08000000)
            .stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null())
            .status();
    }
    #[cfg(unix)] unsafe{libc::kill(-(child.id() as i32),libc::SIGKILL);}
    let _ = child.kill();
    let _ = child.wait();
}

#[derive(Serialize)]
struct RuntimeContext {
    device_fingerprint: String,
    sidecar_url: String,
    gateway_url: String,
    instance_id: String,
    local_auth_capability: String,
}

/// Native Rust hardware fingerprint (compiled into native machine code for commercial anti-tamper)
#[tauri::command]
fn get_runtime_context(endpoints:tauri::State<'_,RuntimeEndpoints>) -> RuntimeContext {
    let mut host = std::env::var("COMPUTERNAME")
        .or_else(|_| std::env::var("HOSTNAME"))
        .unwrap_or_else(|_| "unknown-host".to_string());
    #[cfg(target_os="macos")]
    if let Ok(output)=Command::new("/usr/sbin/ioreg").args(["-rd1","-c","IOPlatformExpertDevice"]).output(){
        if output.status.success(){
            if let Some(uuid)=String::from_utf8_lossy(&output.stdout).lines().find(|line|line.contains("\"IOPlatformUUID\"")).and_then(|line|line.split('"').nth(3)){
                if uuid.len()>=16{host=uuid.to_string();}
            }
        }
    }
    let arch = std::env::consts::ARCH;
    let os = std::env::consts::OS;

    let mut hasher = Sha256::new();
    hasher.update(format!("STUDIO_HW_V1::{host}::{os}::{arch}").as_bytes());
    let digest = hex::encode(hasher.finalize());

    RuntimeContext {
        device_fingerprint: format!("hw_{}", &digest[..20]),
        sidecar_url: format!("http://127.0.0.1:{}",endpoints.sidecar_port),
        gateway_url: format!("http://127.0.0.1:{}",endpoints.gateway_port),
        instance_id: endpoints.instance_id.clone(),
        local_auth_capability: endpoints.local_auth_capability.clone(),
    }
}

#[tauri::command]
#[cfg(target_os = "macos")]
async fn pick_local_media(kind: String) -> Result<String, String> {
    let extensions = match kind.as_str(){
        "audio"=>vec!["wav","mp3","m4a","flac","aac","ogg"],
        "video"=>vec!["mp4","mov","mkv","webm"],
        "image"=>vec!["png","jpg","jpeg","webp"],
        "visual"=>vec!["png","jpg","jpeg","webp","mp4","mov","mkv","webm"],
        "media"=>vec!["wav","mp3","m4a","flac","aac","ogg","mp4","mov","mkv","webm"],
        _=>return Err("Unsupported media".into())
    };
    tauri::async_runtime::spawn_blocking(move ||Ok(rfd::FileDialog::new().add_filter("Media",&extensions).pick_file().map(|p|p.to_string_lossy().into_owned()).unwrap_or_default())).await.map_err(|e|e.to_string())?
}

#[tauri::command]
#[cfg(not(target_os = "macos"))]
async fn pick_local_media(kind: String) -> Result<String, String> {
    let filter = match kind.as_str() {
        "audio" => "Audio|*.wav;*.mp3;*.m4a;*.flac;*.aac;*.ogg",
        "video" => "Video|*.mp4;*.mov;*.mkv;*.webm",
        "media" => "Media|*.wav;*.mp3;*.m4a;*.flac;*.aac;*.ogg;*.mp4;*.mov;*.mkv;*.webm",
        "image" => "Image|*.png;*.jpg;*.jpeg;*.webp",
        "visual" => "Visual|*.png;*.jpg;*.jpeg;*.webp;*.mp4;*.mov;*.mkv;*.webm",
        _ => return Err("Unsupported media".into()),
    };
    let script = format!("[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false); Add-Type -AssemblyName System.Windows.Forms; $d=New-Object Windows.Forms.OpenFileDialog; $d.Filter='{filter}'; if($d.ShowDialog() -eq 'OK'){{[Console]::Write($d.FileName)}}; $d.Dispose()");
    tauri::async_runtime::spawn_blocking(move || {
        let mut cmd = Command::new("powershell.exe");
        #[cfg(windows)] {
            use std::os::windows::process::CommandExt;
            cmd.creation_flags(0x08000000);
        }
        let output = cmd.args(["-NoProfile","-STA","-Command",&script]).output().map_err(|e| e.to_string())?;
        if !output.status.success() { return Err("File picker failed".to_string()); }
        Ok(String::from_utf8_lossy(&output.stdout).into_owned())
    }).await.map_err(|e| e.to_string())?
}

#[tauri::command]
fn reveal_local_file(file: String) -> Result<(), String> {
    let selected = Path::new(&file);
    if !selected.is_absolute() || !selected.is_file() || file.starts_with(r"\\") {
        return Err("Local file does not exist".into());
    }
    #[cfg(windows)] let mut command = {let mut c=Command::new("explorer.exe");c.arg(format!("/select,{}",selected.to_string_lossy()));c};
    #[cfg(target_os="macos")] let mut command = {let mut c=Command::new("open");c.arg("-R").arg(selected);c};
    #[cfg(not(any(windows,target_os="macos")))] let mut command = {let mut c=Command::new("xdg-open");c.arg(selected.parent().ok_or("Missing parent")?);c};
    command.spawn().map_err(|error| error.to_string())?;
    Ok(())
}

fn main() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![get_runtime_context, pick_local_media, reveal_local_file])
        .setup(|app| {
            #[cfg(unix)] {let handle=app.handle().clone();ctrlc::set_handler(move ||handle.exit(0))?;}
            app.manage(lock_instance(app)?);
            let sidecar_listener=TcpListener::bind(("127.0.0.1",0))?;let gateway_listener=TcpListener::bind(("127.0.0.1",0))?;
            let sidecar_port=sidecar_listener.local_addr()?.port();let gateway_port=gateway_listener.local_addr()?.port();
            let mut hasher=Sha256::new();hasher.update(format!("{}::{:?}::{sidecar_port}::{gateway_port}",std::process::id(),SystemTime::now().duration_since(UNIX_EPOCH)?).as_bytes());
            let mut capability=[0u8;32];getrandom::fill(&mut capability).map_err(|_|"无法生成原生连接凭据")?;
            let endpoints=RuntimeEndpoints{sidecar_port,gateway_port,instance_id:hex::encode(hasher.finalize()),local_auth_capability:hex::encode(capability)};
            drop(sidecar_listener);drop(gateway_listener);
            let child=launch_sidecar(app,&endpoints)?;app.manage(endpoints);app.manage(Sidecar(Mutex::new(child)));
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("error building AI Video Studio Tauri application")
        .run(|app, event| {
            if let RunEvent::Exit = event {
                if let Some(sidecar) = app.try_state::<Sidecar>() {
                    if let Ok(mut child) = sidecar.0.lock() {
                        stop_sidecar(&mut child);
                    }
                }
            }
        });
}

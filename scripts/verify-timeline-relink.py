import sys,json,csv
from pathlib import Path
sys.path.insert(0,str(Path(".timeline-verification").resolve()))
import opentimelineio as otio
root=Path(sys.argv[1]);timeline=otio.adapters.read_from_file(str(root/"timeline.otio"))
clips=list(timeline.find_clips());assert clips
for clip in clips:
 assert clip.name=="Source Video.mp4"
 assert clip.media_reference.target_url=="Source%20Video.mp4"
 assert not clip.media_reference.target_url.startswith("file:")
back=otio.adapters.read_from_string(otio.adapters.write_to_string(timeline,adapter_name="otio_json"),adapter_name="otio_json");assert len(list(back.find_clips()))==len(clips)
edl=otio.adapters.read_from_file(str(root/"timeline.edl"),adapter_name="cmx_3600",rate=25);assert list(edl.find_clips())
rows=list(csv.DictReader((root/"review sheet.csv").open(encoding="utf-8-sig")));assert rows and all(row["source"]=="Source Video.mp4" for row in rows)
for file in [root/"timeline.otio",root/"timeline.edl",root/"review sheet.csv"]:assert str(root) not in file.read_text("utf8")
print("PASS official OTIO and CMX3600 parsing, round-trip and relative source filenames")

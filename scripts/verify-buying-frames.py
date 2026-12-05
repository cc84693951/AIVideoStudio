import os,cv2,numpy as np
from pathlib import Path
def read_image(name):return cv2.imdecode(np.frombuffer(Path(os.environ[name]).read_bytes(),dtype=np.uint8),cv2.IMREAD_COLOR)
qr=read_image("STUDIO_QR_IMAGE");before=read_image("STUDIO_FRAME_BEFORE");after=read_image("STUDIO_FRAME_AFTER")
detector=cv2.QRCodeDetector();wanted=os.environ["STUDIO_SHOP_LINK"]
assert detector.detectAndDecode(qr)[0]==wanted
assert detector.detectAndDecode(before)[0]==""
assert detector.detectAndDecode(after)[0]==wanted
assert abs(float(before.mean())-128)<10
print("PASS PNG QR and final frame QR decode to same tracked URL; no QR in earlier frames")

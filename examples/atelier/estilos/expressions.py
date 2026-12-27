"""Render the facial controls with the Atelier cameras. Never edit the source GLB."""
from copy import deepcopy
import json
import os
from pathlib import Path
import runpy
import struct
import sys
from tempfile import TemporaryDirectory

poses = {
    "Rest": {},
    "Wink": {"eyeBlinkLeft": 1, "mouthSmile": 0.62, "browOuterUpRight": 0.32},
    "Smile": {"eyeBlinkLeft": 1, "eyeBlinkRight": 1, "mouthSmile": 0.84, "jawOpen": 0.56},
    "Rounded": {"viseme_O": 0.86, "browInnerUp": 0.7},
}


def preview(source, destination):
    """Give four copies of Idle their own constant facial weight tracks."""
    data = source.read_bytes()
    length = struct.unpack_from("<I", data, 12)[0]
    doc = json.loads(data[20:20 + length])
    binary = bytearray(data[28 + length:])
    names = doc["meshes"][0]["extras"]["targetNames"]
    idle = next(clip for clip in doc["animations"] if clip["name"] == "Idle")
    track = next(ch["sampler"] for ch in idle["channels"] if ch["target"]["path"] == "weights")
    sample = idle["samplers"][track]
    count = doc["accessors"][sample["input"]]["count"]
    doc["animations"] = []
    for name, controls in poses.items():
        weights = [0.0] * len(names)
        for key, value in controls.items():
            weights[names.index(key)] = value
        chunk = struct.pack(f"<{len(names)}f", *weights) * count
        clip = deepcopy(idle)
        clip["name"] = name
        clip["samplers"][track]["output"] = len(doc["accessors"])
        doc["accessors"].append({
            "bufferView": len(doc["bufferViews"]), "componentType": 5126,
            "type": "SCALAR", "count": count * len(names),
        })
        doc["bufferViews"].append({"buffer": 0, "byteOffset": len(binary), "byteLength": len(chunk)})
        binary.extend(chunk)
        doc["animations"].append(clip)
    doc["buffers"][0]["byteLength"] = len(binary)
    header = json.dumps(doc, separators=(",", ":")).encode()
    header += b" " * (-len(header) % 4)
    destination.write_bytes(
        struct.pack("<4sII", b"glTF", 2, 28 + len(header) + len(binary))
        + struct.pack("<I4s", len(header), b"JSON") + header
        + struct.pack("<I4s", len(binary), b"BIN\0") + binary
    )


source = Path(sys.argv[sys.argv.index("--") + 1]).resolve()
camera = Path(__file__).resolve().parents[1] / "src" / "camaras.py"
with TemporaryDirectory() as folder:
    actor = Path(folder) / "Controls.glb"
    preview(source, actor)
    os.environ.update(
        CLIPS=",".join(name + "@10" for name in poses),
        RENDER_NAME=source.stem + "-expressions",
        OUTPUT_DIR=os.environ.get("OUTPUT_DIR", str(source.parent)),
        PANEL_WIDTH="1",
    )
    sys.argv = [str(camera), "--", str(actor), "face", ".356", "1.545", "445", "0", "0", "0", "0"]
    runpy.run_path(str(camera), run_name="__main__")

"""Write the cleaned spirit-realm mesh with the newly painted base atlas."""

from __future__ import annotations

import argparse
import json
import struct
from pathlib import Path

import numpy as np

from build_spirit_model import GUIDE_ATLAS, OUT, ROOT, SOURCE, accessor_array, geometry_mask, read_glb


def write_textured_glb(out: Path, idx, pos, uv, normal, atlas_bytes: bytes, quiet: bool = False):
    idx = idx.astype("<u4").reshape(-1)
    pos = pos.astype("<f4")
    uv = uv.astype("<f4")
    normal = normal.astype("<f4")
    chunks = []
    views = []

    def add(arr, target=None):
        raw = arr.tobytes()
        pad = (-len(raw)) % 4
        offset = sum(len(c) for c in chunks)
        chunks.append(raw + b"\x00" * pad)
        view = {"buffer": 0, "byteOffset": offset, "byteLength": len(raw)}
        if target is not None:
            view["target"] = target
        views.append(view)
        return len(views) - 1

    v_idx = add(idx, 34963)
    v_pos = add(pos, 34962)
    v_uv = add(uv, 34962)
    v_nrm = add(normal, 34962)
    v_img = add(np.frombuffer(atlas_bytes, dtype=np.uint8))
    binary = b"".join(chunks)
    if len(binary) % 4:
        binary += b"\x00" * (4 - len(binary) % 4)

    doc = {
        "asset": {"version": "2.0", "generator": "Spirit Realm atlas repaint build"},
        "scene": 0,
        "scenes": [{"nodes": [0]}],
        "nodes": [
            {"name": "world", "children": [1]},
            {"name": "spirit-realm", "mesh": 0, "matrix": [2.0, 0, 0, 0, 0, 2.0, 0, 0, 0, 0, 2.0, 0, 0, 0, 0, 1]},
        ],
        "meshes": [
            {
                "name": "spirit-realm-repainted-mesh",
                "primitives": [
                    {
                        "attributes": {"POSITION": 1, "TEXCOORD_0": 2, "NORMAL": 3},
                        "indices": 0,
                        "material": 0,
                    }
                ],
            }
        ],
        "materials": [
            {
                "name": "Spirit_Repainted_Atlas",
                "doubleSided": True,
                "pbrMetallicRoughness": {
                    "baseColorFactor": [1.0, 1.0, 1.0, 1.0],
                    "baseColorTexture": {"index": 0},
                    "metallicFactor": 0.08,
                    "roughnessFactor": 0.82,
                },
            }
        ],
        "textures": [{"name": "Spirit_Repainted_BaseTex", "source": 0, "sampler": 0}],
        "images": [{"name": "Spirit_Repainted_Base", "bufferView": v_img, "mimeType": "image/jpeg"}],
        "samplers": [{"magFilter": 9729, "minFilter": 9987, "wrapS": 10497, "wrapT": 10497}],
        "accessors": [
            {"bufferView": v_idx, "componentType": 5125, "count": int(idx.size), "type": "SCALAR"},
            {"bufferView": v_pos, "componentType": 5126, "count": len(pos), "type": "VEC3"},
            {"bufferView": v_uv, "componentType": 5126, "count": len(uv), "type": "VEC2"},
            {"bufferView": v_nrm, "componentType": 5126, "count": len(normal), "type": "VEC3"},
        ],
        "bufferViews": views,
        "buffers": [{"byteLength": len(binary)}],
    }
    json_raw = json.dumps(doc, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    json_raw += b" " * ((4 - len(json_raw) % 4) % 4)
    glb = b"glTF" + struct.pack("<II", 2, 12 + 8 + len(json_raw) + 8 + len(binary))
    glb += struct.pack("<I4s", len(json_raw), b"JSON") + json_raw
    glb += struct.pack("<I4s", len(binary), b"BIN\x00") + binary
    out.write_bytes(glb)
    if not quiet:
        print(f"wrote {out} ({len(glb)/1024/1024:.2f} MB) — {len(idx)//3} tris, {len(pos)} verts")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--source", type=Path, default=SOURCE)
    ap.add_argument("--atlas", type=Path, default=ROOT / "scripts" / "generated" / "spirit-repainted-base.jpg")
    ap.add_argument("--out", type=Path, default=OUT)
    args = ap.parse_args()
    doc, binary = read_glb(args.source)
    idx, _pos2, _roots, _uniq, keep = geometry_mask(doc, binary)
    pos = accessor_array(doc, binary, 1)
    uv = accessor_array(doc, binary, 2)
    normal = accessor_array(doc, binary, 3)
    atlas_bytes = args.atlas.read_bytes()
    write_textured_glb(args.out, idx, pos, uv, normal, atlas_bytes)


if __name__ == "__main__":
    main()

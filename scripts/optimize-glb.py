"""Downsample the two baked 4096 px atlases in the supplied GLB to 2048 px.

Geometry, normals, UVs, indices and material factors are untouched; only the
image bufferViews are re-encoded. Opaque atlases are stored as high-quality
JPEG (matching the source's opaque RGB content); atlases with alpha stay PNG.
Run from the repository root:

    python scripts/optimize-glb.py mesh_textured_pbr.glb public/models/spirit-realm.glb
"""
from __future__ import annotations

import io
import json
import struct
import sys
from pathlib import Path

from PIL import Image


def read_glb(path: Path):
    data = path.read_bytes()
    magic, version, total = struct.unpack_from("<4sII", data, 0)
    assert magic == b"glTF" and version == 2, "expected a glTF 2.0 binary"
    offset = 12
    chunks = []
    while offset < total:
        length, kind = struct.unpack_from("<II", data, offset)
        chunks.append((kind, data[offset + 8 : offset + 8 + length]))
        offset += 8 + length
    assert chunks[0][0] == 0x4E4F534A and chunks[1][0] == 0x004E4942
    return json.loads(chunks[0][1]), bytearray(chunks[1][1])


def write_glb(path: Path, doc: dict, binary: bytes):
    json_bytes = json.dumps(doc, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    json_bytes += b" " * ((4 - len(json_bytes) % 4) % 4)
    binary = bytes(binary) + b"\x00" * ((4 - len(binary) % 4) % 4)
    total = 12 + 8 + len(json_bytes) + 8 + len(binary)
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("wb") as handle:
        handle.write(struct.pack("<4sII", b"glTF", 2, total))
        handle.write(struct.pack("<II", len(json_bytes), 0x4E4F534A))
        handle.write(json_bytes)
        handle.write(struct.pack("<II", len(binary), 0x004E4942))
        handle.write(binary)


def main(src: str, dst: str, edge: int = 2048):
    doc, binary = read_glb(Path(src))
    views = doc["bufferViews"]
    replacements: dict[int, bytes] = {}
    for image in doc.get("images", []):
        view_index = image.get("bufferView")
        if view_index is None:
            continue
        view = views[view_index]
        start = view.get("byteOffset", 0)
        original = bytes(binary[start : start + view["byteLength"]])
        img = Image.open(io.BytesIO(original))
        mode = img.mode
        if max(img.size) <= edge:
            continue
        resized = img.resize((edge, edge), Image.Resampling.LANCZOS)
        out = io.BytesIO()
        if "A" in resized.getbands():
            resized.save(out, format="PNG", optimize=True)
            image["mimeType"] = "image/png"
            encoded = "PNG"
        else:
            resized.save(out, format="JPEG", quality=90, subsampling=0, optimize=True)
            image["mimeType"] = "image/jpeg"
            encoded = "JPEG"
        replacements[view_index] = out.getvalue()
        print(f"{image.get('name', view_index)}: {img.size} {mode} {len(original):,} B -> {resized.size} {encoded} {len(replacements[view_index]):,} B")

    rebuilt = bytearray()
    new_views = []
    for index, view in enumerate(views):
        start = view.get("byteOffset", 0)
        raw = replacements.get(index, bytes(binary[start : start + view["byteLength"]]))
        while len(rebuilt) % 4:
            rebuilt.append(0)
        next_view = dict(view)
        next_view["byteOffset"] = len(rebuilt)
        next_view["byteLength"] = len(raw)
        rebuilt += raw
        new_views.append(next_view)

    doc["bufferViews"] = new_views
    doc["buffers"][0]["byteLength"] = len(rebuilt)
    write_glb(Path(dst), doc, rebuilt)
    print(f"wrote {dst}: {Path(dst).stat().st_size:,} bytes (source {Path(src).stat().st_size:,})")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2], int(sys.argv[3]) if len(sys.argv) > 3 else 2048)

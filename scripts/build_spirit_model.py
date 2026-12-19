"""Rebuild the supplied spirit-realm GLB for the site.

The supplied scan/sketch is used only as a sculptural blueprint. This script:
  * drops the malformed lollipop figures on the deck/tea pavilion,
  * cuts the upside-down hanging lamp under the rear boulder shelf,
  * paints the mesh with its own palette (no texture from the source GLB),
  * writes an optimised GLB for Three.js.
"""

from __future__ import annotations

import argparse
import json
import struct
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
SOURCE = ROOT / "mesh_textured_pbr.glb"
GUIDE_ATLAS = ROOT / "analysis" / "atlas-opt-base.jpg"
OUT = ROOT / "public" / "models" / "spirit-realm.glb"

# Representative vertices for the components identified with raycast hits
# against the supplied mesh (component numbering depends on union-find order,
# vertex ids do not).
DROP_SEED_VERTICES = {
    214119,  # deck: white ball "head"
    323266,  # deck: striped stem + blue foot
    327749,  # tea pavilion: white oval "head"
    327502,  # tea pavilion: thin stem
    282058,  # tiny teardrop dangling under the rear shelf
}
SHELF_SEED_VERTEX = 123969  # shelf rock, with the inverted hanging lamp fused below

# The scan's object shells are split into many little UV islands, so a single
# raycast only finds one patch of a figure. Remove every island whose complete
# bounding box sits inside one of these tight columns (deck/tea lollipop
# figures and the standalone pieces of the hanging lamp).
DROP_BOXES = (
    ((0.42, 1.42, 1.79), (0.725, 2.62, 2.08)),   # deck figure
    ((-0.975, 1.72, 2.86), (-0.735, 2.42, 3.115)),  # tea-pavilion figure
    ((-3.04, 4.20, -0.66), (-2.54, 5.50, -0.17)),  # hanging lamp islands
)


def read_glb(path: Path):
    raw = path.read_bytes()
    magic, version, _ = struct.unpack_from("<4sII", raw, 0)
    assert magic == b"glTF" and version == 2
    jlen, jtype = struct.unpack_from("<I4s", raw, 12)
    assert jtype == b"JSON"
    doc = json.loads(raw[20 : 20 + jlen])
    blen, btype = struct.unpack_from("<I4s", raw, 20 + jlen)
    assert btype == b"BIN\x00"
    binary = raw[28 + jlen : 28 + jlen + blen]
    return doc, binary


def accessor_array(doc, binary, number):
    acc = doc["accessors"][number]
    view = doc["bufferViews"][acc["bufferView"]]
    start = view.get("byteOffset", 0) + acc.get("byteOffset", 0)
    comps = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}[acc["type"]]
    dtype = {5126: "<f4", 5123: "<u2", 5125: "<u4"}[acc["componentType"]]
    size = np.dtype(dtype).itemsize * comps
    stride = view.get("byteStride", size)
    arr = np.ndarray(
        (acc["count"], comps),
        dtype=dtype,
        buffer=binary,
        offset=start,
        strides=(stride, np.dtype(dtype).itemsize),
    )
    return arr.copy()


def srgb_to_linear(c):
    c = np.asarray(c, dtype=np.float64)
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def rgb_to_lab(rgb):
    rgb = rgb.astype(np.float64) / 255.0
    lin = np.where(rgb <= 0.04045, rgb / 12.92, ((rgb + 0.055) / 1.055) ** 2.4)
    mat = np.array(
        [
            [0.4124564, 0.3575761, 0.1804375],
            [0.2126729, 0.7151522, 0.0721750],
            [0.0193339, 0.1191920, 0.9503041],
        ]
    )
    xyz = lin @ mat.T
    xyz = xyz / np.array([0.95047, 1.0, 1.08883])
    f = np.where(xyz > 0.008856, np.cbrt(xyz), 7.787 * xyz + 16 / 116)
    return np.stack((116 * f[..., 1] - 16, 500 * (f[..., 0] - f[..., 1]), 200 * (f[..., 1] - f[..., 2])), axis=-1)


def kmeans(points, k, iterations=28, seed=11):
    rng = np.random.default_rng(seed)
    centers = points[rng.choice(len(points), k, replace=False)].copy()
    for _ in range(iterations):
        labels = assign(points, centers)
        for j in range(k):
            part = points[labels == j]
            if len(part):
                centers[j] = part.mean(axis=0)
    return centers


def assign(points, centers):
    out = np.empty(len(points), dtype=np.int32)
    for start in range(0, len(points), 40_000):
        chunk = points[start : start + 40_000]
        d = ((chunk[:, None, :] - centers[None, :, :]) ** 2).sum(axis=2)
        out[start : start + 40_000] = d.argmin(axis=1)
    return out


def site_coordinates(pos):
    # pos is already ×2 from the node matrix; the old scene wrapper applies 5.6.
    return np.column_stack((-pos[:, 2] * 5.6, pos[:, 1] * 5.6 + 5.95, pos[:, 0] * 5.6))


def geometry_mask(doc, binary, quiet=False):
    idx = accessor_array(doc, binary, 0).reshape(-1, 3)
    pos = accessor_array(doc, binary, 1) * 2.0
    n = len(pos)
    parent = np.arange(n, dtype=np.int32)
    rank = np.ones(n, dtype=np.int32)

    def find(x):
        while parent[x] != x:
            parent[x] = parent[parent[x]]
            x = parent[x]
        return x

    for col in (0, 1, 2):
        for a, b in zip(idx[:, col - 1] if col else idx[:, 0], idx[:, col]):
            ra, rb = find(int(a)), find(int(b))
            if ra != rb:
                if rank[ra] < rank[rb]:
                    ra, rb = rb, ra
                parent[rb] = ra
                rank[ra] += rank[rb]
    roots = np.array([find(i) for i in range(n)], dtype=np.int32)
    uniq = np.unique(roots)
    site = site_coordinates(pos)
    drop_roots = {int(roots[v]) for v in DROP_SEED_VERTICES}
    order = np.argsort(roots, kind="stable")
    sorted_roots = roots[order]
    starts = np.searchsorted(sorted_roots, uniq)
    bmin = np.minimum.reduceat(site[order], starts)
    bmax = np.maximum.reduceat(site[order], starts)
    for lo, hi in DROP_BOXES:
        inside = (bmin >= np.asarray(lo)).all(axis=1) & (bmax <= np.asarray(hi)).all(axis=1)
        drop_roots.update(int(r) for r in uniq[inside])
    shelf_root = int(roots[SHELF_SEED_VERTEX])

    tri_roots = roots[idx]
    bad = np.isin(tri_roots, list(drop_roots)).any(axis=1)

    # Cut the fused hanging lamp beneath the stone shelf: a narrow prism around
    # the capsule, below the shelf underside. The shelf itself is kept intact.
    tri_site = site[idx]
    centroid = tri_site.mean(axis=1)
    lamp_prism = (
        (centroid[:, 1] < 5.65)
        & (centroid[:, 0] > -3.12)
        & (centroid[:, 0] < -2.58)
        & (centroid[:, 2] > -0.56)
        & (centroid[:, 2] < -0.02)
    )
    in_shelf = (tri_roots == shelf_root).all(axis=1)
    cut_lamp = in_shelf & lamp_prism
    keep = ~(bad | cut_lamp)
    if not quiet:
        print(f"triangles: {len(idx)} total, {bad.sum()} removed as figures/drop, {cut_lamp.sum()} cut as lamp, {keep.sum()} kept")
    return idx[keep], pos, roots, uniq, keep


def sample_atlas(uv, atlas):
    h, w = atlas.shape[:2]
    # glTF UV (0,0) maps to the top-left texel when loaded by glTF loaders.
    x = np.clip(uv[:, 0] * (w - 1), 0, w - 1)
    y = np.clip(uv[:, 1] * (h - 1), 0, h - 1)
    x0 = np.floor(x).astype(np.int32)
    y0 = np.floor(y).astype(np.int32)
    x1 = np.minimum(x0 + 1, w - 1)
    y1 = np.minimum(y0 + 1, h - 1)
    fx = (x - x0)[:, None]
    fy = (y - y0)[:, None]
    a = atlas[y0, x0] * (1 - fx) + atlas[y0, x1] * fx
    b = atlas[y1, x0] * (1 - fx) + atlas[y1, x1] * fx
    return a * (1 - fy) + b * fy


def paint_vertex_palette(pos, uv, idx, atlas, k=26, quiet=False):
    arr = np.asarray(atlas)
    # A softened sample discards the baked high-frequency illustration; only
    # the colour/material regions guide our own re-painted palette.
    guide = Image.fromarray(arr).filter(ImageFilter.GaussianBlur(2.4))
    sampled = sample_atlas(uv, np.asarray(guide))
    rng = np.random.default_rng(20261219)
    subset = sampled[rng.choice(len(sampled), 70_000, replace=False)]
    centers_lab = kmeans(rgb_to_lab(subset), k, iterations=30)
    labels = assign(rgb_to_lab(sampled), centers_lab)
    # Centres are converted back through the average sRGB of their members so
    # the palette stays faithful to each material family.
    palette = np.zeros((k, 3), dtype=np.float64)
    for j in range(k):
        part = sampled[labels == j]
        palette[j] = part.mean(axis=0) if len(part) else 128
    if not quiet:
        counts = np.bincount(labels, minlength=k)
        for j in np.argsort(-counts):
            print(f"  palette {j:02d} #{int(palette[j,0]):02x}{int(palette[j,1]):02x}{int(palette[j,2]):02x}  {counts[j]/len(labels)*100:5.1f}%")
    return palette, labels


def write_glb(path, idx, pos_local, uv, normal, colors_linear, material_name="Spirit_Repainted", quiet=False):
    """Write a compact GLB containing geometry + RGBA8 vertex colours."""
    idx = idx.astype("<u4")
    pos_local = pos_local.astype("<f4")
    uv = uv.astype("<f4")
    normal = normal.astype("<f4")
    rgba = np.empty((len(colors_linear), 4), dtype=np.uint8)
    rgba[:, :3] = np.clip(np.round(np.clip(colors_linear, 0, 1) * 255.0), 0, 255).astype(np.uint8)
    rgba[:, 3] = 255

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

    v_idx = add(idx.reshape(-1), 34963)
    v_pos = add(pos_local, 34962)
    v_uv = add(uv, 34962)
    v_nrm = add(normal, 34962)
    v_col = add(rgba, 34962)
    binary = b"".join(chunks)
    if len(binary) % 4:
        binary += b"\x00" * (4 - len(binary) % 4)

    doc = {
        "asset": {"version": "2.0", "generator": "Spirit Realm repaint build"},
        "scene": 0,
        "scenes": [{"nodes": [0]}],
        "nodes": [
            {"name": "world", "children": [1]},
            {"name": "spirit-realm", "mesh": 0, "matrix": [2.0, 0, 0, 0, 0, 2.0, 0, 0, 0, 0, 2.0, 0, 0, 0, 0, 1]},
        ],
        "meshes": [
            {
                "name": "spirit-realm-painted-mesh",
                "primitives": [
                    {
                        "attributes": {"POSITION": 1, "TEXCOORD_0": 2, "NORMAL": 3, "COLOR_0": 4},
                        "indices": 0,
                        "material": 0,
                    }
                ],
            }
        ],
        "materials": [
            {
                "name": material_name,
                "doubleSided": True,
                "pbrMetallicRoughness": {"metallicFactor": 0.04, "roughnessFactor": 0.82},
            }
        ],
        "accessors": [
            {"bufferView": v_idx, "componentType": 5125, "count": int(idx.size), "type": "SCALAR"},
            {"bufferView": v_pos, "componentType": 5126, "count": len(pos_local), "type": "VEC3"},
            {"bufferView": v_uv, "componentType": 5126, "count": len(uv), "type": "VEC2"},
            {"bufferView": v_nrm, "componentType": 5126, "count": len(normal), "type": "VEC3"},
            {
                "bufferView": v_col,
                "componentType": 5121,
                "normalized": True,
                "count": len(rgba),
                "type": "VEC4",
            },
        ],
        "bufferViews": views,
        "buffers": [{"byteLength": len(binary)}],
    }
    json_raw = json.dumps(doc, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    json_raw += b" " * ((4 - len(json_raw) % 4) % 4)
    glb = b"glTF" + struct.pack("<II", 2, 12 + 8 + len(json_raw) + 8 + len(binary))
    glb += struct.pack("<I4s", len(json_raw), b"JSON") + json_raw
    glb += struct.pack("<I4s", len(binary), b"BIN\x00") + binary
    path.write_bytes(glb)
    if not quiet:
        print(f"wrote {path} ({len(glb)/1024/1024:.2f} MB) — {len(idx)} tris, {len(pos_local)} verts")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", type=Path, default=OUT)
    ap.add_argument("--k", type=int, default=26)
    ap.add_argument("--source", type=Path, default=SOURCE)
    ap.add_argument("--guide", type=Path, default=GUIDE_ATLAS)
    args = ap.parse_args()

    doc, binary = read_glb(args.source)
    idx_keep, pos2, roots, uniq, keep = geometry_mask(doc, binary)
    pos_local = accessor_array(doc, binary, 1)
    uv = accessor_array(doc, binary, 2)
    normal = accessor_array(doc, binary, 3)

    atlas = Image.open(args.guide).convert("RGB")
    atlas = atlas.resize((1024, 1024), Image.Resampling.LANCZOS)
    palette, labels = paint_vertex_palette(pos_local, uv, idx_keep, atlas, k=args.k)
    rgb_srgb = palette[labels] / 255.0
    colors_linear = srgb_to_linear(rgb_srgb)

    # A faint per-vertex gouache grain breaks up flat planes while staying
    # deterministic and independent of any source texture pixels.
    site = site_coordinates(pos2)
    grain = (
        np.sin(site[:, 0] * 23.0 + site[:, 1] * 17.0) * 0.018
        + np.sin(site[:, 2] * 31.0 - site[:, 1] * 13.0 + site[:, 0] * 11.0) * 0.014
    )
    colors_linear = np.clip(colors_linear * (1.0 + grain[:, None]), 0.0, 1.0)
    write_glb(args.out, idx_keep, pos_local, uv, normal, colors_linear)


if __name__ == "__main__":
    main()

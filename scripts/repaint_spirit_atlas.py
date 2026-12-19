"""Repaint the spirit-realm UV atlas from a small hand-tuned palette.

The source atlas is used only as a low-frequency colour map.  Every output
pixel is re-quantised to a 36-swatch palette, ink-outlined at swatch borders,
and given a deterministic gouache/paper grain.  No source pixel is copied.
"""

from __future__ import annotations

import argparse
import colorsys
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

from build_spirit_model import ROOT, assign, kmeans, rgb_to_lab


def grade_palette(palette: np.ndarray, saturation: float, value: float, warm: float) -> np.ndarray:
    out = palette.copy()
    for i, rgb in enumerate(palette / 255.0):
        h, s, v = colorsys.rgb_to_hsv(*np.clip(rgb, 0, 1))
        s = min(1.0, s * saturation)
        v = min(1.0, v * value)
        r, g, b = colorsys.hsv_to_rgb(h, s, v)
        out[i] = np.clip(np.array([r + warm, g + warm * 0.35, b - warm * 0.6]) * 255, 0, 255)
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--guide", type=Path, default=ROOT / "analysis" / "atlas-opt-base.jpg")
    ap.add_argument("--out", type=Path, default=ROOT / "scripts" / "generated" / "spirit-repainted-base.jpg")
    ap.add_argument("--size", type=int, default=2048)
    ap.add_argument("--k", type=int, default=42)
    ap.add_argument("--saturation", type=float, default=1.09)
    ap.add_argument("--value", type=float, default=0.87)
    ap.add_argument("--warm", type=float, default=0.003)
    ap.add_argument("--edge", type=float, default=0.045)
    args = ap.parse_args()

    guide = Image.open(args.guide).convert("RGB").resize((args.size, args.size), Image.Resampling.LANCZOS)
    guide = guide.filter(ImageFilter.GaussianBlur(0.9))
    guide_arr = np.asarray(guide)

    rng = np.random.default_rng(20261219)
    sample = guide_arr.reshape(-1, 3)
    subset = sample[rng.choice(len(sample), 90_000, replace=False)]
    centers_lab = kmeans(rgb_to_lab(subset), args.k, iterations=32)
    palette = np.zeros((args.k, 3), dtype=np.float64)
    # First pass labels on the sample's owning pixels is too sparse; label the
    # entire guide once and average each swatch to keep material families true.
    flat_lab = rgb_to_lab(sample)
    labels_all = np.empty(len(sample), dtype=np.int32)
    for s in range(0, len(sample), 160_000):
        labels_all[s : s + 160_000] = assign(flat_lab[s : s + 160_000], centers_lab)
    for j in range(args.k):
        part = sample[labels_all == j]
        palette[j] = part.mean(axis=0) if len(part) else 128
    graded = grade_palette(palette, args.saturation, args.value, args.warm)
    # Snap each original swatch to its graded replacement.
    image = graded[labels_all].reshape(args.size, args.size, 3).astype(np.float32)
    print(f"swatches: {args.k}; source guide {args.guide.name}; output {args.out.name}")

    # Ink-like swatch borders, kept thin and irregular by the value noise below.
    lab_img = labels_all.reshape(args.size, args.size)
    edge = np.zeros_like(lab_img, dtype=bool)
    edge[:, :-1] |= lab_img[:, :-1] != lab_img[:, 1:]
    edge[:-1, :] |= lab_img[:-1, :] != lab_img[1:, :]
    edge[:-1, :-1] |= lab_img[:-1, :-1] != lab_img[1:, 1:]
    edge_mask = edge.astype(np.float32)[..., None]
    image *= 1.0 - args.edge * edge_mask

    # Deterministic gouache dry-brush and paper fibre: no source detail here.
    h, w = image.shape[:2]
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    brush = (
        np.sin(xx * 0.061 + yy * 0.017 + np.sin(yy * 0.009) * 2.2) * 0.012
        + np.sin(xx * 0.021 - yy * 0.073 + np.sin(xx * 0.013) * 1.7) * 0.009
    )
    fibre_rng = np.random.default_rng(314159)
    coarse = fibre_rng.normal(0.0, 1.0, (h // 4 + 1, w // 4 + 1)).astype(np.float32)
    coarse_img = Image.fromarray(np.uint8(np.clip(coarse * 26 + 128, 0, 255))).resize((w, h), Image.Resampling.BICUBIC)
    coarse_f = (np.asarray(coarse_img).astype(np.float32) - 128.0) / 255.0
    fine = fibre_rng.normal(0.0, 1.0, (h, w)).astype(np.float32)
    grain = 1.0 + brush + coarse_f * 0.024 + fine * 0.004
    image *= grain[..., None]

    args.out.parent.mkdir(parents=True, exist_ok=True)
    out = Image.fromarray(np.uint8(np.clip(image, 0, 255)), mode="RGB")
    out.save(args.out, quality=88, subsampling=0, optimize=True)
    # Small overview for quick review.
    out.resize((1024, 1024), Image.Resampling.LANCZOS).save(args.out.with_name(args.out.stem + "-preview.jpg"), quality=86)
    print("wrote", args.out, args.out.stat().st_size)


if __name__ == "__main__":
    main()

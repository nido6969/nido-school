"""Render handbook PDFs to WebP pages in private/handbooks/<slug>/NNN.webp.

The source PDFs are NOT copied into the project; they stay wherever you keep them.
Usage:  python scripts/render-handbooks.py [--primary PATH] [--toddler PATH]
Needs:  pip install pymupdf pillow
"""

import argparse
import io
from pathlib import Path

import pymupdf
from PIL import Image

SCALE = 2.5  # 72dpi * 2.5 = 180dpi (~1490px wide for A4)
QUALITY = 82
OUT = Path(__file__).resolve().parent.parent / "private" / "handbooks"
DL = Path.home() / "Downloads"

ap = argparse.ArgumentParser()
ap.add_argument("--primary", default=DL / "Primary handbook.pdf")
ap.add_argument("--toddler", default=DL / "Toddler Handbook.pdf")
args = ap.parse_args()

for slug, src in {"primary": args.primary, "toddler": args.toddler}.items():
    src = Path(src)
    if not src.is_file():
        raise SystemExit(f"Missing source PDF: {src}")
    dest = OUT / slug
    dest.mkdir(parents=True, exist_ok=True)
    for old in dest.glob("*.webp"):
        old.unlink()
    doc = pymupdf.open(src)
    pages = []
    for i, page in enumerate(doc, 1):
        pix = page.get_pixmap(matrix=pymupdf.Matrix(SCALE, SCALE), alpha=False)
        img = Image.frombytes("RGB", (pix.width, pix.height), pix.samples)
        img.save(dest / f"{i:03d}.webp", "WEBP", quality=QUALITY, method=6)
        pages.append([pix.width, pix.height])
    print(f"{slug}: {len(pages)} pages -> {dest}")

#!/usr/bin/env python3
"""Draw the share cards scripts/share-cards.mjs names into public/og/ (get-found round 29).

Run by hand when a card's words change, then commit the PNGs:

    python3 scripts/share-cards-render.py            # every card
    python3 scripts/share-cards-render.py --check    # exit 1 when a file is missing or its words are stale

It is not part of the build: the host's build has no Python and no image
library, and a card states nothing that changes between bakes (no counts),
so the committed files stay true. Needs Pillow (any 9.x+) and node; the font
is the site's own Inter (public/fonts, OFL), drawn at the weights below.

Every PNG carries its own words in a tEXt chunk ("rb-share-card"), so the
test (src/test/get-found-r29-share-cards.test.tsx) fails when a card's words
in the module and in the file drift apart.
"""
import json
import subprocess
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont
from PIL.PngImagePlugin import PngInfo

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "public" / "og"
FONT = ROOT / "public" / "fonts" / "inter-latin.woff2"
W, H = 1200, 630
PAD = 72
BG = (11, 16, 32)
WHITE = (255, 255, 255)
BLUE = (59, 158, 255)
KICKER = (125, 184, 255)
SUB = (184, 194, 214)
FOOT = (138, 151, 176)
RULE = (36, 46, 70)
CHUNK = "rb-share-card"
COLORS = 48


def cards():
    js = "import('./scripts/share-cards.mjs').then((m) => process.stdout.write(JSON.stringify({cards: m.SHARE_CARDS, w: m.SHARE_CARD_WIDTH, h: m.SHARE_CARD_HEIGHT})))"
    out = json.loads(subprocess.check_output(["node", "-e", js], cwd=ROOT))
    assert (out["w"], out["h"]) == (W, H), "the module's card size and this renderer's differ"
    return out["cards"]


def font(size, weight):
    f = ImageFont.truetype(str(FONT), size)
    f.set_variation_by_axes([weight])
    return f


def wrap(draw, text, f, width):
    words, lines, line = text.split(), [], ""
    for w in words:
        trial = f"{line} {w}".strip()
        if draw.textlength(trial, font=f) <= width or not line:
            line = trial
        else:
            lines.append(line)
            line = w
    if line:
        lines.append(line)
    return lines


def words_of(card):
    return {k: card[k] for k in ("id", "kicker", "title", "sub", "shown")}


def render(card):
    img = Image.new("RGB", (W, H), BG)
    d = ImageDraw.Draw(img)
    inner = W - 2 * PAD
    # Accent bar and wordmark.
    d.rectangle([0, 0, 12, H], fill=BLUE)
    mark = font(38, 800)
    d.text((PAD, 56), "Resume", font=mark, fill=WHITE)
    d.text((PAD + d.textlength("Resume ", font=mark), 56), "Booster", font=mark, fill=BLUE)
    # Kicker.
    kf = font(26, 600)
    d.text((PAD, 150), card["kicker"].upper(), font=kf, fill=KICKER)
    # Title: the largest size at which it fits in three lines.
    foot_y = 528
    for size in (78, 72, 66, 60, 54, 48):
        tf = font(size, 800)
        tlines = wrap(d, card["title"], tf, inner)
        sf = font(32, 400)
        slines = wrap(d, card["sub"], sf, inner)
        th = len(tlines) * int(size * 1.14)
        sh = len(slines) * 44
        if len(tlines) <= 3 and 200 + th + 28 + sh <= foot_y - 24:
            break
    else:
        raise SystemExit(f"{card['id']}: the words do not fit the card")
    y = 200
    for ln in tlines:
        d.text((PAD, y), ln, font=tf, fill=WHITE)
        y += int(size * 1.14)
    y += 28
    for ln in slines:
        d.text((PAD, y), ln, font=sf, fill=SUB)
        y += 44
    # Foot: the address.
    d.line([PAD, foot_y, W - PAD, foot_y], fill=RULE, width=2)
    d.text((PAD, foot_y + 28), card["shown"], font=font(28, 500), fill=FOOT)
    return img.quantize(colors=COLORS, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)


def stored_words(path):
    try:
        with Image.open(path) as im:
            return json.loads(im.text.get(CHUNK, "null"))
    except (OSError, ValueError):
        return None


def main():
    check = "--check" in sys.argv[1:]
    stale = []
    OUT.mkdir(parents=True, exist_ok=True)
    for card in cards():
        path = OUT / f"{card['id']}.png"
        want = words_of(card)
        if check:
            if stored_words(path) != want:
                stale.append(path.name)
            continue
        info = PngInfo()
        info.add_text(CHUNK, json.dumps(want, ensure_ascii=True, sort_keys=True))
        render(card).save(path, optimize=True, pnginfo=info)
        print(f"{path.relative_to(ROOT)} {path.stat().st_size} B")
    if check and stale:
        print("stale or missing: " + ", ".join(stale))
        sys.exit(1)


if __name__ == "__main__":
    main()

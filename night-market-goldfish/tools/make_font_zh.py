#!/usr/bin/env python3
"""Bake the Chinese glyphs the game uses into src/font_zh.js.

Scans src/*.js for Chinese characters and rasterises each one at 12px from
Cubic 11 / 俐方體11號 (SIL Open Font License 1.1, https://github.com/ACh-K/Cubic-11),
a pixel font drawn on a 12px grid, so every glyph lands exactly on whole pixels.

Usage:  python3 tools/make_font_zh.py path/to/Cubic_11.ttf
Needs Pillow.  Run it again whenever you add Chinese text to the game.
"""
import base64
import glob
import os
import re
import sys

from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'src')
OUT = os.path.join(SRC, 'font_zh.js')
RANGES = [(0x2026, 0x2026), (0x2e80, 0x2fff), (0x3000, 0x303f), (0x3040, 0x30ff), (0x3400, 0x4dbf), (0x4e00, 0x9fff), (0xf900, 0xfaff), (0xff00, 0xffef)]
CJK = re.compile('[' + ''.join(chr(a) + '-' + chr(b) for a, b in RANGES) + ']')
# Each glyph is drawn at (1, 14) baseline-left in a 16x20 raster; the ink of every glyph sits inside
# columns 2..12 and rows 4..16 (most use 5..15; brackets reach one row further). Row 14 (cell row 10)
# lines up with the bottom row of Latin capitals.
X0, Y0, W, H, BASE, ADV = 2, 4, 11, 13, 10, 12
STRIDE = (W * H + 7) // 8


def main():
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    font = ImageFont.truetype(sys.argv[1], 12)
    chars = set()
    for path in sorted(glob.glob(os.path.join(SRC, '*.js'))):
        if os.path.basename(path) == 'font_zh.js':
            continue
        with open(path, encoding='utf-8') as fh:
            chars.update(CJK.findall(fh.read()))
    chars = ''.join(sorted(chars))
    data = bytearray()
    for ch in chars:
        im = Image.new('1', (16, 20), 0)
        ImageDraw.Draw(im).text((1, 14), ch, font=font, fill=1, anchor='ls')
        box = im.getbbox()
        if box is None and not ch.isspace():
            sys.exit('no glyph for %r (U+%04X) in this font' % (ch, ord(ch)))
        if box and (box[0] < X0 or box[1] < Y0 or box[2] > X0 + W or box[3] > Y0 + H):
            sys.exit('glyph %r spills out of the %dx%d cell: %r' % (ch, W, H, box))
        bits = [1 if im.getpixel((X0 + x, Y0 + y)) else 0 for y in range(H) for x in range(W)]
        bits += [0] * (STRIDE * 8 - len(bits))
        data += bytes(int(''.join(map(str, bits[i:i + 8])), 2) for i in range(0, len(bits), 8))
    js = ('/* ====================== CHINESE PIXEL FONT (generated) ======================\n'
          '   %d glyphs rasterised at 12px from Cubic 11 / 俐方體11號 by ACh, SIL Open Font\n'
          '   License 1.1 (https://github.com/ACh-K/Cubic-11, licence text in fonts/OFL.txt).\n'
          '   Do not edit: run  python3 tools/make_font_zh.py Cubic_11.ttf  after adding text.\n'
          '   Each glyph: %dx%d bits, row-major, %d bytes; row %d sits on the Latin baseline. */\n'
          'const ZH_FONT = { w: %d, h: %d, base: %d, adv: %d, stride: %d,\n'
          '  chars: %s,\n'
          '  bits: %s };\n') % (len(chars), W, H, STRIDE, BASE, W, H, BASE, ADV, STRIDE,
                                 "'" + chars + "'", "'" + base64.b64encode(bytes(data)).decode() + "'")
    with open(OUT, 'w', encoding='utf-8', newline='\n') as fh:
        fh.write('\n' + js)
    print('wrote %s: %d glyphs, %d bytes' % (os.path.relpath(OUT, ROOT), len(chars), len(js.encode('utf-8'))))


if __name__ == '__main__':
    main()

"""Assemble dist/night-market-goldfish.html from src/ (Python 3 only, no packages)."""
import os

root = os.path.dirname(os.path.abspath(__file__))
src = os.path.join(root, 'src')
# order matters: shell + CSS first, then modules in dependency order, main.js closes the document
ORDER = ['head.html', 'util.js', 'i18n.js', 'font_zh.js', 'assets.js', 'audio.js', 'input.js', 'world.js', 'render.js', 'ui.js', 'main.js']
parts = []
for name in ORDER:
    with open(os.path.join(src, name), encoding='utf-8', newline='') as fh:
        parts.append(fh.read())
out = ''.join(parts)
os.makedirs(os.path.join(root, 'dist'), exist_ok=True)
with open(os.path.join(root, 'dist', 'night-market-goldfish.html'), 'w', encoding='utf-8', newline='') as fh:
    fh.write(out)
print('built', len(out.encode('utf-8')), 'bytes')

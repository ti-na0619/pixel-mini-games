import os, glob, sys
root = os.path.dirname(os.path.abspath(__file__))
src = os.path.join(root, 'src')
tpl = open(os.path.join(src, 'template.html')).read()
gen = open(os.path.join(src, 'gen.js')).read()
parts = []
for f in sorted(glob.glob(os.path.join(src, 'js', '*.js'))):
    parts.append('// ---- ' + os.path.basename(f) + '\n' + open(f).read())
main = "(() => {\n'use strict';\n" + '\n'.join(parts) + "\n})();"
assert '</script' not in gen.lower() and '</script' not in main.lower()
out = tpl.replace('/*__GEN__*/', gen).replace('/*__MAIN__*/', main)
os.makedirs(os.path.join(root, 'dist'), exist_ok=True)
open(os.path.join(root, 'dist', 'stargrazer.html'), 'w').write(out)
open(os.path.join(root, 'dist', '_main.js'), 'w').write(main)
open(os.path.join(root, 'dist', '_gen.js'), 'w').write(gen)
print('built', len(out), 'bytes')

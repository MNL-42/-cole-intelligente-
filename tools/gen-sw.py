#!/usr/bin/env python3
"""Régénère la liste des fichiers mis en cache dans sw.js. À lancer après chaque ajout de fichier : python3 tools/gen-sw.py"""
import os, re
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
files = ['index.html', 'manifest.json', 'config.js']
for d in ['css', 'js', 'assets', 'vendor']:
    for base, _, names in os.walk(os.path.join(root, d)):
        for n in sorted(names):
            if n.endswith(('.md',)):
                continue
            files.append(os.path.relpath(os.path.join(base, n), root).replace(os.sep, '/'))
body = ''.join(f"  '{f}',\n" for f in sorted(set(files)))
p = os.path.join(root, 'sw.js')
s = open(p, encoding='utf-8').read()
s = re.sub(r"// <CORE>\n.*?// </CORE>", lambda m: f"// <CORE>\n{body}// </CORE>", s, flags=re.S)
open(p, 'w', encoding='utf-8').write(s)
print(len(files), 'fichiers dans le cache')

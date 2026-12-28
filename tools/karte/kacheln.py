"""Schreibt eine Abrufliste für curl mit allen Kacheln (Zoom 14), die für Sachsen noch fehlen.

Aufruf: python3 kacheln.py KACHELORDNER [ROHDATEI.ndjson]
Ohne Rohdatei: das Rechteck um Sachsen. Mit Rohdatei: die Nachbarn, in die eine Straße der Landesgrenze hinausführt.
Danach: curl -sS --fail --compressed --retry 4 -Z --parallel-max 12 -K KACHELORDNER/liste.txt
"""
import json, math, os, subprocess, sys

folder = sys.argv[1]
os.makedirs(folder, exist_ok=True)
N = 2 ** 14
have = {tuple(map(int, f[:-4].split('_'))) for f in os.listdir(folder) if f.endswith('.pbf')}
want = set()
if len(sys.argv) > 2:
    for line in open(sys.argv[2], encoding='utf-8'):
        if line.startswith('{"t":"grenze"'):
            pts = json.loads(line)['l']
            for x, y in (pts[0], pts[-1]):
                for tx in {(x - 1) // 4096, x // 4096}:
                    for ty in {(y - 1) // 4096, y // 4096}:
                        want.add((tx, ty))
else:
    X = lambda lon: int((lon + 180) / 360 * N)
    Y = lambda lat: int((1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * N)
    want = {(x, y) for x in range(X(11.85), X(15.06) + 1) for y in range(Y(51.70), Y(50.15) + 1)}
info = json.loads(subprocess.run(['curl', '-sS', '--fail', 'https://tiles.openfreemap.org/planet'], capture_output=True, check=True).stdout)
url = info['tiles'][0].replace('{z}', '14')
missing = sorted(want - have)
with open(f'{folder}/liste.txt', 'w') as f:
    for x, y in missing:
        f.write(f'url = "{url.replace("{x}", str(x)).replace("{y}", str(y))}"\noutput = "{folder}/{x}_{y}.pbf"\n')
print(len(missing))

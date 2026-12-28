"""Baut aus der Ausgabe von auslesen.mjs die Kartendaten des Spiels: Landesgrenze, Supermärkte und Straßennetz von Sachsen.

Aufruf: python3 aufbereiten.py ROHDATEI.ndjson ZIELORDNER      (braucht: pip install shapely)
"""
import collections, hashlib, json, math, re, sys
from shapely.geometry import LineString, Point, Polygon
from shapely.ops import unary_union
from shapely.prepared import prep
from shapely.strtree import STRtree

SIZE = 2 ** 14 * 4096
DRESDEN, LAT = (13.7373, 51.0504), math.radians(51)
METER = 40075016.68 * math.cos(LAT) / SIZE  # Meter je Rastereinheit, in ganz Sachsen auf 1 % genau


def lonlat(p):
    return round(p[0] / SIZE * 360 - 180, 5), round(math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * p[1] / SIZE)))), 5)


def grid(lon, lat):
    return (lon + 180) / 360 * SIZE, (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * SIZE


raw = collections.defaultdict(list)
for line in open(sys.argv[1], encoding='utf-8'):
    o = json.loads(line)
    raw[o['t']].append(o)
target = sys.argv[2]

# --- Landesgrenze: alle Stücke zusammensetzen und die Fläche nehmen, in der Dresden liegt.
snap = {}


def snapped(p, reach=3):
    """Fasst Punkte zusammen, die durch das Runden am Kachelrand minimal auseinanderliegen."""
    cx, cy = p[0] // reach, p[1] // reach
    for x in range(cx - 1, cx + 2):
        for y in range(cy - 1, cy + 2):
            q = snap.get((x, y))
            if q and abs(q[0] - p[0]) <= reach and abs(q[1] - p[1]) <= reach:
                return q
    snap[cx, cy] = tuple(p)
    return tuple(p)


# An den Kachelrändern klaffen winzige Lücken. Die Linien werden darum 4 Einheiten (1 m) breit gemacht, Sachsen ist das Loch darin.
band = unary_union([LineString(o['l']).buffer(4) for o in raw['grenze']])
home = Point(grid(*DRESDEN))
land = next((h.buffer(4) for g in getattr(band, 'geoms', [band]) for h in map(Polygon, g.interiors) if h.contains(home)), None)
if land is None:
    sys.exit('Landesgrenze ist nicht geschlossen')
print(f'Sachsen: {land.area * METER ** 2 / 1e6:.0f} km² (amtlich 18.450)')
inside = prep(land)
outline = land.simplify(60 / METER)
json.dump({'type': 'Feature', 'properties': {'name': 'Sachsen'}, 'geometry': {'type': 'Polygon', 'coordinates': [[lonlat(p) for p in outline.exterior.coords]]}},
          open(f'{target}/sachsen.json', 'w'), separators=(',', ':'))

# --- Supermärkte
KETTEN = [  # Muster, Kette, Art
    (r'netto.*marken|^netto stadt|^netto city', 'Netto Marken-Discount', 'discounter'), (r'^netto', 'Netto', 'discounter'), (r'\baldi', 'ALDI', 'discounter'),
    (r'\blidl', 'Lidl', 'discounter'), (r'\bpenny', 'PENNY', 'discounter'), (r'\bnorma\b', 'NORMA', 'discounter'), (r'\bdiska', 'diska', 'discounter'),
    (r'np[- ]markt|treff 3000|mäc-geiz', 'Discounter', 'discounter'),
    (r'kaufland', 'Kaufland', 'grossflaeche'), (r'globus', 'Globus', 'grossflaeche'), (r'marktkauf', 'Marktkauf', 'grossflaeche'),
    (r'e.?center|rewe.?center|edeka center', 'Center', 'grossflaeche'), (r'\bmetro\b|selgros', 'Großhandel', 'grossflaeche'),
    (r'nahkauf', 'nahkauf', 'nahversorger'), (r'nah (und|&) gut|nah (und|&) frisch|nah.?frisch|ihr kaufmann|frischemarkt|dorfladen', 'Nahversorger', 'nahversorger'),
    (r'denn.?s|alnatura|biomare|podemus|bio|naturkost|reformhaus', 'Bio', 'bio'),
    (r'rewe', 'REWE', 'supermarkt'), (r'simmel', 'Simmel', 'supermarkt'), (r'edeka', 'EDEKA', 'supermarkt'), (r'konsum', 'Konsum', 'supermarkt')]
WEIGHT = {'city': 7, 'town': 3, 'village': 1, 'hamlet': .75}
places = [(o['name'], o['c'], o['p']) for o in raw['ort']]
main = [p for p in places if p[1] in WEIGHT]
parts = [p for p in places if p[1] in ('suburb', 'quarter')]
roads = [LineString(o['l']) for o in raw['name']]
road_names, road_tree = [o['name'] for o in raw['name']], STRtree(roads)
dist = lambda a, b: math.hypot(a[0] - b[0], a[1] - b[1]) * METER

markets, seen = [], collections.defaultdict(list)
for o in sorted(raw['markt'], key=lambda o: (o['p'], o['name'])):
    p = o['p']
    if not inside.contains(Point(p)):
        continue
    name = ' '.join(o['name'].split())[:60] or 'Supermarkt'
    kette, art = next(((k, a) for r, k, a in KETTEN if re.search(r, name.lower())), ('', 'nahversorger'))
    # Derselbe Markt steht manchmal als Punkt und als Gebäude in den Daten.
    key = kette or name.lower()
    if any(dist(p, q) < 60 for q in seen[key]):
        continue
    seen[key].append(p)
    ort = min(main, key=lambda q: dist(p, q[2]) / WEIGHT[q[1]])
    teil = min(parts, key=lambda q: dist(p, q[2]), default=None)
    i = road_tree.nearest(Point(p))
    street = road_names[i] if roads[i].distance(Point(p)) * METER < 250 else ''
    lon, lat = lonlat(p)
    markets.append({'id': 'm' + hashlib.sha1(f'{key}|{lon:.4f}|{lat:.4f}'.encode()).hexdigest()[:9], 'name': name, 'kette': kette, 'art': art, 'strasse': street,
                    'ort': ort[0], 'teil': teil[0] if teil and dist(p, teil[2]) < 2000 and teil[0] != ort[0] else '', 'lat': lat, 'lon': lon})
assert len({m['id'] for m in markets}) == len(markets), 'doppelte Kennung'
markets.sort(key=lambda m: (m['ort'], m['name'], m['id']))
with open(f'{target}/maerkte.json', 'w', encoding='utf-8') as f:
    f.write('[\n' + ',\n'.join(json.dumps(m, ensure_ascii=False, separators=(',', ':')) for m in markets) + '\n]\n')
print(len(markets), 'Märkte', collections.Counter(m['art'] for m in markets))

# --- Straßennetz: Autobahn bis Kreisstraße, mit einem Streifen um Sachsen herum
SPEED = {'motorway': 80, 'trunk': 75, 'primary': 62, 'secondary': 55, 'tertiary': 45}  # km/h eines LKW im Mittel
near = prep(land.buffer(4000 / METER))
snap.clear()
ways = []
for o in raw['weg']:
    l = [tuple(p) for p in o['l']]
    l = [snapped(l[0], 4), *l[1:-1], snapped(l[-1], 4)]
    l = [p for i, p in enumerate(l) if i == 0 or p != l[i - 1]]
    if len(l) > 1 and near.intersects(LineString(l)):
        ways.append((l, 40 if o['r'] else SPEED[o['c']], o['o'], o['b']))
# Endet eine Straße mitten auf einer anderen, bekommt diese dort einen Knoten.
geo = [LineString(w[0]) for w in ways]
tree, extra = STRtree(geo), collections.defaultdict(set)
for i, (l, *_rest) in enumerate(ways):
    for end in (l[0], l[-1]):
        pt = Point(end)
        for j in tree.query(pt.buffer(5)):
            if j != i and end not in ways[j][0] and geo[j].distance(pt) <= 5:
                extra[j].add(end)
for j, points in extra.items():
    l = list(ways[j][0])
    for p in points:
        k = min(range(1, len(l)), key=lambda k: LineString(l[k - 1:k + 1]).distance(Point(p)))
        l.insert(k, p)
    ways[j] = (l, *ways[j][1:])

out_edges = collections.defaultdict(dict)  # Knoten -> Nachbar -> (Meter, Tempo)
for l, v, one, _b in ways:
    for a, b in zip(l, l[1:]):
        if a == b:
            continue
        d = dist(a, b)
        if one != -1:
            out_edges[a][b] = (d, v)
        if one != 1:
            out_edges[b][a] = (d, v)
        out_edges[a], out_edges[b]


def reach(start, edges):
    seen, stack = {start}, [start]
    while stack:
        for n in edges[stack.pop()]:
            if n not in seen:
                seen.add(n)
                stack.append(n)
    return seen


# Nur das größte zusammenhängende Netz, in dem jeder Punkt von jedem erreichbar ist.
back = collections.defaultdict(dict)
for a, ns in out_edges.items():
    back[a]
    for b, e in ns.items():
        back[b][a] = e
center = grid(*DRESDEN)
starts = sorted(out_edges, key=lambda p: dist(p, center))[:40]
best = max((reach(s, out_edges) & reach(s, back) for s in starts), key=len)
print(f'{len(best)} von {len(out_edges)} Straßenpunkten verbunden')
adj = {a: {b: e for b, e in out_edges[a].items() if b in best} for a in best}
rev = collections.defaultdict(set)
for a, ns in adj.items():
    for b in ns:
        rev[b].add(a)
# Punkte ohne Abzweig verschwinden aus dem Netz und bleiben nur als Form der Kante.
keep = {p for p in best if len(set(adj[p]) | rev[p]) != 2 or len(adj[p]) != len(rev[p])}
index = {p: i for i, p in enumerate(sorted(keep))}
edges = []
for a in index:
    for n in adj[a]:
        path, meters, seconds, prev, cur = [a], 0, 0, a, n
        d, v = adj[a][n]
        while True:
            meters += d
            seconds += d / v * 3.6
            path.append(cur)
            if cur in index:
                break
            nxt = [q for q in adj[cur] if q != prev]
            if not nxt:
                break
            d, v = adj[cur][nxt[0]]
            prev, cur = cur, nxt[0]
        if cur in index and cur != a:
            edges.append((index[a], index[cur], round(meters), round(seconds), path))
best_edge = {}
for e in edges:
    if (e[0], e[1]) not in best_edge or e[3] < best_edge[e[0], e[1]][3]:
        best_edge[e[0], e[1]] = e
nodes = [[round(v * 1e5) for v in lonlat(p)] for p in sorted(keep)]
rows, done = [], set()
for (a, b), e in sorted(best_edge.items()):
    if (a, b) in done:
        continue
    twin = best_edge.get((b, a))
    both = bool(twin and twin[4] == e[4][::-1])
    if both:
        done.add((b, a))
    shape = LineString(e[4]).simplify(8 / METER).coords
    flat, last = [], nodes[a]
    for p in list(shape)[1:-1]:
        q = [round(v * 1e5) for v in lonlat(p)]
        flat += [q[0] - last[0], q[1] - last[1]]
        last = q
    rows.append([a, b, e[2], e[3], 1 if both else 0, flat])
with open(f'{target}/strassen.json', 'w') as f:
    f.write('{"knoten":' + json.dumps(nodes, separators=(',', ':')) + ',"kanten":[\n' + ',\n'.join(json.dumps(r, separators=(',', ':')) for r in rows) + '\n]}\n')
print(len(nodes), 'Knoten', len(rows), 'Kanten', round(sum(r[2] for r in rows) / 1000), 'km')

"""Build public/corners.json from traced circuit geometry plus hand-modelled corners.
Usage: build_db.py F1_GEOJSON OSM_WAYS_DIR OUT_JSON [-v]"""
import collections, json, math, os, re, sys, time, unicodedata
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from venues import VENUES
from names import NAMES, BANK_VENUE, BANK_NAME, CLIMB
from modelled import TEXT

STEP = 4.0            # metres between curvature samples
VERBOSE = "-v" in sys.argv
F1_SRC, OSM_DIR, OUT = sys.argv[1:4]
ascii_ = lambda s: unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode()

# ---------------------------------------------------------------- geometry
def project(ll):
    la0 = sum(p[0] for p in ll) / len(ll); lo0 = sum(p[1] for p in ll) / len(ll)
    c = math.cos(math.radians(la0))
    return [((lo - lo0) * 111320 * c, (la - la0) * 110574) for la, lo in ll]

def perimeter(p): return sum(math.dist(p[i], p[(i + 1) % len(p)]) for i in range(len(p)))

def spline(pts):
    """Closed centripetal Catmull-Rom through the traced vertices, sampled at about 1 m."""
    q = [pts[0]]
    for p in pts[1:]:
        if math.dist(p, q[-1]) > 1.5: q.append(p)
    while math.dist(q[0], q[-1]) < 1.5: q.pop()
    n = len(q); out = []
    for i in range(n):
        p0, p1, p2, p3 = q[i - 1], q[i], q[(i + 1) % n], q[(i + 2) % n]
        t0 = 0; t1 = t0 + math.dist(p0, p1) ** .5; t2 = t1 + math.dist(p1, p2) ** .5; t3 = t2 + math.dist(p2, p3) ** .5
        m = max(2, int(math.dist(p1, p2)))
        for j in range(m):
            t = t1 + (t2 - t1) * j / m; r = []
            for d in (0, 1):
                a1 = (t1 - t) / (t1 - t0) * p0[d] + (t - t0) / (t1 - t0) * p1[d]
                a2 = (t2 - t) / (t2 - t1) * p1[d] + (t - t1) / (t2 - t1) * p2[d]
                a3 = (t3 - t) / (t3 - t2) * p2[d] + (t - t2) / (t3 - t2) * p3[d]
                b1 = (t2 - t) / (t2 - t0) * a1 + (t - t0) / (t2 - t0) * a2
                b2 = (t3 - t) / (t3 - t1) * a2 + (t - t1) / (t3 - t1) * a3
                r.append((t2 - t) / (t2 - t1) * b1 + (t - t1) / (t2 - t1) * b2)
            out.append(tuple(r))
    return out

def resample(p, length):
    """Uniform closed resample; also scales to the published lap length."""
    per = perimeter(p); n = round(length / STEP); d = per / n; out = []; acc = 0; nxt = 0
    for i in range(len(p)):
        a, b = p[i], p[(i + 1) % len(p)]; L = math.dist(a, b)
        while nxt < acc + L and len(out) < n:
            f = (nxt - acc) / L; out.append((a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f)); nxt += d
        acc += L
    return out

wrap = lambda a: (a + math.pi) % (2 * math.pi) - math.pi
def curvature(p):
    """Heading change per STEP (left positive), Gaussian-smoothed around the lap."""
    n = len(p)
    h = [math.atan2(p[(i + 1) % n][1] - p[i][1], p[(i + 1) % n][0] - p[i][0]) for i in range(n)]
    d = [wrap(h[i] - h[i - 1]) for i in range(n)]
    s = 7 / STEP; w = [math.exp(-(j / s) ** 2 / 2) for j in range(-6, 7)]; t = sum(w)
    return [sum(d[(i + j - 6) % n] * w[j] for j in range(13)) / t for i in range(n)]

# ---------------------------------------------------------------- OSM lap assembly
BAD = re.compile(r"\bpit(?! straight)|kart|motocross|drag|paddock(?! hill)|skid|escape|short|club circuit|rally|training", re.I)
def assemble(ways, target, want, bend=1.15):
    deg = collections.Counter(); use = []
    for w in ways:
        t = w["tags"]
        if t.get("area") == "yes" or t.get("sport") in ("karting", "motocross", "bmx", "rc_car", "cycling", "running", "horse_racing"): continue
        if t.get("service") in ("pit_lane", "driveway") or t.get("raceway") in ("pit_lane", "pitlane", "drag_strip"): continue
        if BAD.search(t.get("name", "")): continue
        if len(w["nodes"]) < 2 or None in w["geometry"]: continue
        use.append(w)
        for x in set(w["nodes"]): deg[x] += 1
        deg[w["nodes"][0]] += 1; deg[w["nodes"][-1]] += 1
    pos = {}; adj = collections.defaultdict(list)
    for w in use:
        ns = w["nodes"]
        for x, g in zip(ns, w["geometry"]): pos[x] = (g["lat"], g["lon"])
        cut = [0] + [i for i in range(1, len(ns) - 1) if deg[ns[i]] > 1] + [len(ns) - 1]
        ow = w["tags"].get("oneway"); name = w["tags"].get("name", "")
        for a, b in zip(cut, cut[1:]):
            seg = ns[a:b + 1]
            if ow != "-1": adj[seg[0]].append((seg, name))
            if ow not in ("yes", "1", "true"): adj[seg[-1]].append((seg[::-1], name))
    if not adj: return None
    la0 = next(iter(pos.values()))[0]; cx = math.cos(math.radians(la0)) * 111320
    xy = {k: (v[1] * cx, v[0] * 110574) for k, v in pos.items()}
    def edge(seg, name):
        L = sum(math.dist(xy[a], xy[b]) for a, b in zip(seg, seg[1:]))
        ang = lambda a, b: math.atan2(xy[b][1] - xy[a][1], xy[b][0] - xy[a][0])
        return seg, name, L, ang(seg[0], seg[1]), ang(seg[-2], seg[-1])
    G = {k: [edge(*e) for e in v] for k, v in adj.items()}
    order = {k: i for i, k in enumerate(sorted(G))}
    best = [0.05, None]; t0 = time.time(); steps = [0, 0]
    def area(path):
        p = [xy[x] for seg, *_ in path for x in seg[:-1]]
        return sum(p[i - 1][0] * p[i][1] - p[i][0] * p[i - 1][1] for i in range(len(p)))
    def dfs(root, node, L, path, seen):
        steps[0] += 1
        if steps[0] % 256 == 0 and time.time() - t0 > 10: steps[1] = 1
        if steps[1]: return
        for e in G.get(node, ()):
            if path and abs(wrap(e[3] - path[-1][4])) > bend: continue
            nl = L + e[2]
            if nl + math.dist(xy[e[0][-1]], xy[root]) > target * 1.05: continue
            end = e[0][-1]
            if end == root:
                full = path + [e]
                if abs(wrap(full[0][3] - e[4])) > bend: continue
                err = abs(nl - target) / target
                if (area(full) > 0) != (want == "ccw"): err += .02   # soft: figure-of-eight laps and bad tags
                if err < best[0]: best[0] = err; best[1] = full
            elif end not in seen and order.get(end, -1) > order[root]:
                dfs(root, end, nl, path + [e], seen | {end})
    sys.setrecursionlimit(5000)
    for r in sorted(G, key=order.get): dfs(r, r, 0, [], {r})
    if not best[1]: return None
    pts, nm = [], []
    for seg, name, *_ in best[1]:
        for x in seg[:-1]: pts.append(pos[x]); nm.append(name)
    p = project(pts)
    if (area(best[1]) > 0) != (want == "ccw"): p.reverse(); nm.reverse()
    return p, nm, best[0]

# ---------------------------------------------------------------- corner detection
def detect(k):
    """Split a lap into same-direction corners. Returns [(start, end, angle)] in lap order."""
    n = len(k); on, off = STEP / 330, STEP / 900
    z = min(range(n), key=lambda i: sum(abs(k[(i + j) % n]) for j in range(-12, 13)))
    r = [k[(i + z) % n] for i in range(n)]; segs = []; i = 0
    while i < n:
        if abs(r[i]) < on: i += 1; continue
        s = 1 if r[i] > 0 else -1; a = i; b = i
        while a > 0 and r[a - 1] * s > off and not (segs and a - 1 <= segs[-1][1]): a -= 1
        while b < n - 1 and r[b + 1] * s > off: b += 1
        segs.append([a, b, s]); i = b + 1
    m = []
    for s in segs:       # join a double-apex split by a brief easing
        if m and m[-1][2] == s[2] and (s[0] - m[-1][1]) * STEP < 22: m[-1][1] = s[1]
        else: m.append(s)
    out = []
    for a, b, s in m:
        ang = sum(r[a:b + 1])
        if abs(ang) >= math.radians(13): out.append(((a + z) % n, (b + z) % n, ang))
    return out

def cyc(k, a, b):
    n = len(k); return [k[(a + i) % n] for i in range((b - a) % n + 1)]

def parse_names(s):
    out = []
    for t in filter(None, (x.strip() for x in s.split(";"))):
        out.append(("=", "", t[1:].strip()) if t[0] == "=" else (t[0], t[1], t[2:].strip()))
    return out

def align(names, cs):
    """Cyclic monotone alignment of an ordered name list to detected corners."""
    nm = [x for x in names if x[0] != "="]; n = len(cs)
    if not nm or not n: return {}, 0
    def score(x, c):
        a = abs(math.degrees(c[2]))
        if (x[0] == "L") != (c[2] > 0): return -9
        lo, hi = {"h": (105, 400), "m": (42, 140), "s": (13, 72)}[x[1]]
        miss = max(0, lo - a, a - hi); return 2.2 - miss / 14
    best = (-1e9, None, 0)
    for r in range(n):
        o = cs[r:] + cs[:r]; M = len(nm)
        S = [[0.0] * (n + 1) for _ in range(M + 1)]; B = [[0] * (n + 1) for _ in range(M + 1)]
        for i in range(1, M + 1): S[i][0] = -1.0 * i; B[i][0] = 1
        for j in range(1, n + 1): S[0][j] = S[0][j - 1] - .3 - abs(o[j - 1][2]) * .35; B[0][j] = 2
        for i in range(1, M + 1):
            for j in range(1, n + 1):
                S[i][j], B[i][j] = max((S[i-1][j-1] + score(nm[i-1], o[j-1]), 0), (S[i-1][j] - 1.0, 1),
                                       (S[i][j-1] - .3 - abs(o[j-1][2]) * .35, 2))
        if S[M][n] > best[0]:
            i, j, mp = M, n, {}
            while i or j:
                if B[i][j] == 0:
                    if score(nm[i-1], o[j-1]) > 0: mp[(j - 1 + r) % n] = nm[i-1][2]
                    i -= 1; j -= 1
                elif B[i][j] == 1: i -= 1
                else: j -= 1
            best = (S[M][n], mp, r)
    return best[1], best[2]

DB = []; TRACKS = []
def add(**e): e["id"] = len(DB); DB.append(e)
def q(ks): return [round(x * 1e4) for x in ks]        # 0.1 mrad per step
GENERIC = re.compile(r"raceway|circuit|speedway|autodrom|motorsport|ring\b|race ?track|park$|grand prix|\bgp\b|track|course|mile|layout|strecke|international|straight|gerade|^bend$|nascar|indy|oval|full|sprint|national|recta|main", re.I)

JUNK = re.compile(r"long lap|stands|\bbox|okruh|\d+ ?m\b|layout|parkov|zufahrt|access|service|test", re.I)
def clean(nm):
    """Tidy an OSM way name; reject descriptions, non-Latin circuit names and stubs."""
    nm = nm.split(" : ")[0].strip(' "'); lat = sum(c.isascii() or unicodedata.name(c, "").startswith("LATIN") for c in nm)
    return "" if len(nm) < 4 or lat < len(nm) or JUNK.search(nm) else nm

def ingest(venue, p, length, country, cat, wnames=None, src="f1-circuits"):
    fine = spline(p); lap = resample(fine, length); k = curvature(lap); n = len(k); cs = detect(k)
    listed = NAMES.get(venue["name"], "")
    names = parse_names(listed); mp, first = align(names, cs)
    osm = {}
    if wnames:
        for i, c in enumerate(cs):
            mid = lap[(c[0] + (c[1] - c[0]) % n // 2) % n]
            nm = wnames[min(range(len(p)), key=lambda j: math.dist(p[j], mid))]
            nm = clean(nm)
            if nm and not GENERIC.search(nm) and ascii_(venue["name"]).lower() not in ascii_(nm).lower(): osm[i] = nm
    s0 = cs[first][0] if cs else 0      # outlines and 'at' fractions count from the first corner
    at = lambda a, b: [round(((a - s0) % n) / n, 4), round(((b - s0) % n) / n, 4)]
    label = {}; used = set()
    base = venue["id"]
    for i, nm in osm.items():
        if nm not in used: label[i] = nm; used.add(nm)
    if len(osm) >= 5: mp = {}          # the map itself names this circuit; do not mix in guesses
    norm = lambda s: re.sub(r"[^a-z0-9]", "", ascii_(s).lower().replace("the ", ""))
    un = {norm(x) for x in used}
    for i, nm in mp.items():
        if i not in label and norm(nm) not in un: label[i] = nm
    m = len(cs)
    for r in range(m):
        i = (first + r) % m; c = cs[i]; ks = cyc(k, c[0], c[1]); nm = label.get(i)
        e = dict(kind="corner", name=nm or f"Bend {r + 1}", named=int(bool(nm)), track=base, k=q(ks), src=src, at=at(c[0], c[1]))
        if nm in BANK_NAME: e["bank"] = BANK_NAME[nm]
        elif base in BANK_VENUE: e["bank"] = BANK_VENUE[base]
        if nm in CLIMB: e["dz"] = CLIMB[nm]
        label[i] = e["name"]; add(**e)
    # linked sequences: neighbours too close together to separate without losing the character of the place
    r = 0; oi = [(first + x) % m for x in range(m)]
    while r < m:
        g = [r]
        while g[-1] + 1 < m and ((cs[oi[g[-1] + 1]][0] - cs[oi[g[-1]]][1]) % n) * STEP < 45 and len(g) < 5: g.append(g[-1] + 1)
        if len(g) > 1 and any(cs[oi[a]][2] * cs[oi[b]][2] < 0 for a, b in zip(g, g[1:])):
            a, b = cs[oi[g[0]]][0], cs[oi[g[-1]]][1]; l0, l1 = label[oi[g[0]]], label[oi[g[-1]]]
            named = not (l0.startswith("Bend ") and l1.startswith("Bend "))
            e = dict(kind="sequence", name=f"{l0} to {l1}", named=int(named), track=base, k=q(cyc(k, a, b)), src=src, at=at(a, b))
            dz = sum(CLIMB.get(label[oi[x]], 0) for x in g)
            if dz: e["dz"] = dz
            add(**e)
        r = g[-1] + 1
    # straights: gaps between consecutive corners
    gaps = []; ends = {}
    for x in range(m):
        a, b = cs[oi[x]], cs[oi[(x + 1) % m]]; L = ((b[0] - a[1]) % n) * STEP
        gaps.append((L, x)); ends[x] = (a[1], b[0])
    want = {}
    seq = names
    pos_of = {nm: oi.index(i) for i, nm in label.items()}
    for j, x in enumerate(seq):
        if x[0] != "=": continue
        before = next((pos_of[y[2]] for y in reversed(seq[:j]) if y[2] in pos_of), None)
        after = next((pos_of[y[2]] for y in seq[j + 1:] if y[2] in pos_of), m)
        if before is None: continue
        cand = [g for g in gaps if before <= g[1] < max(after, before + 1)]
        if cand: want[max(cand)[1]] = x[2]
    longest = max(gaps)[1] if gaps else -1
    for L, x in gaps:
        nm = want.get(x)
        if L >= 260 or (nm and L >= 150):
            e = dict(kind="straight", name=nm or f"Straight after {label[oi[x]]}", named=int(bool(nm)), track=base, len=round(L), src=src, at=at(*ends[x]))
            if nm in CLIMB: e["dz"] = CLIMB[nm]
            add(**e)
    TRACKS.append(dict(id=base, name=venue["name"], country=country, cat=cat, length=length, corners=m,
                       outline=[[round(v) for v in lap[(s0 + i) % n]] for i in range(0, n, max(1, n // 90))]))
    if VERBOSE:
        print(f"{venue['name']}: {m} corners |", "; ".join(f"{'L' if cs[i][2] > 0 else 'R'}{abs(math.degrees(cs[i][2])):.0f} {label[i]}" for i in oi))

# ---------------------------------------------------------------- run
CC = {"Albert Park": "Australia", "Bahrain": "Bahrain", "Shanghai": "China", "Barcelona": "Spain", "Monaco": "Monaco", "Villeneuve": "Canada",
      "Ricard": "France", "Red Bull": "Austria", "Silverstone": "UK", "Hockenheim": "Germany", "Hungaroring": "Hungary", "Spa-": "Belgium",
      "Monza": "Italy", "Marina Bay": "Singapore", "Sochi": "Russia", "Suzuka": "Japan", "Americas": "USA", "Rodríguez": "Mexico",
      "Interlagos": "Brazil", "Yas": "UAE", "Enzo": "Italy", "Nürburgring": "Germany", "Algarve": "Portugal", "Mugello": "Italy", "Sepang": "Malaysia",
      "Istanbul": "Turkey", "Zandvoort": "Netherlands", "Nevers": "France", "Estoril": "Portugal", "Piquet": "Brazil", "Jeddah": "Saudi Arabia",
      "Miami": "USA", "Losail": "Qatar", "Madring": "Spain", "Baku": "Azerbaijan", "Las Vegas": "USA", "Indianapolis": "USA", "Gálvez": "Argentina",
      "Kyalami": "South Africa", "Watkins": "USA"}
for f in json.load(open(F1_SRC))["features"]:
    nm, L = f["properties"]["Name"], f["properties"]["length"]
    p = project([(c[1], c[0]) for c in f["geometry"]["coordinates"][:-1]])
    if VERBOSE and abs(perimeter(p) / L - 1) > .03: print("  length check", nm, round(perimeter(p)), L)
    ingest(dict(id="f1-" + re.sub(r"[^a-z]+", "-", ascii_(nm).lower()).strip("-"), name=nm), p, L, next(v for k, v in CC.items() if k in nm), "f1")
missing = []
for v in VENUES:
    path = os.path.join(OSM_DIR, v["id"] + ".json")
    got = assemble(json.load(open(path)), v["length"], v["dir"], 1.75 if v["id"] == "bathurst" else 1.15) if os.path.exists(path) else None
    if not got: missing.append(v["id"]); continue
    if VERBOSE: print(f"[{v['id']} err {got[2]:.3f}] ", end="")
    ingest(v, got[0], v["length"], v["country"], v["cat"], got[1], "openstreetmap")

def shape(dsl):
    k = [0.0] * 4
    for t in dsl.split():
        if t[0] == "s": k += [0.0] * round(float(t[1:]) / STEP); continue
        r, a = map(float, t[1:].split("x")); sg = 1 if t[0] == "L" else -1
        L = r * math.radians(a); ramp = min(28, L * .35); n = max(3, round((L + ramp) / STEP))      # trapezoid: easing in and out
        w = [min(1, (i + .5) * STEP / ramp, (n - i - .5) * STEP / ramp) for i in range(n)]
        k += [sg * math.radians(a) * x / sum(w) for x in w]
    return k + [0.0] * 4
cur = None
for line in TEXT.strip().splitlines():
    if line.startswith("#"):
        n, c, cat = (x.strip() for x in line[1:].split("|"))
        cur = "m-" + re.sub(r"[^a-z0-9]+", "-", ascii_(n).lower()).strip("-"); TRACKS.append(dict(id=cur, name=n, country=c, cat=cat, corners=0)); continue
    nm, dsl, *opt = (x.strip() for x in line.split(" : "))
    e = dict(name=nm, named=1, track=cur, src="modelled"); e.update({a: float(b) for a, b in (o.split("=") for o in opt)})
    toks = dsl.split(); turns = [t for t in toks if t[0] in "LR"]
    if not turns: add(kind="straight", len=round(float(dsl[1:])), **e)
    else: add(kind="corner" if len({t[0] for t in turns}) == 1 and len(turns) == 1 else "sequence", k=q(shape(dsl)), **e); TRACKS[-1]["corners"] += len(turns)

for e in DB:
    if "k" in e:
        k = [x / 1e4 for x in e["k"]]; e["deg"] = round(math.degrees(sum(k))); e["len"] = round(len(k) * STEP)
        e["rmin"] = round(STEP / max(abs(x) for x in k)); e["turns"] = 1 if e["kind"] == "corner" else None
        if e["turns"] is None: del e["turns"]
# Leave out what no circuit could plausibly have: walls of banking, and game tracks that are pure fantasy.
MAX_BANK = 20
FANTASY = {"Rainbow Road", "Bowser's Castle", "Mario Kart Classics", "Royal Raceway", "Mute City", "Big Blue", "F-Zero Legends", "Wipeout", "TrackMania",
           "Hot Wheels Unleashed", "Breakfast Table", "Rollcage", "Alcatraz", "Venice Canals", "Golden Gate Park", "Piston Cup", "Casa Cristo and Thunderhead",
           "Airport and Dry Docks", "Dinosaur Canyon", "Seaside Street Galaxy", "Three Seven Speedway", "Complex String", "Cape Ring"}
assert FANTASY <= {t["name"] for t in TRACKS}, FANTASY - {t["name"] for t in TRACKS}
unreal = {t["id"] for t in TRACKS if t["name"] in FANTASY}
DB = [e for e in DB if e["track"] not in unreal and e.get("bank", 0) <= MAX_BANK]
TRACKS = [t for t in TRACKS if any(e["track"] == t["id"] for e in DB)]
json.dump(dict(step=STEP, tracks=TRACKS, entries=DB), open(OUT, "w"), separators=(",", ":"), ensure_ascii=False)
c = collections.Counter(e["kind"] for e in DB); cats = {t["id"]: t["cat"] for t in TRACKS}
print("tracks", len(TRACKS), dict(c), "named", sum(e["named"] for e in DB), "by cat", dict(collections.Counter(cats[e["track"]] for e in DB if e["kind"] == "corner")),
      "size", os.path.getsize(OUT) // 1024, "KB"); print("not assembled:", missing)

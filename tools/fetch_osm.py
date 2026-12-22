"""Download raceway ways around every venue from Overpass (ODbL data), in small batches.
Usage: fetch_osm.py OUTDIR"""
import json, math, os, sys, time, urllib.parse, urllib.request
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from venues import VENUES
out = sys.argv[1]; os.makedirs(out, exist_ok=True)
HOSTS = ["https://overpass-api.de/api/interpreter", "https://maps.mail.ru/osm/tools/overpass/api/interpreter"]
def box(v):
    r = {"nordschleife": 7500, "bathurst": 2300}.get(v["id"], 3000)
    a = r / 111320; b = a / math.cos(math.radians(v["lat"]))
    return v["lat"] - a, v["lon"] - b, v["lat"] + a, v["lon"] + b
def ask(batch, host):
    q = "[out:json][timeout:60];(" + "".join(('way["highway"~"^(tertiary|residential|raceway)$"]["name"~"Corner|Straight|Bend|Skyline|Cutting|Park$|Elbow|Chase|Esses"]' if v["id"] == "bathurst" else 'way["highway"="raceway"]') + '(%.4f,%.4f,%.4f,%.4f);' % box(v) for v in batch) + ");out body geom;"
    req = urllib.request.Request(host, urllib.parse.urlencode({"data": q}).encode(), {"User-Agent": "racetrack-research/1.0"})
    d = json.load(urllib.request.urlopen(req, timeout=75))
    if d.get("remark"): raise RuntimeError(d["remark"][:80])
    return d["elements"]
path = lambda v: os.path.join(out, v["id"] + ".json")
t0 = time.time(); n = 0; size = 8
while time.time() - t0 < 2400:
    todo = [v for v in VENUES if not os.path.exists(path(v))]
    if not todo: break
    batch = todo[:size]
    try:
        els = ask(batch, HOSTS[n % 2])
        for v in batch:
            s, w, nn, e = box(v)
            mine = [x for x in els if any(s <= g["lat"] <= nn and w <= g["lon"] <= e for g in x["geometry"] if g)]
            json.dump(mine, open(path(v), "w")); print(v["id"], len(mine), flush=True)
        time.sleep(4)
    except Exception as ex:
        print("retry", HOSTS[n % 2][8:24], str(ex)[:60], flush=True); time.sleep(12)
    n += 1
print("DONE", len(os.listdir(out)))

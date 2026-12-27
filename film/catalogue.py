# Builds models.tsv.gz once: the 3D models of Objaverse that may be used commercially with credit, that people liked, and that are small enough to film.
import ast, gzip, json, re, sys, urllib.request
from concurrent.futures import ThreadPoolExecutor
B = "https://huggingface.co/datasets/allenai/objaverse/resolve/main/"
def get(p):
    for n in range(4):
        try: return json.loads(gzip.decompress(urllib.request.urlopen(B + p, timeout=90).read()))
        except Exception as e: err = e
    raise err
paths = get("object-paths.json.gz"); clean = lambda s: re.sub(r"\s+", " ", re.sub(r"[^\w\s'&().,-]", " ", str(s))).strip()
def val(x): return x if isinstance(x, (dict, list)) else ast.literal_eval(x)
def shard(i):
    out = []
    for u, m in get(f"metadata/000-{i:03d}.json.gz").items():
        try:
            likes, faces = int(m.get("likeCount") or 0), int(m.get("faceCount") or 0); glb = val(m["archives"]).get("glb") or {}
            if m["license"] not in ("by", "cc0") or likes < 4 or not 800 <= faces <= 700000 or not 2e4 < (glb.get("size") or 0) < 45e6 or str(m.get("isAgeRestricted")) == "True" or u not in paths: continue
            tags = [clean(t["name"]) for t in val(m["tags"])][:10]; cats = [c["name"] for c in val(m["categories"])]
            out.append([u, paths[u].replace("glbs/", "").split("/")[0], clean(m["name"])[:70], ",".join(cats), ",".join(tags)[:110], m["license"], clean(val(m["user"])["displayName"])[:40], str(likes), str(faces), str(glb.get("textureCount") or 0), str(m.get("animationCount") or 0)])
        except Exception: pass
    return out
with ThreadPoolExecutor(8) as p: rows = [r for s in p.map(shard, range(160)) for r in s]
rows.sort(key=lambda r: -int(r[7])); text = "\n".join("\t".join(r) for r in rows); open(sys.argv[1], "wb").write(gzip.compress(text.encode(), 9)); print(len(rows), len(gzip.compress(text.encode(), 9)))

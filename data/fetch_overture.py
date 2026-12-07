"""Download Overture buildings + roads for the demo bbox into app/public/data/*.geojson.
Run: python data/fetch_overture.py [release]
"""
import json, sys, pathlib, duckdb

RELEASE = sys.argv[1] if len(sys.argv) > 1 else "2026-11-18.0"
# Sathorn / Silom CBD (zone พ.5 area) - lon/lat bbox
W, S, E, N = 100.5230, 13.7180, 100.5400, 13.7310
OUT = pathlib.Path(__file__).resolve().parent.parent / "app" / "public" / "data"
OUT.mkdir(parents=True, exist_ok=True)
BASE = f"s3://overturemaps-us-west-2/release/{RELEASE}"

con = duckdb.connect()
for ext in ("httpfs", "spatial"):
    con.execute(f"INSTALL {ext}; LOAD {ext};")
con.execute("SET s3_region='us-west-2';")

bbox = f"bbox.xmin < {E} AND bbox.xmax > {W} AND bbox.ymin < {N} AND bbox.ymax > {S}"

def dump(sql, name):
    rows = con.execute(sql).fetchall()
    cols = [d[0] for d in con.description]
    feats = []
    for r in rows:
        rec = dict(zip(cols, r))
        geom = json.loads(rec.pop("geom"))
        feats.append({"type": "Feature", "geometry": geom, "properties": rec})
    (OUT / name).write_text(json.dumps({"type": "FeatureCollection", "features": feats}, separators=(",", ":")), encoding="utf-8")
    print(name, len(feats))
    return feats

b = dump(f"""
SELECT id, height, num_floors, class, names.primary AS name, ST_AsGeoJSON(geometry) AS geom
FROM read_parquet('{BASE}/theme=buildings/type=building/*', hive_partitioning=1)
WHERE {bbox}""", "buildings.geojson")
print("with height:", sum(1 for f in b if f["properties"]["height"]),
      "with floors:", sum(1 for f in b if f["properties"]["num_floors"]))

dump(f"""
SELECT id, class, subtype, names.primary AS name, ST_AsGeoJSON(geometry) AS geom
FROM read_parquet('{BASE}/theme=transportation/type=segment/*', hive_partitioning=1)
WHERE subtype='road' AND {bbox}""", "roads.geojson")

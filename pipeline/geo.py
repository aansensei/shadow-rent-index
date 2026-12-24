"""One time download of Madison area outlines: ZIPs and lakes from the Census TIGERweb service,
and the UW campus from OpenStreetMap.

The result is committed as web/public/data/geo.json.
"""

import json
import urllib.parse
import urllib.request
from pathlib import Path

from collect import ZIPS, fetch

OUTPUT = Path(__file__).resolve().parent.parent / "web" / "public" / "data" / "geo.json"
BASE = "https://tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb/"
LAKES = ["Mendota Lk", "Monona Lk", "Lk Waubesa", "Lk Kegonsa", "Lk Wingra"]


# west, south, east, north of the Madison area
AREA = "-89.75,42.90,-89.10,43.30"


def query(layer, where, fields):
    params = urllib.parse.urlencode({
        "where": where,
        "geometry": AREA,
        "geometryType": "esriGeometryEnvelope",
        "inSR": 4326,
        "outFields": fields,
        "outSR": 4326,
        "maxAllowableOffset": 0.0007,
        "geometryPrecision": 4,
        "f": "geojson",
    })
    return json.loads(fetch(f"{BASE}{layer}/query?{params}"))["features"]


def campus_rings():
    params = urllib.parse.urlencode({
        "q": "University of Wisconsin-Madison",
        "format": "jsonv2",
        "polygon_geojson": 1,
        "polygon_threshold": 0.0004,
        "limit": 1,
    })
    request = urllib.request.Request(
        f"https://nominatim.openstreetmap.org/search?{params}", headers={"User-Agent": "rent-map-outline/1.0"}
    )
    with urllib.request.urlopen(request, timeout=60) as response:
        return rings(json.load(response)[0]["geojson"])


def rings(geometry):
    polygons = geometry["coordinates"] if geometry["type"] == "MultiPolygon" else [geometry["coordinates"]]
    return [ring for polygon in polygons for ring in polygon]


def main():
    codes = ",".join(f"'{code}'" for code in ZIPS)
    zips = query("PUMA_TAD_TAZ_UGA_ZCTA/MapServer/1", f"ZCTA5 IN ({codes})", "ZCTA5")
    names = ",".join(f"'{name}'" for name in LAKES)
    water = query("Hydro/MapServer/1", f"NAME IN ({names})", "NAME")
    payload = {
        "zips": {f["properties"]["ZCTA5"]: rings(f["geometry"]) for f in zips},
        "lakes": {f["properties"]["NAME"]: rings(f["geometry"]) for f in water},
        "campus": campus_rings(),
    }
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    OUTPUT.write_text(json.dumps(payload, separators=(",", ":")), encoding="utf-8")
    print(f"{len(payload['zips'])} ZIPs, lakes {list(payload['lakes'])}, {OUTPUT.stat().st_size} bytes")


if __name__ == "__main__":
    main()

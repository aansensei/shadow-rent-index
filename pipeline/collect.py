"""Daily collector. Standard library only.

Each source is fetched independently. A source that fails keeps its last good
file in data/ and is marked not ok in data/status.json.

    python pipeline/collect.py          fetch every source
    python pipeline/collect.py --check  exit 1 if the last fetch had a failure
"""

import csv
import datetime as dt
import io
import json
import re
import sys
import time
import urllib.request
import urllib.robotparser
from html import unescape
from pathlib import Path

from build import year_over_year
from stats import forecast, record_forecasts

DATA = Path(__file__).resolve().parent.parent / "data"
GEO = DATA.parent / "web" / "public" / "data" / "geo.json"
USER_AGENT = "shadow-rent-index/2.0 (+https://github.com/aansensei/shadow-rent-index)"

MPM_ROOT = "https://www.madisonproperty.com"
MPM_PAGE = MPM_ROOT + "/SearchResults"
# below this the page layout has changed or the response is not the listing table
MPM_MIN_UNITS = 50

MCDA_ROOT = "https://www.madisoncampusanddowntownapartments.com"
# the file the site's own search page loads: every building with its floor plans and asking rents
MCDA_DATA = MCDA_ROOT + "/jtwdata.j?m=0"
# downtown, the campus south side and University Heights
MCDA_ZIPS = ["53703", "53715", "53726"]
MCDA_MIN_PLANS = 300
# some buildings quote a price per person on a whole apartment: two or more bedrooms starting under this much
# for each, or a top price at least three times the bottom one
MCDA_MIN_PER_BEDROOM = 400
# prices and sizes only: no names, addresses or phone numbers are kept
PLAN_FIELDS = ["building", "plan", "zip", "beds", "baths", "low", "high", "rented"]

ZILLOW = "https://files.zillowstatic.com/research/public_csvs/zori/{}_zori_uc_sfrcondomfr_sm_month.csv"
# seasonally adjusted metro series, for the three month rate
ZILLOW_SA = "https://files.zillowstatic.com/research/public_csvs/zori/Metro_zori_uc_sfrcondomfr_sm_sa_month.csv"
ZORI_REGIONS = {"us": "United States", "madison": "Madison, WI"}
ZIPS = [
    "53527", "53532", "53562", "53590", "53593", "53597", "53703", "53704", "53705",
    "53711", "53713", "53714", "53715", "53716", "53717", "53718", "53719", "53726",
]

# CPI-U, rent of primary residence, U.S. city average, not seasonally adjusted
CPI_URL = "https://fred.stlouisfed.org/graph/fredgraph.csv?id=CUUR0000SEHA"

LISTING_FIELDS = ["id", "beds", "baths", "sqft", "rent", "available", "area", "city", "type", "lease"]


def fetch(url, attempts=3):
    request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    for attempt in range(1, attempts + 1):
        try:
            with urllib.request.urlopen(request, timeout=120) as response:
                return response.read().decode("utf-8-sig", "replace")
        except OSError:
            if attempt == attempts:
                raise
            time.sleep(5 * attempt)


def _cell(row, name):
    match = re.search(r'<td[^>]*class="[^"]*\b%s\b[^"]*"[^>]*>(.*?)</td>' % name, row, re.S)
    if not match:
        return ""
    text = re.sub(r"<[^>]+>", " ", match.group(1))
    return re.sub(r"\s+", " ", unescape(text)).strip()


def parse_listings(page):
    """Turn the listing table into one dict per unit that has a rent and a bedroom count."""
    units = {}
    for row in re.findall(r"<tr[^>]*data-entityid[^>]*>(.*?)</tr>", page, re.S):
        unit = re.search(r"unit\?id=(\w+)", row)
        rent = re.fullmatch(r"\$([\d,]+)", _cell(row, "colRent"))
        beds = re.match(r"(Studio|\d+)", _cell(row, "colBeds"))
        if not (unit and rent and beds):
            continue
        sqft = _cell(row, "colSqFt").replace(",", "")
        units[unit.group(1)] = {
            "id": unit.group(1),
            "beds": 0 if beds.group(1) == "Studio" else int(beds.group(1)),
            "baths": _cell(row, "colBaths"),
            "sqft": int(sqft) if sqft.isdigit() else "",
            "rent": int(rent.group(1).replace(",", "")),
            "available": _cell(row, "colAvail"),
            "area": _cell(row, "colLocation"),
            "city": _cell(row, "colCity"),
            "type": _cell(row, "colType"),
            "lease": _cell(row, "colLease"),
        }
    return sorted(units.values(), key=lambda u: u["id"])


def robots_allows(root, url):
    robots = urllib.robotparser.RobotFileParser()
    robots.parse(fetch(root + "/robots.txt").splitlines())
    return robots.can_fetch(USER_AGENT, url)


def collect_listings(today):
    if not robots_allows(MPM_ROOT, MPM_PAGE):
        raise RuntimeError("robots.txt disallows the listing page")
    units = parse_listings(fetch(MPM_PAGE))
    if len(units) < MPM_MIN_UNITS:
        raise RuntimeError(f"only {len(units)} units parsed")
    folder = DATA / "snapshots"
    folder.mkdir(parents=True, exist_ok=True)
    with open(folder / f"{today}.csv", "w", newline="", encoding="utf-8") as handle:
        writer = csv.DictWriter(handle, LISTING_FIELDS, lineterminator="\n")
        writer.writeheader()
        writer.writerows(units)
    return today


def inside(x, y, ring):
    """Ray casting: a point is inside when a ray to its right crosses the outline an odd number of times."""
    hit = False
    for (x1, y1), (x2, y2) in zip(ring, ring[1:] + ring[:1]):
        if (y1 > y) != (y2 > y) and x < (x2 - x1) * (y - y1) / (y2 - y1) + x1:
            hit = not hit
    return hit


def parse_plans(payload, outlines):
    """One row per priced floor plan of a single size, for buildings inside the campus and downtown ZIP codes."""
    rows = []
    for building in json.loads(payload)["items"]:
        code = next(
            (z for z in MCDA_ZIPS if any(inside(building["lng"], building["lat"], r) for r in outlines.get(z, []))),
            None,
        )
        if code is None:
            continue
        for plan in building["configs"]:
            sizes = [n for n in range(6) if plan.get(f"b{n}")]
            # single rooms are priced per person, and a plan covering two sizes has one range that cannot be split
            if len(sizes) != 1 or plan.get("sr") or not plan.get("pn"):
                continue
            low = int(plan["pn"])
            high = max(low, int(plan.get("px") or low))
            if sizes[0] >= 2 and (low < MCDA_MIN_PER_BEDROOM * sizes[0] or high >= 3 * low):
                continue
            rows.append({
                "building": building["i"],
                "plan": plan["id"],
                "zip": code,
                "beds": sizes[0],
                "baths": plan.get("bc") or "",
                "low": low,
                "high": high,
                "rented": int(bool(plan.get("ir"))),
            })
    return sorted(rows, key=lambda r: (r["building"], r["plan"]))


def collect_floorplans(today):
    if not robots_allows(MCDA_ROOT, MCDA_DATA):
        raise RuntimeError("robots.txt disallows the listing data")
    rows = parse_plans(fetch(MCDA_DATA), json.loads(GEO.read_text(encoding="utf-8"))["zips"])
    if len(rows) < MCDA_MIN_PLANS:
        raise RuntimeError(f"only {len(rows)} floor plans parsed")
    folder = DATA / "floorplans"
    folder.mkdir(parents=True, exist_ok=True)
    with open(folder / f"{today}.csv", "w", newline="", encoding="utf-8") as handle:
        writer = csv.DictWriter(handle, PLAN_FIELDS, lineterminator="\n")
        writer.writeheader()
        writer.writerows(rows)
    return today


def parse_zori(text, wanted):
    """Pick rows by RegionName and return {name: {"YYYY-MM": value}}."""
    reader = csv.DictReader(io.StringIO(text))
    months = [c for c in reader.fieldnames if re.fullmatch(r"\d{4}-\d{2}-\d{2}", c)]
    found = {}
    for row in reader:
        if row["RegionName"] in wanted:
            found[row["RegionName"]] = {
                m[:7]: round(float(row[m]), 2) for m in months if row[m]
            }
    return found


def collect_zori():
    metros = parse_zori(fetch(ZILLOW.format("Metro")), set(ZORI_REGIONS.values()))
    zips = parse_zori(fetch(ZILLOW.format("Zip")), set(ZIPS))
    missing = [name for name in ZORI_REGIONS.values() if name not in metros]
    if missing or not zips:
        raise RuntimeError(f"Zillow rows missing: {missing or 'all ZIP codes'}")
    adjusted = parse_zori(fetch(ZILLOW_SA), set(ZORI_REGIONS.values()))
    payload = {
        "markets": {key: metros[name] for key, name in ZORI_REGIONS.items()},
        "adjusted": {key: adjusted[name] for key, name in ZORI_REGIONS.items()},
        "zips": dict(sorted(zips.items())),
    }
    write_json(DATA / "zori.json", payload)
    return max(payload["markets"]["us"])


def parse_cpi(text):
    rows = csv.reader(io.StringIO(text))
    next(rows)
    # months with no published index (such as October 2025) come through empty
    return {date[:7]: float(value) for date, value in rows if value not in ("", ".") and date >= "2014-01"}


def collect_cpi():
    series = parse_cpi(fetch(CPI_URL))
    if len(series) < 100:
        raise RuntimeError(f"only {len(series)} CPI months parsed")
    write_json(DATA / "cpi.json", series)
    return max(series)


def write_json(path, payload):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(payload, separators=(",", ":")) + "\n", encoding="utf-8")


def run():
    today = dt.datetime.now(dt.timezone.utc).date().isoformat()
    status_path = DATA / "status.json"
    status = json.loads(status_path.read_text(encoding="utf-8")) if status_path.exists() else {}
    sources = {
        "listings": lambda: collect_listings(today),
        "floorplans": lambda: collect_floorplans(today),
        "zori": collect_zori,
        "cpi": collect_cpi,
    }
    for name, collect in sources.items():
        previous = status.get(name, {})
        try:
            status[name] = {"ok": True, "checked": today, "latest": collect()}
            print(f"{name}: ok, latest {status[name]['latest']}")
        except Exception as error:
            status[name] = {"ok": False, "checked": today, "latest": previous.get("latest")}
            print(f"{name}: FAILED, {type(error).__name__}: {error}", file=sys.stderr)
    write_json(status_path, status)
    record(today)


def record(today):
    """Append forecasts for months that have none yet, so they can be scored later."""
    zori = json.loads((DATA / "zori.json").read_text(encoding="utf-8"))
    official = year_over_year(json.loads((DATA / "cpi.json").read_text(encoding="utf-8")))
    result = forecast(year_over_year(zori["markets"]["us"]), official)
    path = DATA / "forecast_record.json"
    previous = json.loads(path.read_text(encoding="utf-8")) if path.exists() else {}
    write_json(path, record_forecasts(previous, result, today))


def check():
    status = json.loads((DATA / "status.json").read_text(encoding="utf-8"))
    failed = [name for name, entry in status.items() if not entry["ok"]]
    if failed:
        sys.exit("Sources serving old data: " + ", ".join(failed))


if __name__ == "__main__":
    check() if "--check" in sys.argv else run()

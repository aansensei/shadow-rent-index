"""Turn the files in data/ into the single JSON the site reads."""

import csv
import json
import statistics
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"
OUTPUT = ROOT / "web" / "public" / "data" / "site.json"

MAX_SHIFT = 24


def month_add(month, count):
    year, number = map(int, month.split("-"))
    index = year * 12 + number - 1 + count
    return f"{index // 12}-{index % 12 + 1:02d}"


def year_over_year(series):
    """Percent change from the same month a year earlier, where both months exist."""
    result = {}
    for month, value in series.items():
        before = series.get(month_add(month, -12))
        if before:
            result[month] = round((value / before - 1) * 100, 3)
    return result


def shift_fit(market, official, max_shift=MAX_SHIFT):
    """Correlation between the market at month t and the official figure at month t+shift."""
    fits = []
    for shift in range(max_shift + 1):
        pairs = [
            (value, official[month_add(month, shift)])
            for month, value in market.items()
            if month_add(month, shift) in official
        ]
        xs, ys = zip(*pairs)
        fits.append({"shift": shift, "r": round(statistics.correlation(xs, ys), 4), "n": len(pairs)})
    return fits


def lag_summary(market_levels, official):
    market = year_over_year(market_levels)
    fits = shift_fit(market, official)
    best = max(fits, key=lambda f: f["r"])
    latest_market = max(market)
    latest_official = max(official)
    return {
        "market": market,
        "fits": fits,
        "best": best["shift"],
        "now": {
            "market": {"month": latest_market, "value": market[latest_market]},
            "official": {"month": latest_official, "value": official[latest_official]},
        },
    }


def read_snapshot(path):
    with open(path, newline="", encoding="utf-8") as handle:
        rows = list(csv.DictReader(handle))
    for row in rows:
        row["beds"] = int(row["beds"])
        row["rent"] = int(row["rent"])
        row["sqft"] = int(row["sqft"]) if row["sqft"] else None
    return rows


def is_whole_home(unit):
    """Single rooms and sublets are priced differently from a lease on a whole home."""
    return unit["type"] != "Room" and unit["lease"] != "Sublet"


def daily_summary(date, units):
    by_beds = {}
    for unit in units:
        if is_whole_home(unit):
            by_beds.setdefault(min(unit["beds"], 4), []).append(unit["rent"])
    return {
        "date": date,
        "units": sum(len(rents) for rents in by_beds.values()),
        "median": {str(beds): statistics.median(rents) for beds, rents in sorted(by_beds.items())},
    }


def latest_change(series):
    change = year_over_year(series)
    latest = max(change)
    return {"month": latest, "value": change[latest]}


def zip_summary(series):
    latest = max(series)
    change = year_over_year(series).get(latest)
    return {
        "month": latest,
        "rent": series[latest],
        "change": change,
        "history": [[month, series[month]] for month in sorted(series)[-61:]],
    }


def build():
    zori = json.loads((DATA / "zori.json").read_text(encoding="utf-8"))
    official = year_over_year(json.loads((DATA / "cpi.json").read_text(encoding="utf-8")))
    snapshots = sorted((DATA / "snapshots").glob("*.csv"))
    units = read_snapshot(snapshots[-1])
    return {
        "status": json.loads((DATA / "status.json").read_text(encoding="utf-8")),
        "official": official,
        # the CPI series is national, so the delay is only measured against the national market
        "lag": lag_summary(zori["markets"]["us"], official),
        "madison": latest_change(zori["markets"]["madison"]),
        "zips": {code: zip_summary(series) for code, series in zori["zips"].items()},
        "listings": {
            "date": snapshots[-1].stem,
            "units": [u for u in units if is_whole_home(u)],
            "excluded": sum(not is_whole_home(u) for u in units),
        },
        "history": [daily_summary(p.stem, read_snapshot(p)) for p in snapshots],
    }


if __name__ == "__main__":
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    payload = build()
    OUTPUT.write_text(json.dumps(payload, separators=(",", ":")), encoding="utf-8")
    lag = payload["lag"]
    print(f"best shift {lag['best']} months, r={lag['fits'][lag['best']]['r']}, now {lag['now']}")
    print(f"{len(payload['listings']['units'])} units, {len(payload['zips'])} ZIP codes -> {OUTPUT}")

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


def plan_stats(rows):
    return {
        "plans": len(rows),
        "rented": sum(r["rented"] for r in rows),
        "low": min(r["low"] for r in rows),
        "median": round(statistics.median(r["low"] for r in rows)),
        "high": max(r["high"] for r in rows),
    }


def floorplan_summary(folder):
    """The newest floor plan snapshot by size, with the share marked rented on every collected day."""
    days = []
    for path in sorted(folder.glob("*.csv")):
        with open(path, newline="", encoding="utf-8") as handle:
            rows = [{k: int(r[k]) for k in ("building", "beds", "low", "high", "rented")} for r in csv.DictReader(handle)]
        if rows:
            days.append((path.stem, rows))
    if not days:
        return None
    date, rows = days[-1]
    sizes = sorted({r["beds"] for r in rows})
    return {
        "date": date,
        "buildings": len({r["building"] for r in rows}),
        "all": plan_stats(rows),
        "beds": [{"beds": n, **plan_stats([r for r in rows if r["beds"] == n])} for n in sizes],
        "history": [{"date": d, "plans": len(rs), "rented": sum(r["rented"] for r in rs)} for d, rs in days],
    }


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


def first_seen(snapshots):
    seen = {}
    for path in snapshots:
        for unit in read_snapshot(path):
            seen.setdefault(unit["id"], path.stem)
    return seen


def build():
    # imported here because stats builds on the month arithmetic above
    from stats import annualized_three_months, changes, forecast, predicted_rent, price_model

    zori = json.loads((DATA / "zori.json").read_text(encoding="utf-8"))
    official = year_over_year(json.loads((DATA / "cpi.json").read_text(encoding="utf-8")))
    snapshots = sorted((DATA / "snapshots").glob("*.csv"))
    units = read_snapshot(snapshots[-1])
    model = price_model([u for u in units if is_whole_home(u)])
    seen = first_seen(snapshots)
    for unit in units:
        unit["whole"] = is_whole_home(unit)
        unit["since"] = seen[unit["id"]]
        unit["expected"] = predicted_rent(model, unit) if unit["whole"] and unit["sqft"] else None
    history = []
    previous = None
    for path in snapshots:
        day = read_snapshot(path)
        history.append(daily_summary(path.stem, day) | {"changes": changes(previous, day) if previous else None})
        previous = day
    record = DATA / "forecast_record.json"
    return {
        "status": json.loads((DATA / "status.json").read_text(encoding="utf-8")),
        "official": official,
        # the CPI series is national, so the delay is only measured against the national market
        "lag": lag_summary(zori["markets"]["us"], official),
        "madison": latest_change(zori["markets"]["madison"]),
        "zips": {code: zip_summary(series) for code, series in zori["zips"].items()},
        "forecast": forecast(year_over_year(zori["markets"]["us"]), official),
        "record": json.loads(record.read_text(encoding="utf-8")) if record.exists() else {},
        "momentum": {key: annualized_three_months(series) for key, series in zori["adjusted"].items()},
        "model": model,
        "listings": {"date": snapshots[-1].stem, "units": units},
        "history": history,
        "floorplans": floorplan_summary(DATA / "floorplans"),
    }


if __name__ == "__main__":
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    payload = build()
    OUTPUT.write_text(json.dumps(payload, separators=(",", ":")), encoding="utf-8")
    lag = payload["lag"]
    print(f"best shift {lag['best']} months, r={lag['fits'][lag['best']]['r']}, now {lag['now']}")
    print(f"{len(payload['listings']['units'])} units, {len(payload['zips'])} ZIP codes -> {OUTPUT}")
    print("forecast delay", payload["forecast"]["delay"], payload["forecast"]["path"][-1], payload["momentum"])
    for row in payload["forecast"]["backtest"]:
        print(row)
    print({k: v for k, v in payload["model"].items() if k not in ("beta", "effects")})
    for row in payload["model"]["effects"]:
        print(row)

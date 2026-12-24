"""Forecast, backtest, price model and day to day changes. Standard library only."""

import math
import statistics

from build import month_add, shift_fit

HORIZONS = (3, 6, 12)
BACKTEST_FROM = "2021-01"


def quantile(values, share):
    """Linear interpolation between order statistics."""
    ordered = sorted(values)
    position = (len(ordered) - 1) * share
    low = math.floor(position)
    high = math.ceil(position)
    return ordered[low] + (ordered[high] - ordered[low]) * (position - low)


def fit_delay(market, official, horizon):
    """Best delay of at least `horizon` months and the straight line fitted at that delay."""
    delay = max(shift_fit(market, official)[horizon:], key=lambda f: f["r"])["shift"]
    pairs = [
        (market[month_add(month, -delay)], value)
        for month, value in official.items()
        if month_add(month, -delay) in market
    ]
    slope, intercept = statistics.linear_regression(*zip(*pairs))
    return delay, slope, intercept


def backtest(market, official, horizons=HORIZONS, start=BACKTEST_FROM):
    """Walk forward: each forecast is fitted only on months up to the one it is made in.

    The comparison is "no change", which repeats the latest official figure.
    """
    results = []
    last = max(official)
    for horizon in horizons:
        model, naive = [], []
        origin = start
        while month_add(origin, horizon) <= last:
            target = month_add(origin, horizon)
            if origin in official and target in official:
                seen_market = {m: v for m, v in market.items() if m <= origin}
                seen_official = {m: v for m, v in official.items() if m <= origin}
                delay, slope, intercept = fit_delay(seen_market, seen_official, horizon)
                driver = month_add(target, -delay)
                if driver in seen_market:
                    model.append(intercept + slope * seen_market[driver] - official[target])
                    naive.append(official[origin] - official[target])
            origin = month_add(origin, 1)
        results.append({
            "horizon": horizon,
            "n": len(model),
            "model": round(math.sqrt(statistics.fmean(e * e for e in model)), 2),
            "naive": round(math.sqrt(statistics.fmean(e * e for e in naive)), 2),
            "bias": round(statistics.fmean(model), 2),
            # actual minus forecast, so these add straight onto a new forecast
            "low": round(quantile([-e for e in model], 0.1), 2),
            "high": round(quantile([-e for e in model], 0.9), 2),
        })
    return results


def forecast(market, official):
    """Official figure for the months the market has already covered, plus the backtest."""
    delay, slope, intercept = fit_delay(market, official, 0)
    path = []
    month = month_add(max(official), 1)
    while month_add(month, -delay) <= max(market):
        driver = month_add(month, -delay)
        if driver in market:
            path.append({"month": month, "value": round(intercept + slope * market[driver], 2)})
        month = month_add(month, 1)
    return {"delay": delay, "slope": round(slope, 3), "intercept": round(intercept, 3),
            "path": path, "backtest": backtest(market, official)}


def record_forecasts(record, result, made):
    """Keep the first forecast ever published for each month. Rows are never rewritten.

    Only months at least a year past the last published figure are kept, the one
    distance at which the backtest beats "no change".
    """
    year_ahead = next(b for b in result["backtest"] if b["horizon"] == 12)
    for point in result["path"][11:]:
        record.setdefault(point["month"], {
            "made": made,
            "value": point["value"],
            "low": round(point["value"] + year_ahead["low"], 2),
            "high": round(point["value"] + year_ahead["high"], 2),
        })
    return dict(sorted(record.items()))


def annualized_three_months(series):
    """Change over three months expressed as a yearly rate. Use on seasonally adjusted data."""
    latest = max(series)
    before = series[month_add(latest, -3)]
    return {"month": latest, "value": round(((series[latest] / before) ** 4 - 1) * 100, 2)}


def invert(matrix):
    size = len(matrix)
    work = [list(row) + [float(i == j) for j in range(size)] for i, row in enumerate(matrix)]
    for column in range(size):
        pivot = max(range(column, size), key=lambda r: abs(work[r][column]))
        if abs(work[pivot][column]) < 1e-10:
            raise ValueError("columns are not independent")
        work[column], work[pivot] = work[pivot], work[column]
        work[column] = [v / work[column][column] for v in work[column]]
        for other in range(size):
            if other != column:
                factor = work[other][column]
                work[other] = [a - factor * b for a, b in zip(work[other], work[column])]
    return [row[size:] for row in work]


def least_squares(rows, targets):
    """Ordinary least squares with standard errors and leave one out residuals."""
    width = len(rows[0])
    gram = [[sum(r[i] * r[j] for r in rows) for j in range(width)] for i in range(width)]
    inverse = invert(gram)
    moment = [sum(r[i] * y for r, y in zip(rows, targets)) for i in range(width)]
    beta = [sum(inverse[i][j] * moment[j] for j in range(width)) for i in range(width)]
    residuals = [y - sum(b * x for b, x in zip(beta, r)) for r, y in zip(rows, targets)]
    variance = sum(e * e for e in residuals) / (len(rows) - width)
    errors = [math.sqrt(variance * inverse[i][i]) for i in range(width)]
    left_out = []
    for row, residual in zip(rows, residuals):
        leverage = sum(row[i] * inverse[i][j] * row[j] for i in range(width) for j in range(width))
        # a home that alone defines a column has leverage 1 and cannot be left out
        if leverage < 0.999:
            left_out.append(residual / (1 - leverage))
    mean = statistics.fmean(targets)
    total = sum((y - mean) ** 2 for y in targets)
    return {"beta": beta, "errors": errors, "left_out": left_out,
            "r2": 1 - sum(e * e for e in residuals) / total}


def bath_count(text):
    head = text.split()[0] if text else ""
    return float(head) if head.replace(".", "", 1).isdigit() else 1.0


# name, label shown on the site, value for one unit
TERMS = (
    ("intercept", "Base", lambda u: 1.0),
    ("size", "Floor area, for each 10% more", lambda u: math.log(u["sqft"])),
    # one column per count, because a second bedroom is not worth the same as a first
    ("bed1", "1 bedroom instead of a studio", lambda u: float(u["beds"] == 1)),
    ("bed2", "2 bedrooms instead of a studio", lambda u: float(u["beds"] == 2)),
    ("bed3", "3 bedrooms instead of a studio", lambda u: float(u["beds"] == 3)),
    ("bed4", "4 or more instead of a studio", lambda u: float(u["beds"] >= 4)),
    ("baths", "One more bathroom", lambda u: bath_count(u["baths"])),
    ("downtown", "Downtown instead of Campus", lambda u: float(u["area"] == "Downtown")),
    ("outer", "Outer areas instead of Campus", lambda u: float(u["area"] not in ("Campus", "Downtown"))),
    ("house", "House, townhome or duplex", lambda u: float(u["type"] in ("House", "Townhome", "Duplex"))),
    ("now", "Open now instead of a later date", lambda u: float(u["available"] == "Now")),
)


def features(unit):
    return [value(unit) for _, _, value in TERMS]


def price_model(units):
    """Hedonic regression of log rent on what a home offers."""
    sample = [u for u in units if u["sqft"]]
    fit = least_squares([features(u) for u in sample], [math.log(u["rent"]) for u in sample])

    def effect(name, coefficient):
        if name == "size":
            return (1.1 ** coefficient - 1) * 100
        return (math.exp(coefficient) - 1) * 100

    effects = [
        {"name": name, "label": label, "value": round(effect(name, b), 1),
         "low": round(effect(name, b - 1.96 * se), 1), "high": round(effect(name, b + 1.96 * se), 1)}
        for (name, label, _), b, se in zip(TERMS, fit["beta"], fit["errors"])
        if name != "intercept"
    ]
    misses = [abs(math.exp(e) - 1) for e in fit["left_out"]]
    return {
        "beta": {name: round(b, 6) for (name, _, _), b in zip(TERMS, fit["beta"])},
        "effects": effects,
        "n": len(sample),
        "r2": round(fit["r2"], 3),
        "typicalMiss": round(statistics.median(misses) * 100, 1),
        "low": round(quantile(fit["left_out"], 0.1), 4),
        "high": round(quantile(fit["left_out"], 0.9), 4),
    }


def predicted_rent(model, unit):
    total = sum(model["beta"][name] * value for (name, _, _), value in zip(TERMS, features(unit)))
    return round(math.exp(total))


def changes(before, after):
    """What moved between two snapshots, matched by unit id."""
    old = {u["id"]: u["rent"] for u in before}
    new = {u["id"]: u["rent"] for u in after}
    shared = old.keys() & new.keys()
    return {
        "added": len(new.keys() - old.keys()),
        "removed": len(old.keys() - new.keys()),
        "raised": sum(new[i] > old[i] for i in shared),
        "cut": sum(new[i] < old[i] for i in shared),
    }

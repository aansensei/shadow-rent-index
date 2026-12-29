"""Draw the animated README banner from the files in data/."""

import calendar
import json
import math
from pathlib import Path

from build import lag_summary, month_add, year_over_year

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"
IMAGES = ROOT / "docs" / "images"

THEMES = {
    "light": {"bg": "#ffffff", "edge": "#dde0ea", "ink": "#17192a", "soft": "#5b5f75",
              "sun": "#f59b14", "shade": "#5a54a6", "wait": "#eef0f6"},
    "dark": {"bg": "#12112b", "edge": "#2c2a55", "ink": "#f5f5fb", "soft": "#a9abc4",
             "sun": "#ffaa2b", "shade": "#9a93f0", "wait": "#1c1b3d"},
}

# positions are in viewBox units; the phone card is shown at about half size, so its type is larger
LAYOUTS = {
    "": {"size": (1280, 440), "logo": (56, 44, 1.6, 30), "title": (56, 170, 47, 54), "ask": (264, 20),
         "plot": (600, 1224, 100, 372), "legend": [(600, 52), (822, 52)], "count": (56, 362, 76, 164, 18),
         "note": (408, 15), "tick": 15, "stroke": 3},
    "-phone": {"size": (720, 900), "logo": (40, 40, 2.0, 38), "title": (40, 164, 58, 66), "ask": (282, 28),
               "plot": (84, 684, 390, 680), "legend": [(40, 338), (362, 338)], "count": (40, 816, 104, 190, 28),
               "note": (868, 22), "tick": 22, "stroke": 4},
}

SECONDS = 12
# shares of one loop, in percent: rest as published, slide back, rest on the match, return
SLIDE_FROM, SLIDE_TO, RETURN_FROM, RETURN_TO = 18, 48, 88, 96


def month_name(month):
    year, number = month.split("-")
    return f"{calendar.month_abbr[int(number)]} {year}"


def step_keyframes(name, windows):
    """Keyframes that show an element only inside the given (start, end) percentages."""
    stops = {0.0: int(any(start <= 0 < end for start, end in windows))}
    for start, end in windows:
        if start > 0:
            stops[round(start, 3)] = 1
        if end < 100:
            stops[round(end, 3)] = 0
    stops[100.0] = stops[0.0]
    body = "".join(f"{at:g}%{{opacity:{value}}}" for at, value in sorted(stops.items()))
    return f"@keyframes {name}{{{body}}}"


def count_windows(count, best):
    """When the counter reads this many months, on the way back and on the way out again."""
    out = (SLIDE_TO - SLIDE_FROM) / best
    home = (RETURN_TO - RETURN_FROM) / best
    rise = SLIDE_FROM + (count - 0.5) * out
    fall = RETURN_FROM + (best - count + 0.5) * home
    if count == 0:
        return [(0, SLIDE_FROM + 0.5 * out), (RETURN_FROM + (best - 0.5) * home, 100)]
    if count == best:
        return [(rise, RETURN_FROM + 0.5 * home)]
    return [(rise, rise + out), (fall - home, fall)]


def render(market, official, summary, theme, layout):
    color, box = THEMES[theme], LAYOUTS[layout]
    width, height = box["size"]
    left, right, top, bottom = box["plot"]
    best = summary["best"]
    months = sorted(market)
    step = (right - left) / (len(months) - 1)
    ceiling = math.ceil(max(max(market.values()), max(official.get(m, 0) for m in months)) / 4) * 4

    def x(month):
        year, number = map(int, month.split("-"))
        first_year, first_number = map(int, months[0].split("-"))
        return left + ((year - first_year) * 12 + number - first_number) * step

    def y(value):
        return bottom - value / ceiling * (bottom - top)

    def path(series, wanted):
        return "M" + "L".join(f"{x(m):.1f} {y(series[m]):.1f}" for m in wanted)

    slide = best * step
    matched = x(month_add(max(official), -best))
    asking = path(market, months)
    cpi = path(official, sorted(m for m in official if x(m) <= right + 0.5))
    tick = box["tick"]

    def text(px, py, size, content, fill="ink", weight=400, extra=""):
        return f'<text x="{px}" y="{py}" font-size="{size}" font-weight="{weight}" fill="{color[fill]}"{extra}>{content}</text>'

    styles = [
        'text{font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}',
        f".slide{{transform:translateX({-slide:.1f}px);animation:slide {SECONDS}s linear infinite}}",
        f"@keyframes slide{{0%,{SLIDE_FROM}%{{transform:none}}{SLIDE_TO}%,{RETURN_FROM}%"
        f"{{transform:translateX({-slide:.1f}px)}}{RETURN_TO}%,100%{{transform:none}}}}",
        f".before{{opacity:0;animation:before {SECONDS}s step-end infinite}}",
        step_keyframes("before", [(0, SLIDE_FROM), (RETURN_TO, 100)]),
        f".after{{animation:after {SECONDS}s linear infinite}}",
        f"@keyframes after{{0%,{SLIDE_TO - 4}%{{opacity:0}}{SLIDE_TO + 3}%,{RETURN_FROM - 2}%{{opacity:1}}"
        f"{RETURN_FROM + 2}%,100%{{opacity:0}}}}",
        ".pulse{animation:pulse 2s ease-out infinite}",
        "@keyframes pulse{0%{r:5px;opacity:.8}100%{r:18px;opacity:0}}",
    ]

    counters = []
    number_x, number_y, number_size, label_x, label_size = box["count"]
    for count in range(best + 1):
        styles.append(step_keyframes(f"n{count}", count_windows(count, best)))
        styles.append(f".n{count}{{opacity:{int(count == best)};animation:n{count} {SECONDS}s step-end infinite}}")
        counters.append(
            f'<g class="n{count}">'
            + text(number_x, number_y, number_size, count, "sun", 700)
            + text(label_x, number_y - label_size * 1.45, label_size, "months moved back", "soft")
            + text(label_x, number_y - 2, label_size, f"correlation {summary['fits'][count]['r']:.2f}", "ink", 600)
            + "</g>"
        )
    styles.append("@media(prefers-reduced-motion:reduce){*{animation:none!important}.pulse{opacity:0}}")

    grid = "".join(
        f'<path d="M{left} {y(value):.1f}H{right}" stroke="{color["edge"]}"/>'
        + text(left - 10, f"{y(value) + tick / 3:.1f}", tick, f"{value}%", "soft", extra=' text-anchor="end"')
        for value in range(0, ceiling + 1, 4)
    )
    years = "".join(
        text(f"{x(m):.1f}", bottom + tick * 1.7, tick, m[:4], "soft", extra=' text-anchor="middle"')
        for m in months
        if m.endswith("-01") and int(m[:4]) % 2 == 0
    )
    logo_x, logo_y, scale, name_size = box["logo"]
    title_x, title_y, title_size, leading = box["title"]
    ask_y, ask_size = box["ask"]
    note_y, note_size = box["note"]
    legend = "".join(
        f'<path d="M{px} {py - 5}h24" stroke="{color[key]}" stroke-width="5" stroke-linecap="round"/>'
        + text(px + 34, py, tick + 2, label, "ink", 600)
        for (px, py), key, label in zip(box["legend"], ("sun", "shade"), ("Asking rent", "Official CPI rent"))
    )
    description = (
        f"Animated chart of US rent inflation. The official CPI rent line slides back {best} months "
        f"until it lies on the asking rent line, a correlation of {summary['fits'][best]['r']:.2f}."
    )

    return "".join([
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {width} {height}" width="{width}" height="{height}" role="img">',
        f"<title>Shadow Rent Index</title><desc>{description}</desc><style>{''.join(styles)}</style>",
        f'<clipPath id="plot"><rect x="{left}" y="{top - 20}" width="{right - left}" height="{bottom - top + 24}"/></clipPath>',
        '<filter id="soft" x="-10%" y="-30%" width="120%" height="160%"><feGaussianBlur stdDeviation="6"/></filter>',
        f'<rect x="1" y="1" width="{width - 2}" height="{height - 2}" rx="18" fill="{color["bg"]}" stroke="{color["edge"]}" stroke-width="2"/>',
        f'<g transform="translate({logo_x} {logo_y}) scale({scale})">',
        f'<path d="M9 25h7l13-7h-7z" fill="{color["shade"]}" opacity=".55"/>',
        f'<rect x="9" y="5" width="7" height="20" rx="3.5" fill="{color["sun"]}"/></g>',
        text(logo_x + 34 * scale, logo_y + 23 * scale, name_size, "Shadow Rent", weight=700),
        text(title_x, title_y, title_size, "Rent moves first.", weight=800),
        text(title_x, title_y + leading, title_size, "CPI follows later.", "shade", 800),
        text(title_x, ask_y, ask_size, "How far behind is the official number?", "soft"),
        f'<rect class="after" x="{matched:.1f}" y="{top}" width="{right - matched:.1f}" height="{bottom - top}" fill="{color["wait"]}"/>',
        text(f"{right - 8:.1f}", top + tick + 6, tick, "CPI not out yet", "shade", extra=' class="after" text-anchor="end"'),
        grid,
        years,
        legend,
        text(left + 8, top + tick + 6, tick + 1, "As published", "soft", 600, ' class="before"'),
        text(left + 8, top + tick + 6, tick + 1, f"Moved back {best} months", "shade", 700, ' class="after"'),
        f'<g clip-path="url(#plot)"><g class="slide" fill="none" stroke="{color["shade"]}" stroke-linejoin="round">',
        f'<path d="{cpi}" transform="translate(0 12)" stroke-width="{box["stroke"] * 3}" opacity=".3" filter="url(#soft)"/>',
        f'<path d="{cpi}" stroke-width="{box["stroke"]}"/></g></g>',
        f'<path d="{asking}" fill="none" stroke="{color["sun"]}" stroke-width="{box["stroke"]}" stroke-linejoin="round"/>',
        f'<circle class="pulse" cx="{right}" cy="{y(market[months[-1]]):.1f}" r="5" fill="{color["sun"]}"/>',
        f'<circle cx="{right}" cy="{y(market[months[-1]]):.1f}" r="5" fill="{color["sun"]}"/>',
        *counters,
        text(number_x, note_y, note_size,
             f"US rent, change from a year earlier, {months[0][:4]} to {month_name(months[-1])}.", "soft"),
        "</svg>\n",
    ])


def main():
    zori = json.loads((DATA / "zori.json").read_text(encoding="utf-8"))
    official = year_over_year(json.loads((DATA / "cpi.json").read_text(encoding="utf-8")))
    summary = lag_summary(zori["markets"]["us"], official)
    IMAGES.mkdir(parents=True, exist_ok=True)
    for theme in THEMES:
        for layout in LAYOUTS:
            svg = render(summary["market"], official, summary, theme, layout)
            (IMAGES / f"banner-{theme}{layout}.svg").write_text(svg, encoding="utf-8", newline="\n")
    print(f"banner: {summary['best']} months, {len(THEMES) * len(LAYOUTS)} files")


if __name__ == "__main__":
    main()

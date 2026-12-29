import json
import unittest
import xml.dom.minidom

from banner import render
from build import daily_summary, lag_summary, plan_stats, month_add, shift_fit, year_over_year, zip_summary
from collect import parse_cpi, parse_listings, parse_plans, parse_zori
from stats import backtest, changes, least_squares, quantile, record_forecasts


def row(unit, rent, beds, kind="Apartment"):
    return f"""<tr data-entityid="1">
      <td class="colAddress"><a href="/unit?id={unit}">1 Main St</a></td>
      <td class="colLocation"> Campus </td><td class="colType">{kind}</td>
      <td class="colBeds">{beds}</td><td class="colBedsMid">ignored</td>
      <td class="colSqFt">1,020</td><td class="colLease">Standard</td>
      <td class="colRent">{rent}</td></tr>"""


class ParseTests(unittest.TestCase):
    def test_listing_row(self):
        units = parse_listings(row("1_2", "$1,345", "2 + Den"))
        self.assertEqual(units[0]["rent"], 1345)
        self.assertEqual(units[0]["beds"], 2)
        self.assertEqual(units[0]["sqft"], 1020)
        self.assertEqual(units[0]["area"], "Campus")

    def test_studio_counts_as_zero_and_repeats_collapse(self):
        units = parse_listings(row("9", "$900", "Studio") * 2)
        self.assertEqual([u["beds"] for u in units], [0])

    def test_rows_without_a_rent_or_bed_count_are_dropped(self):
        self.assertEqual(parse_listings(row("1", "Call", "1") + row("2", "$800", "Luxurie Flat")), [])

    def test_zori_and_cpi_skip_blank_months(self):
        zori = parse_zori("RegionName,2024-01-31,2024-02-29\n53703,1500.129,\n", {"53703"})
        self.assertEqual(zori, {"53703": {"2024-01": 1500.13}})
        cpi = parse_cpi("observation_date,X\n2025-09-01,100.0\n2025-10-01,\n")
        self.assertEqual(cpi, {"2025-09": 100.0})


    def test_floor_plans_keep_single_sizes_inside_the_outline(self):
        outlines = {"53703": [[[0, 0], [2, 0], [2, 2], [0, 2]]]}
        plan = {"id": 1, "b1": 1, "bc": 1, "pn": 900, "px": 1100, "ir": 1, "sr": 0}
        both = plan | {"id": 2, "b2": 1}
        room = plan | {"id": 3, "sr": 1}
        per_person = plan | {"id": 4, "b1": 0, "b4": 1, "pn": 625, "px": 6320}
        payload = json.dumps({"items": [
            {"i": 7, "lng": 1, "lat": 1, "configs": [plan, both, room, per_person]},
            {"i": 8, "lng": 5, "lat": 5, "configs": [plan]},
        ]})
        rows = parse_plans(payload, outlines)
        self.assertEqual(rows, [{"building": 7, "plan": 1, "zip": "53703", "beds": 1, "baths": 1, "low": 900, "high": 1100, "rented": 1}])
        self.assertEqual(plan_stats(rows), {"plans": 1, "rented": 1, "low": 900, "median": 900, "high": 1100})


class BuildTests(unittest.TestCase):
    def test_month_add_crosses_years(self):
        self.assertEqual(month_add("2024-01", -1), "2023-12")
        self.assertEqual(month_add("2024-11", 14), "2026-01")

    def test_year_over_year_needs_the_earlier_month(self):
        self.assertEqual(year_over_year({"2023-01": 100.0, "2024-01": 105.0}), {"2024-01": 5.0})

    def test_shift_fit_recovers_a_known_delay(self):
        wave = [0, 1, 4, 9, 7, 3, 2, 6, 8, 5, 1, 0, 2, 7, 9, 4, 3, 5, 8, 6, 2, 1, 4, 7]
        market = {month_add("2020-01", i): v for i, v in enumerate(wave)}
        official = {month_add(m, 5): v for m, v in market.items()}
        fits = shift_fit(market, official, max_shift=8)
        self.assertEqual(max(fits, key=lambda f: f["r"])["shift"], 5)

    def test_summary_leaves_out_rooms(self):
        units = [
            {"beds": 1, "rent": 1000, "type": "Apartment", "lease": "Standard"},
            {"beds": 1, "rent": 400, "type": "Room", "lease": "Standard"},
            {"beds": 6, "rent": 4000, "type": "House", "lease": "Standard"},
        ]
        summary = daily_summary("2026-01-01", units)
        self.assertEqual(summary["units"], 2)
        self.assertEqual(summary["median"], {"1": 1000, "4": 4000})

    def test_zip_summary_change(self):
        summary = zip_summary({"2023-01": 1000.0, "2024-01": 1100.0})
        self.assertEqual((summary["rent"], summary["change"]), (1100.0, 10.0))


class StatsTests(unittest.TestCase):
    def test_quantile_interpolates(self):
        self.assertEqual(quantile([4, 1, 2, 3], 0.5), 2.5)

    def test_least_squares_recovers_a_line(self):
        rows = [[1.0, x] for x in range(8)]
        targets = [3 + 2 * x + (0.1 if x % 2 else -0.1) for x in range(8)]
        fit = least_squares(rows, targets)
        self.assertAlmostEqual(fit["beta"][1], 2, delta=0.05)
        self.assertGreater(fit["r2"], 0.99)
        self.assertEqual(len(fit["left_out"]), 8)

    def test_backtest_beats_no_change_when_the_market_really_leads(self):
        market = {month_add("2016-01", i): (i * 7) % 11 + (i * 3) % 5 for i in range(96)}
        official = {month_add(m, 13): 1 + 0.5 * v for m, v in market.items()}
        row = backtest(market, official, horizons=(12,))[0]
        self.assertEqual(row["model"], 0)
        self.assertGreater(row["naive"], 1)

    def test_recorded_forecasts_are_never_rewritten(self):
        result = {"path": [{"month": month_add("2026-02", i), "value": 3.0} for i in range(12)],
                  "backtest": [{"horizon": 12, "low": -1, "high": 1}]}
        first = record_forecasts({}, result, "2026-01-01")
        self.assertEqual(list(first), ["2027-01"])
        result["path"][-1]["value"] = 9.0
        self.assertEqual(record_forecasts(first, result, "2026-02-01")["2027-01"]["value"], 3.0)

    def test_changes_match_units_by_id(self):
        before = [{"id": "a", "rent": 900}, {"id": "b", "rent": 1000}]
        after = [{"id": "b", "rent": 950}, {"id": "c", "rent": 800}]
        self.assertEqual(changes(before, after), {"added": 1, "removed": 1, "raised": 0, "cut": 1})


class BannerTests(unittest.TestCase):
    def test_banner_counts_up_to_the_measured_delay(self):
        months = [month_add("2015-01", i) for i in range(96)]
        levels = {m: 100 + i * 0.3 + (i % 17) for i, m in enumerate(months)}
        market = year_over_year(levels)
        official = {month_add(m, 5): value for m, value in market.items()}
        summary = lag_summary(levels, official)
        svg = render(summary["market"], official, summary, "dark", "-phone")
        xml.dom.minidom.parseString(svg)
        self.assertIn("Moved back 5 months", svg)
        self.assertEqual(svg.count(">months moved back<"), 6)


if __name__ == "__main__":
    unittest.main()

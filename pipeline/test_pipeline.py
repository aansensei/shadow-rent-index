import unittest

from build import daily_summary, month_add, shift_fit, year_over_year, zip_summary
from collect import parse_cpi, parse_listings, parse_zori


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


if __name__ == "__main__":
    unittest.main()

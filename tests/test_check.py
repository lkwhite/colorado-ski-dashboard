import sys
import unittest
from datetime import date
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "build"))

import check  # noqa: E402

TODAY = date(2026, 12, 23)
GOOD = {"date": "2026-12-23", "base_in": 29, "last_24h_in": 6, "trails_open": 144, "trails": 277, "lifts_open": 18, "lifts": 34}


class Reports(unittest.TestCase):
    def left(self, change, last=None):
        report = {**GOOD, **change}
        return check.check_report(report, last or {}), report

    def test_real_numbers_are_kept(self):
        wrong, report = self.left({"last_7d_in": 11, "season_in": 77, "open_runs": {"green": 20, "blue": 60, "black": 60, "other": 4}})
        self.assertEqual(wrong, {})
        self.assertNotIn("left_out", report)

    def test_a_shut_or_bare_mountain_is_kept(self):
        self.assertEqual(self.left({"base_in": 0, "last_24h_in": 0, "trails_open": 0, "lifts_open": 0})[0], {})

    def test_impossible_numbers_are_left_out_alone(self):
        for change, name in (({"base_in": -2}, "base_in"), ({"base_in": 900}, "base_in"), ({"base_in": "29"}, "base_in"), ({"last_24h_in": 77}, "last_24h_in"),
                             ({"trails_open": 278}, "trails"), ({"lifts": 0, "lifts_open": 0}, "lifts")):
            with self.subTest(change=change):
                wrong, report = self.left(change)
                self.assertEqual(list(wrong), [name])
                self.assertEqual(report["left_out"], [name])
                self.assertNotIn(name, report)
                self.assertNotIn(f"{name}_open", report)
                self.assertEqual(len(set(GOOD) & set(report)), len(GOOD) - (2 if name in ("trails", "lifts") else 1))

    def test_snow_totals_cannot_shrink_with_time(self):
        self.assertEqual(list(self.left({"last_7d_in": 5, "season_in": 77})[0]), ["last_7d_in"])
        self.assertEqual(list(self.left({"last_7d_in": 11, "season_in": 9})[0]), ["season_in"])

    def test_open_runs_add_up_and_go_with_the_trails(self):
        self.assertEqual(list(self.left({"open_runs": {"green": 1, "blue": 1, "black": 1, "other": 1}})[0]), ["open_runs"])
        self.assertNotIn("open_runs", self.left({"trails": 100, "open_runs": {"green": 144}})[1])

    def test_a_sudden_change_waits_until_it_is_believable(self):
        last = {"base_in": [29, "2026-12-22"], "trails": [277, "2026-12-22"]}
        wrong, _ = self.left({"base_in": 90, "trails": 150}, last)
        self.assertEqual(set(wrong), {"base_in", "trails"})
        self.assertEqual(last["base_in"], [29, "2026-12-22"])  # The wrong number isn't remembered.
        self.assertEqual(self.left({"base_in": 90, "trails": 150, "date": "2026-12-25"}, last)[0], {})

    def test_a_lift_or_two_can_be_added(self):
        self.assertEqual(self.left({"lifts": 5, "lifts_open": 3}, {"lifts": [3, "2026-12-22"]})[0], {})

    def test_old_reports_go(self):
        reports = {"areas": {"Vail": dict(GOOD), "Alta": {"date": "2026-12-19", "base_in": 60}}}
        problems = check.check_reports(reports, {}, TODAY)
        self.assertEqual([p[:2] for p in problems], [["Alta", "report"]])
        self.assertEqual(list(reports["areas"]), ["Vail"])


class Stations(unittest.TestCase):
    def test_spikes_go_and_storms_stay(self):
        def days(*depths):
            return [[f"2026-12-{10 + i}", d] for i, d in enumerate(depths)]

        for depths, kept in (((17, 18, 140, 18), (17, 18, 18)), ((17, 18, 18, 140), (17, 18, 18)), ((140, 17, 18), (17, 18)), ((17, -99, 18), (17, 18)),
                             ((20, 45, 75, 100), (20, 45, 75, 100)), ((20,), (20,)), ((20, 90), (20, 90))):
            with self.subTest(depths=depths):
                self.assertEqual(tuple(r[1] for r in check.check_station(days(*depths))[0]), kept)

    def test_a_silent_station_goes(self):
        snow = {"stations": {"1": [["2026-12-15", 20]], "2": [["2026-12-21", 20]]}}
        self.assertEqual([p[0] for p in check.check_stations(snow, TODAY)], ["1"])
        self.assertEqual(list(snow["stations"]), ["2"])


class Drives(unittest.TestCase):
    RESORTS = [{"name": "Vail", "door": [39.64, -106.374]}, {"name": "Purgatory", "door": [37.63, -107.814]}]
    DENVER = [39.75, -105.0]

    def drives(self, code, start, row):
        problems = check.check_drives({code: (start, row)}, self.RESORTS, ["Vail", "Purgatory"])
        return row, [p[0] for p in problems]

    def test_real_drives_are_kept(self):
        self.assertEqual(self.drives("80202", self.DENVER, [[121, 98], [476, 345]])[1], [])
        self.assertEqual(self.drives("80202", self.DENVER, [None, None])[1], [])

    def test_impossible_drives_are_emptied(self):
        self.assertEqual(self.drives("80202", self.DENVER, [[121, 30], [476, 345]]), ([None, [476, 345]], ["Vail"]))  # Shorter than a straight line
        self.assertEqual(self.drives("80203", self.DENVER, [[40, 98], None])[1], ["Vail"])  # 147 mph

    def test_durango_is_not_ten_minutes_from_purgatory(self):
        self.assertEqual(self.drives("81301", [37.529, -107.822], [None, [10, 8]])[1], ["Purgatory"])


if __name__ == "__main__":
    unittest.main()

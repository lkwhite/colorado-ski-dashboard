import sys
import unittest
from datetime import date
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "build"))

import live  # noqa: E402
from common import load_resorts  # noqa: E402


class Live(unittest.TestCase):
    def test_a_source_losing_mountains_is_noticed(self):
        self.assertEqual(live.lost({"reports": 57, "stations": 45}, {"reports": 54, "stations": 45}), [])
        self.assertEqual(live.lost({"reports": 57}, {"reports": 30}), ["reports went from 57 to 30"])
        self.assertEqual(live.lost({}, {"reports": 30}), [])
        # Christmas 2026, when small resorts skipped a day. Then a source that really broke.
        self.assertEqual(live.lost({"last_24h_in numbers": 51}, {"last_24h_in numbers": 42}), [])
        self.assertEqual(live.lost({"last_24h_in numbers": 51}, {"last_24h_in numbers": 35}), ["last_24h_in numbers went from 51 to 35"])

    def test_a_number_left_out_is_reported_once(self):
        before = [["Alta", "base_in", "900 is outside 0 to 300 inches"]]
        now = [["Alta", "base_in", "901 is outside 0 to 300 inches"], ["Vail", "trails", "9 open of 0"]]
        self.assertEqual(live.newly_left_out(before, now), ["Vail, trails: 9 open of 0"])

    def test_forecasts_are_compared_in_general(self):
        self.assertFalse(live.apart([(20, 22), (30, 60), (10, 12)]))
        self.assertTrue(live.apart([(-7, 20), (0, 30), (10, 12)]))  # As if one were in Celsius

    def test_a_newer_page_than_expected_is_fine(self):
        self.assertTrue(live.up_to_date("102", "101"))
        self.assertTrue(live.up_to_date("101", "101"))
        self.assertFalse(live.up_to_date("99", "101"))
        self.assertFalse(live.up_to_date(None, "101"))

    def test_old_passes(self):
        self.assertFalse(live.stale("2026-12-22", date(2027, 3, 1)))
        self.assertFalse(live.stale("2026-12-22", date(2027, 11, 8)))  # Still time for the recheck
        self.assertTrue(live.stale("2026-12-22", date(2027, 11, 15)))
        self.assertFalse(live.stale("2027-10-05", date(2027, 11, 15)))
        self.assertFalse(live.stale("2027-10-05", date(2028, 1, 3)))

    def test_the_compared_mountains_exist_and_there_are_links(self):
        self.assertLessEqual(set(live.COMPARED), {r["name"] for r in load_resorts() if r.get("country", "US") == "US"})
        self.assertGreater(len(live.links()), 100)


if __name__ == "__main__":
    unittest.main()

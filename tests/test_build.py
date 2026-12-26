import json
import sys
import unittest
import urllib.error
from datetime import date, datetime, timezone
from pathlib import Path
from unittest import mock
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "build"))

import bundle  # noqa: E402
import common  # noqa: E402
import drives  # noqa: E402
import reports  # noqa: E402
import slopes  # noqa: E402
import snow  # noqa: E402
import towns  # noqa: E402
from common import load_regions, load_resorts  # noqa: E402

RESORTS = load_regions()[0]["resorts"]
PLACES = json.loads((ROOT / "site/data/resorts.json").read_text())


class Places(unittest.TestCase):
    def test_passes_name_known_mountains_and_real_dates(self):
        names = {r["name"] for r in RESORTS}
        for a_pass in PLACES["passes"]:
            self.assertLessEqual(set(a_pass["areas"]), names)
            for area in a_pass["areas"].values():
                for first, last in area["blackouts"]:
                    self.assertLessEqual(date.fromisoformat(first), date.fromisoformat(last))

    def test_everything_is_in_colorado_and_uphill(self):
        for resort in RESORTS:
            for lat, lon in ((resort["lat"], resort["lon"]), resort["door"]):
                self.assertTrue(36.9 < lat < 41.1 and -109.1 < lon < -102.0, resort["name"])
            self.assertLess(resort["base_ft"], resort["top_ft"])

    def test_every_mountain_has_slope_directions(self):
        areas = json.loads((ROOT / "site/data/slopes.json").read_text())["areas"]
        self.assertEqual(set(areas), {r["name"] for r in RESORTS})
        for shares in areas.values():
            self.assertAlmostEqual(sum(shares.values()), 100, delta=2)


class Regions(unittest.TestCase):
    """Checks the files described in REGIONS.md."""

    FIELDS = set(RESORTS[0]) | {"country", "state", "timezone"}
    FILES = [f for f in sorted((ROOT / "site/data/regions").glob("*.json")) if not f.stem.endswith("-slopes")]

    def test_mountains_are_complete(self):
        for file in self.FILES:
            for resort in json.loads(file.read_text(encoding="utf-8"))["resorts"]:
                with self.subTest(file=file.name, resort=resort.get("name")):
                    self.assertEqual(set(resort), self.FIELDS)
                    self.assertIn(resort["country"], ("US", "CA"))
                    self.assertRegex(resort["state"], "^[A-Z]{2}$")
                    ZoneInfo(resort["timezone"])
                    self.assertLess(resort["base_ft"], resort["top_ft"])
                    for lat, lon in ((resort["lat"], resort["lon"]), resort["door"]):
                        self.assertTrue(31 < lat < 65 and -153 < lon < -52)
                    self.assertLess(abs(resort["lat"] - resort["door"][0]) + abs(resort["lon"] - resort["door"][1]), 0.5)
                    self.assertTrue(resort["status_url"].startswith("https://"))
                    if resort["station"]:
                        self.assertEqual(set(resort["station"]), {"id", "name", "elevation_ft", "miles_away"})

    def test_every_mountain_is_in_one_region(self):
        names = [r["name"] for r in RESORTS]
        for file in self.FILES:
            names += [r["name"] for r in json.loads(file.read_text(encoding="utf-8"))["resorts"]]
        self.assertEqual(sorted(names), sorted(r["name"] for r in load_resorts()))
        self.assertEqual(sorted(names), sorted(set(names)))

    def test_passes(self):
        known = {p["id"] for p in PLACES["passes"]}
        for file in self.FILES:
            region = json.loads(file.read_text(encoding="utf-8"))
            names = {r["name"] for r in region["resorts"]}
            for a_pass in region["passes"]:
                with self.subTest(file=file.name, a_pass=a_pass["id"]):
                    self.assertEqual(set(a_pass), {"id", "areas"} | (set() if a_pass["id"] in known else {"family", "name", "url"}))
                    self.assertLessEqual(set(a_pass["areas"]), names)
                    for area in a_pass["areas"].values():
                        self.assertEqual(set(area), {"access", "blackouts"})
                        for first, last in area["blackouts"]:
                            self.assertLessEqual(date.fromisoformat(first), date.fromisoformat(last))

    def test_slope_directions(self):
        for file in self.FILES:
            with self.subTest(file=file.name):
                areas = json.loads(file.with_name(f"{file.stem}-slopes.json").read_text(encoding="utf-8"))["areas"]
                self.assertLessEqual(set(areas), {r["name"] for r in json.loads(file.read_text(encoding="utf-8"))["resorts"]})
                for shares in areas.values():
                    self.assertAlmostEqual(sum(shares.values()), 100, delta=2)


class Tickets(unittest.TestCase):
    def test_every_mountain_has_a_ticket_page_and_rules_name_real_ones(self):
        tickets = json.loads((ROOT / "site/data/tickets.json").read_text(encoding="utf-8"))
        names = {r["name"] for r in load_resorts()}
        self.assertEqual(set(tickets["mountains"]), names)
        for name, mountain in tickets["mountains"].items():
            with self.subTest(name):
                self.assertEqual(set(mountain), {"url", "part_day"})
                self.assertTrue(mountain["url"].startswith("https://"))
                self.assertNotIn("$", mountain["part_day"] or "")
        known = {p["id"] for p in PLACES["passes"]}
        date.fromisoformat(tickets["checked"])
        for buddy in tickets["buddy"]:
            self.assertLessEqual(set(buddy["passes"]), known)
            self.assertLessEqual(set(buddy["exceptions"]), names)
            for limits in buddy["exceptions"].values():
                self.assertLessEqual(set(limits), {"none", "full", "window", "unlisted"})


class SeasonDays(unittest.TestCase):
    def test_dates_fit_the_season_and_have_a_source(self):
        found = json.loads((ROOT / "site/data/season-days.json").read_text(encoding="utf-8"))
        year = int(found["season"][:4]) + 1
        date.fromisoformat(found["checked"])
        self.assertEqual(date.fromisoformat(found["last_shown_from"]), date(year, 3, 1))
        start, end = map(date.fromisoformat, found["off_season"])
        self.assertTrue(date(year, 5, 1) < start < end < date(year, 11, 1))
        self.assertLessEqual(set(found["areas"]), {r["name"] for r in load_resorts()})
        for name, area in found["areas"].items():
            with self.subTest(name):
                self.assertEqual(set(area), {"first", "last", "url", "note", "may_open_later"})
                self.assertTrue(area["first"] or area["last"])
                if area["last"]:
                    self.assertTrue(date(year, 3, 1) <= date.fromisoformat(area["last"]) <= date(year, 7, 31))
                if area["first"]:
                    self.assertTrue(date(year, 9, 1) <= date.fromisoformat(area["first"]) <= date(year + 1, 1, 31))
                self.assertTrue(area["url"].startswith("https://"))


class PassPrices(unittest.TestCase):
    def test_prices_rise_in_order_until_the_last_day(self):
        data = json.loads((ROOT / "site/data/pass-prices.json").read_text(encoding="utf-8"))
        ids = {p["id"] for p in data["passes"]}
        self.assertLessEqual(ids, {p["id"] for p in PLACES["passes"]})
        date.fromisoformat(data["checked"])
        for season in data["seasons"]:
            self.assertEqual(set(season["prices"]), ids)
            self.assertEqual(set(season["last_day"]), ids)
            for name, steps in season["prices"].items():
                with self.subTest(season=season["season"], name=name):
                    dates = [date.fromisoformat(day) for day, _ in steps] + [date.fromisoformat(season["last_day"][name])]
                    self.assertEqual(dates, sorted(set(dates)))
                    self.assertEqual({str(d.year) for d in dates}, {season["season"][:4]})
                    prices = [price for _, price in steps if price is not None]
                    self.assertEqual(prices, sorted(set(prices)))
                    # The page needs both ends to say how much it rose.
                    self.assertIsNotNone(steps[0][1])
                    self.assertIsNotNone(steps[-1][1])
        for season in data["earlier_launches"]["seasons"]:
            self.assertEqual(set(season["prices"]), ids)
        for option in data["session"]["days"]:
            self.assertLess(option["launch"], option["last"])
        for change in data["changes"]:
            self.assertLessEqual(set(change["passes"]), ids)
            self.assertTrue(change["url"].startswith("https://"))


    @staticmethod
    def areas():
        """Each pass's mountains in every region, by pass."""
        found = {}
        for file in (ROOT / "site/data/resorts.json", *Regions.FILES):
            for a_pass in json.loads(file.read_text(encoding="utf-8"))["passes"]:
                found.setdefault(a_pass["id"], {}).update(a_pass["areas"])
        return found

    def test_day_limits_match_what_the_dashboard_says(self):
        data = json.loads((ROOT / "site/data/pass-prices.json").read_text(encoding="utf-8"))
        passes = self.areas()
        self.assertEqual(set(data["limits"]), {p["id"] for p in data["passes"]})
        self.assertEqual(set(data["buddy"]), set(data["limits"]))
        for a_pass, limits in data["limits"].items():
            areas = passes[a_pass]
            limited = sorted(name for name, area in areas.items() if area["access"] != "Unlimited")
            self.assertEqual(limited, sorted(name for group in limits["shared"] + limits["each"] for name in group["mountains"]))
            for kind, groups in limits.items():
                for group in groups:
                    for name in group["mountains"]:
                        with self.subTest(a_pass=a_pass, name=name):
                            access = areas[name]["access"]
                            self.assertTrue(access.startswith(f"{group['days']} "))
                            self.assertEqual("shared" in access, kind == "shared")
                            if "shared with" in access:
                                for other in set(group["mountains"]) - {name}:
                                    self.assertIn(other, access)
                                self.assertEqual(access.count(",") + access.count(" and "), len(group["mountains"]) - 1)
                            elif kind == "shared":
                                self.assertEqual({n for n, a in areas.items() if a["access"] == access}, set(group["mountains"]))

    def test_younger_ages_pay_less(self):
        data = json.loads((ROOT / "site/data/pass-prices.json").read_text(encoding="utf-8"))
        ages = [age for age, _ in data["ages"]]
        season = data["seasons"][0]["prices"]
        adult = {name: {"launch": steps[0][1], "last": steps[-1][1]} for name, steps in season.items()}
        rows = [(name, adult[name], data["younger"][name]) for name in adult]
        rows += [(f"{s['days']}-day session", s, s["younger"]) for s in data["session"]["days"]]
        for name, full, younger in rows:
            with self.subTest(name=name):
                self.assertLessEqual(set(younger), set(ages[:-1]))
                for basis in ("launch", "last"):
                    prices = [younger[age][basis] for age in ages if age in younger] + [full[basis]]
                    self.assertEqual(prices, sorted(prices))
                    self.assertLess(prices[0], prices[-1])
                for price in younger.values():
                    self.assertLess(price["launch"], price["last"])

    def test_epic_day_passes(self):
        data = json.loads((ROOT / "site/data/pass-prices.json").read_text(encoding="utf-8"))["day_pass"]
        epic = self.areas()["epic"]
        groups = data["groups"]
        self.assertEqual([len(g["mountains"]) for g in groups], [22, 32, 37])
        for smaller, larger in zip(groups, groups[1:]):
            self.assertLess(set(smaller["mountains"]), set(larger["mountains"]))
        self.assertLessEqual(set(groups[-1]["mountains"]) | set(groups[-1]["partners"]["mountains"]), set(epic))
        self.assertFalse(set(groups[-1]["mountains"]) & set(groups[-1]["partners"]["mountains"]))
        for group in groups:
            for age in ("adult", "child"):
                without, with_peak = group[age]["without_peak"], group[age]["with_peak"]
                with self.subTest(group=group["name"], age=age):
                    self.assertEqual([len(without), len(with_peak)], [7, 7])
                    for prices in (without, with_peak):
                        self.assertEqual(prices, sorted(set(prices)))
                        # Each added day costs no more than an average one so far.
                        self.assertTrue(all(b / (i + 2) <= a / (i + 1) for i, (a, b) in enumerate(zip(prices, prices[1:]))))
                    self.assertTrue(all(a < b for a, b in zip(without, with_peak)))
            self.assertTrue(all(c < a for peak in ("without_peak", "with_peak") for c, a in zip(group["child"][peak], group["adult"][peak])))

    def test_epic_and_ikon_share_no_mountain(self):
        # The planner adds up a mix's days without checking for overlap.
        passes = self.areas()
        epic, ikon = (set().union(*(passes[i] for i in passes if i.startswith(family))) for family in ("epic", "ikon"))
        self.assertFalse(epic & ikon)


class Drives(unittest.TestCase):
    DENVER = (39.75, -105.00)

    def test_closed_passes_are_avoided(self):
        self.assertEqual(drives.ways(self.DENVER, "Snowmass"), ["Glenwood Springs", "Redstone"])
        self.assertEqual(drives.ways(self.DENVER, "Crested Butte")[0], "East of Gunnison")
        self.assertEqual(drives.ways((40.398, -105.615), "Vail"), ["Lyons"])  # Estes Park
        self.assertEqual(drives.ways((40.398, -105.615), "Winter Park"), ["Empire"])
        self.assertEqual(drives.ways((41.14, -104.82), "Granby Ranch"), ["Empire", "Walden"])  # Cheyenne
        self.assertEqual(drives.ways(self.DENVER, "Vail"), [None])

    def test_new_mexico_uses_its_own_roads(self):
        self.assertEqual(drives.ways((35.08, -106.65), "Purgatory"), [None])

    def test_telluride_is_reached_by_co_145(self):
        self.assertEqual(drives.ways((37.7, -107.991), "Telluride"), ["Rico"])
        self.assertEqual(drives.ways((37.7, -107.991), "Purgatory"), ["Rico"])
        self.assertEqual(drives.ways((37.94, -107.821), "Purgatory"), ["Ridgway"])  # Telluride
        self.assertEqual(drives.ways((37.355, -108.584), "Telluride"), [None, "Dolores", "Norwood"])  # Cortez

        def measure(starts, ends):  # Every leg takes four hours, except the first 15 minutes to Dolores.
            return [[(900 if e == drives.GATES["Dolores"] else 14400, 16093.44) for e in ends] for _ in starts]

        found = drives.drives({"81321": (37.355, -108.584)}, [{"name": "Telluride", "door": [37.937, -107.847]}], measure)
        self.assertEqual(found["zips"]["81321"][2], [[110, 75]])

    def test_neighbors_drive_straight_there(self):
        self.assertEqual(drives.ways((39.213, -106.943), "Snowmass"), [None])
        self.assertEqual(drives.ways((38.880, -106.933), "Crested Butte"), [None])

    def test_legs_are_added_and_the_quickest_wins(self):
        resorts = [{"name": "Vail", "door": [39.64, -106.37]}, {"name": "Snowmass", "door": [39.21, -106.95]}]
        gates = ["Glenwood Springs", "Redstone"]

        def measure(starts, ends):
            if len(starts) == 1:  # From the ZIP code: both mountains, then the towns.
                minutes = [100, 1] + [200 if g == "Glenwood Springs" else 300 for g in gates]
                return [[(m * 60, 1609.344) for m in minutes]]
            return [[(3600, 1609.344), (2400, 1609.344 * 40)] for _ in starts]

        found = drives.drives({"80202": self.DENVER}, resorts, measure)
        self.assertEqual(found["zips"]["80202"], [*self.DENVER, [[100, 1], [240, 41]]])

    def test_mountains_elsewhere_avoid_their_closed_passes(self):
        self.assertEqual(drives.ways((37.77, -122.42), "Mammoth Mountain"), ["Carson Valley", "Inyokern"])  # San Francisco
        self.assertEqual(drives.ways((37.36, -118.40), "Mammoth Mountain"), [None])  # Bishop
        self.assertEqual(drives.ways((40.65, -111.50), "Brighton"), ["Cottonwood Heights"])  # Park City

    def test_far_drives_are_rounded_and_long_ones_dropped(self):
        places = {"802": [39.75, -105.0, "colorado"], "100": [40.7, -74.0, "east"], "750": [32.8, -96.8, "colorado"]}
        found = drives.far(places, [{"name": "Vail", "door": [39.64, -106.37]}],
                           lambda starts, ends: [[(7260 if s[1] == -105.0 else 60000, 160000)] for s in starts])
        self.assertEqual(found, {"resorts": ["Vail"], "areas": {"802": [[120, 100]]}})

    def test_no_road_is_left_empty(self):
        found = drives.drives({"80202": self.DENVER}, [{"name": "Vail", "door": [39.64, -106.37]}],
                              lambda starts, ends: [[None] * len(ends) for _ in starts])
        self.assertEqual(found["zips"]["80202"][2], [None])


class Towns(unittest.TestCase):
    POINTS = {"80443": (39.56, -106.13), "80435": (39.57, -105.94), "80202": (39.75, -105.0), "75034": (33.15, -96.82)}
    OFFICES = [("80443", "Frisco", "CO"), ("80435", "Dillon", "CO"), ("80202", "Denver", "CO"), ("75034", "Frisco", "TX"),
               ("80202", "115 Firms", "CO"), ("00601", "Adjuntas", "PR")]

    def test_a_town_without_a_post_office_gets_the_nearest_zip_code(self):
        found = towns.towns(self.OFFICES, [("Keystone", "CO", (39.60, -105.99))], self.POINTS)
        self.assertEqual(found["CO"]["keystone"], ("Keystone", "80435", (39.60, -105.99)))
        self.assertEqual(set(found["CO"]), {"frisco", "dillon", "denver", "keystone"})
        self.assertEqual(set(found), {"CO", "TX"})

    def test_a_far_town_of_the_same_name_is_ignored(self):
        cities = [("Frisco", "CO", (37.0, -103.0)), ("Dillon", "CO", (39.63, -106.04))]
        found = towns.towns(self.OFFICES, cities, self.POINTS)["CO"]
        self.assertEqual(found["frisco"][2], self.POINTS["80443"])
        self.assertEqual(found["dillon"][2], (39.63, -106.04))

    def test_only_a_big_city_away_from_skiing_is_assumed(self):
        offices = [("1", "Jackson", "MS")] * 20 + [("2", "Jackson", "WY"), ("4", "Denver", "NC")] + [("3", "Denver", "CO")] * 20
        found = {"MS": {"jackson": ("", "1", (32.3, -90.2))}, "WY": {"jackson": ("", "2", (43.5, -110.8))},
                 "CO": {"denver": ("", "3", (39.7, -105.0))}, "NC": {"denver": ("", "4", (35.5, -81.0))}}
        self.assertEqual(towns.well_known(offices, found, [(43.6, -110.8)]), {"denver": "CO"})

    def test_every_saved_town_is_somewhere_the_page_knows(self):
        saved = json.loads((ROOT / "site/data/towns.json").read_text(encoding="utf-8"))
        areas = json.loads((ROOT / "site/data/places.json").read_text(encoding="utf-8"))
        self.assertEqual({code[:3] for state in saved["states"].values() for code in state.values()} - set(areas), set())
        colorado = json.loads((ROOT / "build/colorado-towns.json").read_text(encoding="utf-8"))
        self.assertLessEqual({name.removesuffix(", CO") for name in colorado}, set(saved["states"]["CO"]))
        for name, (lat, lon) in colorado.items():
            self.assertTrue(36.9 < lat < 41.1 and -109.1 < lon < -102.0, name)


class Fetching(unittest.TestCase):
    def answers(self, *codes):
        """What fetch_json does when a service answers with these errors and then with a document."""
        errors = [urllib.error.HTTPError("https://example.com", code, "", {}, None) for code in codes]
        document = mock.MagicMock()
        document.__enter__.return_value.read.return_value = b'{"a": 1}'
        with mock.patch("urllib.request.urlopen", side_effect=[*errors, document]) as opened, mock.patch("time.sleep"):
            try:
                return common.fetch_json("https://example.com"), opened.call_count
            except urllib.error.HTTPError as error:
                return error.code, opened.call_count

    def test_a_busy_service_is_tried_again(self):  # It was once, on Christmas 2026, and old numbers stayed up.
        self.assertEqual(self.answers(503), ({"a": 1}, 2))
        self.assertEqual(self.answers(503, 503, 503), (503, 3))

    def test_a_missing_document_is_not(self):
        self.assertEqual(self.answers(404), (404, 1))


class Reports(unittest.TestCase):
    TERRAIN = {"GroomingAreas": [{"Trails": [{"IsOpen": True, "TrailType": "Skiing"}, {"IsOpen": False},
                                            {"IsOpen": True, "TrailType": "uphill_trail"}]}],
               "Lifts": [{"Status": "Scheduled"}, {"Status": "Closed"}]}

    def test_counts(self):
        self.assertEqual(reports.count_open(self.TERRAIN, "vail"), {"trails_open": 1, "trails": 2, "lifts_open": 1, "lifts": 2})
        self.assertNotIn("lifts", reports.count_open(self.TERRAIN, "telluride"))

    def test_old_and_removed_reports_are_left_out(self):
        entry = {"date": "2026-04-01", "data": {"baseDepth": {"inches": 50}}}
        self.assertEqual(reports.snow(entry, ["2026-12-22"], ZoneInfo("America/Denver")), {})

        def fetch(url):
            if url.endswith("latest-snow.json"):
                return {"vail": {"date": "2026-12-22", "data": {"baseDepth": {"inches": 0}}}}
            raise OSError("not found")

        found = reports.reports([{"name": "Vail", "report_key": "vail"}, {"name": "Eldora", "report_key": None}], datetime(2026, 12, 23, 5, tzinfo=timezone.utc), fetch, None)
        self.assertEqual(found, {"Vail": {"date": "2026-12-22", "base_in": 0}})


    ELDORA = """Report title: Snow Report 2026-12-22 05:36:44
Published Date: 2026-12-22 05:36:44

**Snow Report Measurements:**
Reported snow amount: 2
Base Depth: 21

**Eldora's Snow Totals:**
24 Hour Total: 1 inches
48 Hour Total: 3 inches
"""

    def test_eldora_reads_only_labeled_numbers_from_a_recent_report(self):
        dates = ["2026-12-23", "2026-12-22"]
        self.assertEqual(reports.eldora(self.ELDORA, dates), {"date": "2026-12-22", "base_in": 21, "last_24h_in": 1})
        self.assertEqual(reports.eldora(self.ELDORA.replace("Base Depth: 21", "Base Depth: "), dates), {"date": "2026-12-22", "last_24h_in": 1})
        self.assertEqual(reports.eldora(self.ELDORA, ["2026-12-25", "2026-12-24"]), {})
        self.assertEqual(reports.eldora("Down for maintenance", dates), {})
        longer = self.ELDORA + "7 Day Total: 1 inches\nSeason Total: 24 inches\n"  # A week can't have less than its last two days.
        self.assertEqual(reports.eldora(longer, dates), {"date": "2026-12-22", "base_in": 21, "last_24h_in": 1, "season_in": 24})

    def test_eldora_can_fail_or_be_switched_off(self):
        now = datetime(2026, 12, 22, 20, tzinfo=timezone.utc)

        def down(url):
            raise OSError("not found")

        def run(key, page):
            return reports.reports([{"name": "Eldora", "report_key": key}], now, lambda url: {}, page)

        self.assertEqual(run("eldora", lambda url: self.ELDORA)["Eldora"]["base_in"], 21)
        self.assertEqual(run("eldora", down), {})
        self.assertEqual(run(None, down), {})

    def test_snow_is_dated_by_when_the_resort_updated_it(self):
        zone = ZoneInfo("America/Denver")
        for text, day in (("Updated December 22, 2026 at 5:35 AM MST", "2026-12-22"), ("2026-12-23T05:00:50Z", "2026-12-22"),
                          ("12/22/26, 6:00\u202fAM", "2026-12-22"), ("2026-12-23T00:44:20-0700", "2026-12-23"), ("soon", None), (None, None)):
            with self.subTest(text):
                self.assertEqual(reports.updated(text, zone), day)
        entry = {"date": "2026-12-23", "data": {"lastUpdated": "Updated December 22, 2026 at 5:35 AM MST", "snowfall": {"24hour_inches": 6}}}
        self.assertEqual(reports.snow(entry, ["2026-12-23", "2026-12-22"], zone), {"date": "2026-12-22", "last_24h_in": 6})
        self.assertEqual(reports.snow(entry, ["2026-12-24", "2026-12-23"], zone), {})

    def test_evening_file_gets_the_local_date(self):
        now = datetime(2026, 12, 23, 12, 17, tzinfo=timezone.utc)  # 5:17 AM in Denver.
        asked = []

        def fetch(url):
            asked.append(url)
            return {"scrapedAt": "2026-12-23T04:17:00.000Z", **self.TERRAIN}

        self.assertEqual(reports.terrain("vail", now, ZoneInfo("America/Denver"), fetch)["date"], "2026-12-22")
        self.assertIn("2026-12-23.json", asked[0])

    def test_misleading_counts_are_left_out(self):
        self.assertEqual(reports.count_open(self.TERRAIN, "alta"), {})
        shut = {**self.TERRAIN, "Lifts": [{"Status": "Closed"}]}
        self.assertEqual(reports.count_open(shut, "wildcat"), {"trails_open": 1, "trails": 2})
        entry = {"date": "2026-12-22", "data": {"baseDepth": {"inches": 0, "range_inches": "0-0"}}}
        self.assertEqual(reports.snow(entry, ["2026-12-22"], ZoneInfo("America/Denver")), {})

    def test_open_runs_by_color(self):
        def runs(key, *trails, lift="Open"):
            trails = [{"Difficulty": name, "IsOpen": is_open} for name, is_open in trails]
            return reports.count_open({"GroomingAreas": [{"Trails": trails}], "Lifts": [{"Status": lift}]}, key).get("open_runs")

        mixed = [("Green", True), ("advanced_intermediate", True), ("DoubleBlack", True), ("Difficult", True), ("TerrainPark", True), ("Blue", False)]
        self.assertEqual(runs("vail", *mixed), {"green": 1, "blue": 1, "black": 2, "other": 1})
        self.assertEqual(runs("tremblant", ("Difficult", True)), {"green": 0, "blue": 1, "black": 0, "other": 0})
        self.assertIsNone(runs("mammoth", *mixed))
        self.assertIsNone(runs("alta", *mixed))  # Its trail count is wrong, so this would be too.
        self.assertIsNone(runs("banff", (None, True)))
        self.assertIsNone(runs("vail", ("Green", False), lift="Closed"))

    def test_snow_totals_that_cannot_be_right_are_left_out(self):
        def totals(day, two_days, week, season):
            fallen = {"24hour_inches": day, "48hour_inches": two_days, "7day_inches": week, "season_total_inches": season}
            found = reports.snow({"date": "2026-12-22", "data": {"snowfall": fallen}}, ["2026-12-22"], ZoneInfo("America/Denver"))
            return found.get("last_7d_in"), found.get("season_in")

        self.assertEqual(totals(6, 6, 11, 77), (11, 77))
        self.assertEqual(totals(10, 32, 0, 129), (None, 129))
        self.assertEqual(totals(5, 5, 8, 0), (8, None))
        self.assertEqual(totals(0, 0, 0, 0), (0, 0))


class Stations(unittest.TestCase):
    def test_readings_are_sorted_and_gaps_dropped(self):
        report = [{"stationTriplet": "1:CO:SNTL", "data": [{"values": [
            {"date": "2026-12-22", "value": 30}, {"date": "2026-12-21", "value": 28}, {"date": "2026-12-20", "value": None}]}]},
            {"stationTriplet": "2:CO:SNTL", "data": []}]
        self.assertEqual(snow.readings(report), {"1:CO:SNTL": [["2026-12-21", 28], ["2026-12-22", 30]]})


class Slopes(unittest.TestCase):
    def test_shares_become_percentages(self):
        area = {"ski_area_name": "Vail", "country_subdiv_code": "US-CO", **{f"run_proportion_4_{w}": s for w, s in
                (("north", .411), ("east", .129), ("south", .195), ("west", .265))}}
        found = slopes.slopes([{"name": "Vail"}], {"ski_areas": [area], "data_updated_at": "2026-12-19T11:18:44Z"})
        self.assertEqual(found["areas"]["Vail"], {"north": 41, "east": 13, "south": 20, "west": 26})


class Page(unittest.TestCase):
    def test_published_page_is_one_file(self):
        for name in ("index.html", "passes.html"):
            with self.subTest(name):
                page = bundle.bundle(ROOT / "site", "7", name)
                self.assertIn('data-version="7"', page)
                self.assertNotIn("<script src", page)
                self.assertNotIn('rel="stylesheet"', page)


if __name__ == "__main__":
    unittest.main()

"""Leave out fetched numbers that can't be right, and say which ones.

The publish workflow runs this after the numbers are fetched. A number that
breaks a rule is taken out of the file the page reads, for that mountain only,
and the page says so. The limits are generous: they catch impossible numbers,
not wrong ones that look believable.

site/data/checks.json lists what was left out, for build/live.py to report.
build/last-good.json holds the last number that passed, to compare the next with.
"""

import json
from datetime import date, datetime, timezone
from pathlib import Path

from common import DATA, load_regions, save
from places import miles

LAST_GOOD = Path(__file__).parent / "last-good.json"
OLDEST_REPORT = 3  # Days. Older ones are left over from a source that stopped answering.
OLDEST_READING = 4
# Lowest and highest, and the most it can change in a day, in inches.
SNOW = {"base_in": (0, 300, 36), "last_24h_in": (0, 60, None), "last_7d_in": (0, 150, None), "season_in": (0, 1200, None)}
DEPTH = (0, 350, 36)  # The same for snow stations.
SPEED = (15, 80)  # Miles an hour, on average, for a drive of 20 miles or more.
# Drives that are known well enough to notice a mistake in the routes: fewest and most minutes.
KNOWN_DRIVES = {("80202", "Vail"): (85, 140), ("80202", "Winter Park"): (70, 120), ("81301", "Purgatory"): (30, 60),
                ("81321", "Telluride"): (75, 130)}


def is_number(value):
    return isinstance(value, (int, float)) and not isinstance(value, bool)


def days_between(first, last):
    return abs((date.fromisoformat(last) - date.fromisoformat(first)).days)


def check_report(report, last):
    """Takes wrong numbers out of one mountain's report. Returns why, by number.

    last holds [number, date] for each number that passed before. The longer ago
    that was, the more it may have changed, so a real change is accepted within days.
    """
    wrong = {}
    when = report["date"]

    def jump(name, value, most):
        """How far a number moved since it last passed, if that's further than it can have."""
        before = last.get(name)
        if before and abs(value - before[0]) > most(before[0]) * max(1, days_between(before[1], when)):
            return f"{value} after {before[0]} on {before[1]}"
        return None

    for name, (low, high, change) in SNOW.items():
        if name not in report:
            continue
        value = report[name]
        if not is_number(value) or not low <= value <= high:
            wrong[name] = f"{value} is outside {low} to {high} inches"
        elif change and (moved := jump(name, value, lambda _: change)):
            wrong[name] = moved
    # A longer period can't have less snow. Which of the two is wrong isn't known, so the longer one goes.
    for short, long in (("last_24h_in", "last_7d_in"), ("last_7d_in", "season_in"), ("last_24h_in", "season_in")):
        if {short, long} <= set(report) and not {short, long} & set(wrong) and report[short] > report[long]:
            wrong[long] = f"{report[long]} is less than {report[short]} over a shorter time"
    for name in ("trails", "lifts"):
        if name not in report:
            continue
        total, opened = report[name], report.get(f"{name}_open")
        if not (is_number(total) and is_number(opened) and 0 <= opened <= total and total > 0):
            wrong[name] = f"{opened} open of {total}"
        elif moved := jump(name, total, lambda before: max(3, 0.2 * before)):
            wrong[name] = f"a total of {moved}"
    if "open_runs" in report and "trails" not in wrong:
        runs = report["open_runs"]
        if not all(is_number(n) and n >= 0 for n in runs.values()) or sum(runs.values()) != report.get("trails_open"):
            wrong["open_runs"] = f"{runs} doesn't add up to {report.get('trails_open')}"

    for name in wrong:
        report.pop(name, None)
        report.pop(f"{name}_open", None)
    if "trails" in wrong:
        report.pop("open_runs", None)
    for name in [*SNOW, "trails", "lifts"]:
        if name in report:
            last[name] = [report[name], when]
    if wrong:
        report["left_out"] = sorted(wrong)
    return wrong


def check_reports(reports, last, today):
    problems = []
    for name, report in list(reports["areas"].items()):
        if days_between(report["date"], str(today)) > OLDEST_REPORT:
            problems.append([name, "report", f"last reported on {report['date']}"])
            del reports["areas"][name]
            continue
        problems += [[name, number, why] for number, why in check_report(report, last.setdefault(name, {})).items()]
    return problems


def check_station(readings):
    """The readings that can be right, and why any others were left out."""
    low, high, change = DEPTH
    kept = [r for r in readings if is_number(r[1]) and low <= r[1] <= high]

    def is_spike(i):
        """Far from the readings on both sides, or at an end, from the two next to it."""
        near = [n for n in (i - 1, i + 1) if 0 <= n < len(kept)]
        if len(near) == 1:
            near.append(near[0] + (near[0] - i))
        return bool(near) and all(0 <= n < len(kept) and abs(kept[n][1] - kept[i][1]) > change * days_between(kept[n][0], kept[i][0]) for n in near)

    good = [r for i, r in enumerate(kept) if not is_spike(i)]
    dropped = [r for r in readings if r not in good]
    return good, f"readings of {', '.join(f'{r[1]} on {r[0]}' for r in dropped)}" if dropped else None


def check_stations(snow, today):
    problems = []
    for station, readings in list(snow["stations"].items()):
        good, why = check_station(readings)
        if why:
            problems.append([station, "station", why])
        if good and days_between(good[-1][0], str(today)) > OLDEST_READING:
            problems.append([station, "station", f"last reading on {good[-1][0]}"])
            good = []
        if good:
            snow["stations"][station] = good
        else:
            del snow["stations"][station]
    return problems


def check_drive(start, door, drive, rounded=0):
    """Why a drive can't be right, or None."""
    minutes, length = drive
    straight = miles(start, door)
    if length < 0.95 * straight - 1 - rounded:
        return f"{length} miles, but it's {straight:.0f} in a straight line"
    if length >= 20 and not SPEED[0] <= 60 * length / max(minutes, 1) <= SPEED[1]:
        return f"{length} miles in {minutes} minutes"
    return None


def check_drives(rows, resorts, names, rounded=0):
    """rows: ZIP code or town -> (its place, its drives). Empties the wrong ones."""
    doors = {r["name"]: r["door"] for r in resorts}
    problems = []
    for code, (start, row) in rows.items():
        for i, name in enumerate(names):
            if not row[i]:
                continue
            why = check_drive(start, doors[name], row[i], rounded)
            low, high = KNOWN_DRIVES.get((code, name), (0, 1e6))
            if not why and not low <= row[i][0] <= high:
                why = f"{row[i][0]} minutes, not {low} to {high}"
            if why:
                problems.append([name, f"drive from {code}", why])
                row[i] = None
    return problems


def load(name):
    path = DATA / f"{name}.json"
    return json.loads(path.read_text(encoding="utf-8")) if path.exists() else None


def main():
    today = datetime.now(timezone.utc).date()
    regions = load_regions()
    places = load("places")
    problems = []
    counts = {}

    last = json.loads(LAST_GOOD.read_text(encoding="utf-8")) if LAST_GOOD.exists() else {}
    if reports := load("reports"):
        problems += check_reports(reports, last, today)
        counts["reports"] = len(reports["areas"])
        save("reports.json", reports)
        LAST_GOOD.write_text(json.dumps(last) + "\n", encoding="utf-8")
    if snow := load("snow"):
        problems += check_stations(snow, today)
        counts["stations"] = len(snow["stations"])
        save("snow.json", snow)

    for name in ("drives", "neighbors"):
        if data := load(name):
            rows = {**data["zips"], **data.get("towns", {})}
            problems += check_drives({start: (z[:2], z[2]) for start, z in rows.items()}, regions[0]["resorts"], data["resorts"])
            counts[name] = len(data["zips"])
            save(f"{name}.json", data)
    for region in regions:
        name = f"far-{region['id']}"
        if data := load(name):
            problems += check_drives({code: (places[code][:2], row) for code, row in data["areas"].items()}, region["resorts"], data["resorts"], rounded=3)
            counts[name] = len(data["areas"])
            save(f"{name}.json", data)

    save("checks.json", {"checked": datetime.now(timezone.utc).isoformat(timespec="minutes"), "counts": counts, "left_out": problems})
    print(f"Checked {counts}. Left out {len(problems)}.")
    for name, number, why in problems[:40]:
        print(f"::warning title=Left out::{name}, {number}: {why}")


if __name__ == "__main__":
    main()

"""Work out where US towns are: site/data/towns.json and build/colorado-towns.json.

Run it by hand, after build/places.py, when a region is added:

    python3 build/towns.py <folder of the npm package "zipcodes"> <folder of "cities.json">

The first file gives each town a ZIP code, so that the page can look up a town
without sending it anywhere. The second has points for Colorado's towns, whose
drives are measured from the town itself: the middle of a ZIP code can be ten
miles away.
"""

import json
import re
import sys
import unicodedata
from collections import Counter, defaultdict
from pathlib import Path

from common import load_regions, read, save
from places import miles

STATES = set("AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY "
             "NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY".split())
SHORT = {"st": "saint", "mt": "mount", "ft": "fort"}
# Places to stay near the slopes that are too small for the list of cities, or far from the middle of their ZIP code.
SMALL = {"Dillon": (39.630, -106.043), "Blue River": (39.430, -106.045), "Mount Crested Butte": (38.899, -106.966)}
MEASURED = {"CO", "WY", "NE", "KS", "OK", "NM", "AZ", "UT"}  # Drives are measured from each ZIP code here.
FARTHEST = 25  # Miles. A town farther than this from its own ZIP code is another town of the same name.
NEAR = 15  # Miles from a mountain, for a town that skiers may well mean.
BUILD = Path(__file__).resolve().parent


def key(name):
    """A name as site/towns.js compares it: "St. Louis" and "Saint Louis" are the same."""
    plain = "".join(c for c in unicodedata.normalize("NFD", name.lower()) if not unicodedata.combining(c))
    words = re.sub(r"[^a-z0-9]+", " ", re.sub(r"['’.]", "", plain)).split()
    return " ".join(SHORT.get(word, word) for word in words)


def towns(offices, cities, points):
    """Each town's name, ZIP code and place, by state and then key.

    offices: (ZIP code, town, state) for every post office. cities: (name, state, point).
    points: where each ZIP code that the page knows is.
    """
    own = defaultdict(list)
    names = {}
    in_state = defaultdict(list)
    for code, name, state in offices:
        if state not in STATES or code not in points:
            continue
        in_state[state].append(code)
        if not re.search(r"[\d&/]", name):  # Leaves out companies with a ZIP code of their own.
            own[state, key(name)].append(code)
            names.setdefault((state, key(name)), name)
    result = defaultdict(dict)
    placed = set()  # Towns whose point is their own, not their ZIP code's.
    for (state, town), codes in own.items():
        middle = [sorted(points[c][axis] for c in codes)[len(codes) // 2] for axis in (0, 1)]
        code = min(codes, key=lambda c: miles(points[c], middle))
        result[state][town] = (names[state, town], code, points[code])
    for name, state, point in cities:
        if state not in in_state:
            continue
        town = key(name)
        code = min(own.get((state, town)) or in_state[state], key=lambda c: miles(points[c], point))
        if (state, town) in placed or (state, town) in own and miles(points[code], point) > FARTHEST:
            continue
        placed.add((state, town))
        result[state][town] = (name, code, point)
    return result


def well_known(offices, found, doors):
    """Names that nearly always mean one big city, such as Denver, and its state.

    Jackson isn't one: Mississippi's has more ZIP codes, but Wyoming's has the skiing.
    """
    counts = defaultdict(Counter)
    for _, name, state in offices:
        if state in STATES:
            counts[key(name)][state] += 1
    result = {}
    for name, states in counts.items():
        (state, most), *rest = states.most_common(2)
        others = [(other, place[name]) for other, place in found.items() if other != state and name in place]
        if not others or most < 8 or most < 4 * (rest[0][1] if rest else 0):
            continue
        # A namesake without a post office is usually a famous part of a city, such as Hollywood.
        if all(states[other] and min(miles(point, door) for door in doors) > NEAR for other, (_, _, point) in others):
            result[name] = state
    return dict(sorted(result.items()))


if __name__ == "__main__":
    text = (Path(sys.argv[1]) / "lib" / "codes.js").read_text(encoding="utf-8")
    entries = re.findall(r'"zip":"(\d{5})","latitude":(-?[\d.]+),"longitude":(-?[\d.]+),"city":"([^"]*)","state":"([^"]*)"', text)
    known = {name: json.loads((BUILD / name).read_text(encoding="utf-8")) for name in ("zips.json", "neighbor-zips.json")}
    measured = known["zips.json"] | known["neighbor-zips.json"]
    areas = read("places")
    # Where drives are measured from each ZIP code, only those ZIP codes will do.
    points = {code: tuple(measured[code]) if state in MEASURED else (float(lat), float(lon)) for code, lat, lon, _, state in entries
              if (state in MEASURED and code in measured) or (state not in MEASURED and float(lat) and code[:3] in areas)}
    offices = [(code, name, state) for code, _, _, name, state in entries]

    cities = [(name, "CO", point) for name, point in SMALL.items()]
    cities += [(c["name"], c["admin1"], (round(float(c["lat"]), 3), round(float(c["lng"]), 3)))
               for c in json.loads((Path(sys.argv[2]) / "cities.json").read_text(encoding="utf-8")) if c["country"] == "US"]
    # People may also name the mountain they are staying at.
    cities += [(r["name"], r["state"], tuple(r["door"])) for region in load_regions() for r in region["resorts"]
               if "state" in r and not re.search(r"[(:]", r["name"])]
    cities += [(r["name"], "CO", tuple(r["door"])) for r in load_regions()[0]["resorts"] if "state" not in r]

    found = towns(offices, cities, points)
    doors = [r["door"] for region in load_regions() for r in region["resorts"]]
    save("towns.json", {"known": well_known(offices, found, doors), "states": {
        state: {name: code for name, code, _ in sorted(found[state].values())} for state in sorted(found)}})
    lines = [f"{json.dumps(name + ', CO', ensure_ascii=False)}: {json.dumps(point)}"
             for name, code, point in sorted(found["CO"].values()) if point != points[code]]
    (BUILD / "colorado-towns.json").write_text("{\n" + ",\n".join(lines) + "\n}\n", encoding="utf-8")

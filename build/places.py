"""Work out site/data/places.json: where each three-digit ZIP area is, and its nearest region.

Run it by hand when a region is added: python3 build/places.py <folder of the npm package "zipcodes">
A ZIP area is placed at the ZIP code nearest its middle, so that the point is somewhere people live.
"""

import json
import math
import re
import sys
from pathlib import Path

from common import load_regions, save


MOST_MILES = 300  # From farther away than this, the page opens on the first region.


def miles(a, b):
    return math.hypot((a[0] - b[0]) * 69, (a[1] - b[1]) * 69 * math.cos(math.radians((a[0] + b[0]) / 2)))


def places(points, regions):
    areas = {}
    for code, point in points.items():
        areas.setdefault(code[:3], []).append(point)
    result = {}
    for prefix, group in sorted(areas.items()):
        middle = [sorted(p[axis] for p in group)[len(group) // 2] for axis in (0, 1)]
        spot = min(group, key=lambda p: miles(p, middle))
        near = {r["id"]: min(miles(spot, mountain["door"]) for mountain in r["resorts"]) for r in regions if r["id"] != "canada" and not r.get("abroad")}
        region = min(near, key=near.get)
        if near[region] > MOST_MILES:
            region = regions[0]["id"]
        result[prefix] = [round(spot[0], 3), round(spot[1], 3), region]
    return result


if __name__ == "__main__":
    text = (Path(sys.argv[1]) / "lib" / "codes.js").read_text(encoding="utf-8")
    entries = re.findall(r'"zip":"(\d{5})","latitude":(-?[\d.]+),"longitude":(-?[\d.]+)', text)
    save("places.json", places({z: (float(lat), float(lon)) for z, lat, lon in entries if float(lat)}, load_regions()))

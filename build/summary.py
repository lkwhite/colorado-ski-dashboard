"""Print a few of the fetched numbers, so the publish log shows whether they look right."""

import json

from common import DATA, load_resorts


def read(name):
    path = DATA / name
    return json.loads(path.read_text(encoding="utf-8")) if path.exists() else None


if __name__ == "__main__":
    drives, reports, snow = (read(f"{name}.json") for name in ("drives", "reports", "snow"))
    neighbors = read("neighbors.json")
    print(f"ZIP codes: {len(drives['zips']) if drives else 'none'}, and {len(neighbors['zips']) if neighbors else 'none'} in other states. Reports: {len(reports['areas']) if reports else 'none'}. "
          f"Stations: {len(snow['stations']) if snow else 'none'}.")
    for i, resort in enumerate(load_resorts()):
        minutes = {code: (drives["zips"][code][2][i] or ["none"])[0] for code in ("80202", "80517", "81301")} if drives else "none"
        if neighbors:  # Cheyenne, Salt Lake City, Albuquerque and Goodland
            minutes |= {code: (neighbors["zips"][code][2][i] or ["none"])[0] for code in ("82001", "84101", "87102", "67735")}
        latest = snow["stations"].get(resort["station"]["id"], [["none"]])[-1] if snow and resort["station"] else "none"
        print(f"{resort['name']}: minutes by ZIP {minutes}; station {latest}; report {(reports or {'areas': {}})['areas'].get(resort['name'])}")

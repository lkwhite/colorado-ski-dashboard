"""Print a few of the fetched numbers, so the publish log shows whether they look right."""

import json

from common import DATA, load_regions


def read(name):
    path = DATA / name
    return json.loads(path.read_text(encoding="utf-8")) if path.exists() else None


if __name__ == "__main__":
    drives, reports, snow = (read(f"{name}.json") for name in ("drives", "reports", "snow"))
    neighbors = read("neighbors.json")
    print(f"ZIP codes: {len(drives['zips']) if drives else 'none'}, and {len(neighbors['zips']) if neighbors else 'none'} in other states. Reports: {len(reports['areas']) if reports else 'none'}. "
          f"Stations: {len(snow['stations']) if snow else 'none'}.")
    for i, resort in enumerate(load_regions()[0]["resorts"]):
        minutes = {code: (drives["zips"][code][2][i] or ["none"])[0] for code in ("80202", "80517", "81301", "81321", "81332", "81423", "81435")} if drives else "none"
        if neighbors:  # Cheyenne, Salt Lake City, Albuquerque and Goodland
            minutes |= {code: (neighbors["zips"][code][2][i] or ["none"])[0] for code in ("82001", "84101", "87102", "67735")}
        if drives and "towns" in drives:
            minutes |= {town: (drives["towns"][f"{town}, CO"][2][i] or ["none"])[0] for town in ("Frisco", "Silverthorne", "Steamboat Springs")}
        latest = snow["stations"].get(resort["station"]["id"], [["none"]])[-1] if snow and resort["station"] else "none"
        print(f"{resort['name']}: minutes by ZIP and town {minutes}; station {latest}; report {(reports or {'areas': {}})['areas'].get(resort['name'])}")
    for region in load_regions()[1:]:
        far = read(f"far-{region['id']}.json")
        for i, resort in enumerate(region["resorts"]):
            # Los Angeles, San Francisco, Seattle, Salt Lake City, Minneapolis, Boston, New York and Denver
            hours = {z: far["areas"][z][i] for z in ("900", "941", "981", "841", "554", "021", "100", "802") if far["areas"].get(z, [None] * 99)[i]} if far else "none"
            station = snow["stations"].get(resort["station"]["id"], [["none"]])[-1] if snow and resort["station"] else "none"
            print(f"{resort['name']}: from ZIP areas {hours}; station {station}; report {(reports or {'areas': {}})['areas'].get(resort['name'])}")

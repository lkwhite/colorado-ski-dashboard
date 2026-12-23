import json,urllib.request
def get(u):
    return json.load(urllib.request.urlopen(urllib.request.Request(u,headers={"User-Agent":"ski-dashboard-check"}),timeout=60))
d=get("https://lkwhite.github.io/colorado-ski-dashboard/data/drives.json")
for n in ("Telluride","Purgatory","Silverton Mountain"):
    i=d["resorts"].index(n)
    print("DIAG",n,{z:d["zips"][z][2][i] for z in "80202 81401 81432 81435 81320 81321 81301 81323 81332 81423 81501 81433".split() if z in d["zips"]})
for a,b in (("-108.472,37.467","-107.847,37.937"),("-108.284,38.11","-107.847,37.937"),("-107.876,38.478","-107.847,37.937"),("-107.991,37.7","-107.814,37.63")):
    r=get(f"https://router.project-osrm.org/route/v1/driving/{a};{b}?steps=true&overview=false")["routes"][0]
    print("DIAG route",a,b,round(r["duration"]/60),round(r["distance"]/1609))
    for s in r["legs"][0]["steps"]:
        if s["duration"]>240: print("DIAG   ",s.get("name"),s.get("ref"),round(s["duration"]/60),"min",round(s["distance"]/1609,1),"mi",s["maneuver"]["location"],s["mode"])

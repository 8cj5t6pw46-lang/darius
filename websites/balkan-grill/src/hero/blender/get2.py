import json,subprocess
def j(n):return json.loads(subprocess.run(["curl","-s",f"https://api.polyhaven.com/files/{n}"],capture_output=True,text=True).stdout)
import concurrent.futures as c
jobs=[]
for n in["dark_wooden_planks","wood_table_worn"]:
    f=j(n);print(n,list(f))
    for k in f:
        if k in("Diffuse","nor_gl","Rough"):jobs.append((f[k]["2k"]["jpg"]["url"],f"{n}_{k}_2k.jpg"))
f=j("lebombo");jobs.append((f["hdri"]["2k"]["hdr"]["url"],"lebombo_2k.hdr"))
f=j("brown_photostudio_02");jobs.append((f["hdri"]["2k"]["hdr"]["url"],"brown_2k.hdr"))
with c.ThreadPoolExecutor(6) as p:list(p.map(lambda a:subprocess.run(["curl","-s","-o",a[1],a[0]]),jobs))

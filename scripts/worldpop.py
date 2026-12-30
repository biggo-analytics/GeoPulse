"""Download and fully read the 2015–2030 R2025A Thailand constrained population grids."""
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from hashlib import sha256
import subprocess,json
import rasterio
import numpy as np

base = "https://data.worldpop.org/GIS/Population/Global_2015_2030/R2025A"
out = Path(__file__).resolve().parents[1]/'public/data/grids'
def fetch(year):
    path = Path(f"tha_pop_{year}_CN_100m_R2025A_v1.tif")
    url = f"{base}/{year}/THA/v1/100m/constrained/{path.name}"
    if not path.exists():
        tmp=path.with_suffix(".part")
        subprocess.run(["curl","-fsSL","--max-time","600","--retry","2",url,"-o",str(tmp)],check=True)
    else: tmp=path
    total=0
    pixels=0
    with rasterio.open(tmp) as f:
        assert f.crs.to_epsg()==4326 and f.count==1
        for _,win in f.block_windows(1):
            data=f.read(1,window=win,masked=True).compressed()
            assert np.all(np.isfinite(data)) and np.all(data>=0)
            total+=float(data.sum(dtype=float))
            pixels+=len(data)
        rec=dict(year=year,url=url,sha256=sha256(tmp.read_bytes()).hexdigest(),bytes=tmp.stat().st_size,
                 total=round(total,2),pixels=pixels,width=f.width,height=f.height,bounds=list(f.bounds))
        print(rec,flush=True)
    tmp.replace(path)
    return rec

if __name__=="__main__":
    out.mkdir(exist_ok=True)
    with ThreadPoolExecutor(3) as pool:
        records=list(pool.map(fetch,[2025,2020,2015,*[y for y in range(2015,2031) if y not in (2015,2020,2025)]]))
    (out/'worldpop.json').write_text(json.dumps(sorted(records,key=lambda v:v["year"]),indent=2)+'\n')

"""Create browser-readable, native cell tiles for one WorldPop year."""
from pathlib import Path
import hashlib,gzip,json
import rasterio
import numpy as np
from rasterio.windows import Window

path=Path("tha_pop_2025_CN_100m_R2025A_v1.tif")
if hashlib.sha256(path.read_bytes()).hexdigest()!="c3c03df280fe19fad9892410b05c33c43c4e787535741748781e9455c78b9dec":
    raise ValueError("Review updated WorldPop source before regenerating")
root=Path(__file__).resolve().parents[1]/"public/data/grids/pop"
root.mkdir(exist_ok=True,parents=True)
tiles=[]
cells=0
total=0
with rasterio.open(path) as f:
    for y in range(0,f.height,512):
        for x in range(0,f.width,512):
            a=f.read(1,window=Window(x,y,512,512),boundless=True,masked=True)
            if not a.count(): continue
            # 65535 is nodata. Round estimates to 0.01 people per cell.
            data=np.rint(a.astype(np.float64)*100)
            if data.min()<0 or data.max()>=65535: raise ValueError('Cell out of range')
            cells+=int(a.count())
            total+=int(data.sum())
            key=f"{x//512}-{y//512}"
            tiles.append(key)
            (root/(key+".bin")).write_bytes(gzip.compress(data.filled(65535).astype('<u2').tobytes(),compresslevel=6,mtime=0))
    (root/'index.json').write_text(json.dumps(dict(west=f.bounds.left,north=f.bounds.top,dx=f.res[0],dy=f.res[1],
        width=f.width,height=f.height,tiles=tiles,cells=cells,roundedSum=total/100)))
    print(len(tiles),cells,total/100)

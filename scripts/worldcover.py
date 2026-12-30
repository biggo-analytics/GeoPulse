"""Fetch all ESA WorldCover 2021 v200 tiles touching Thai province geometry."""
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import json,subprocess,hashlib
import shapely.geometry as sg
import rasterio
out=Path(__file__).resolve().parents[1]/'public/data'
base='https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/'
def points():
    features=json.loads((out/'thailand.json').read_text())['features']
    shapes=[sg.shape(f['geometry']) for f in features]
    return [(x,y) for y in range(3,21,3) for x in range(96,108,3) if any(s.intersects(sg.box(x,y,x+3,y+3)) for s in shapes)]
def get(xy):
    x,y=xy
    key=f"N{y:02d}E{x:03d}"
    file=Path(f'ESA_WorldCover_10m_2021_v200_{key}_Map.tif')
    url=base+file.name
    if not file.exists():
        tmp=file.with_suffix('.part')
        subprocess.run(['curl','-fsSL','--retry','3','--max-time','450',url,'-o',str(tmp)],check=True)
        with rasterio.open(tmp) as f:
            assert f.shape==(36000,36000) and f.crs.to_epsg()==4326 and f.bounds.left==x and f.bounds.bottom==y
        tmp.replace(file)
    print(key,file.stat().st_size,flush=True)
    return dict(key=key,x=x,y=y,url=url,bytes=file.stat().st_size,sha256=hashlib.sha256(file.read_bytes()).hexdigest())
if __name__=='__main__':
    tiles=points()
    print(tiles,flush=True)
    with ThreadPoolExecutor(4) as pool:
        result=list(pool.map(get,tiles))
    (out/'grids/esa.json').write_text(json.dumps(result,indent=2)+'\n')

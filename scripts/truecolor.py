"""Fetch a fixed NASA GIBS true-colour snapshot, preserving clouds and swath gaps."""
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from PIL import Image
import subprocess,hashlib,json
out=Path(__file__).resolve().parents[1]/'public/data/grids/truecolor'
out.mkdir(exist_ok=True)
def get(pair):
    x,y=pair
    url=f"https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/MODIS_Terra_CorrectedReflectance_TrueColor/default/2025-01-10/GoogleMapsCompatible_Level9/9/{y}/{x}.jpeg"
    path=out/f'{x}-{y}.jpg'
    if not path.exists():
        subprocess.run(['curl','-fsSL','--max-time','45','--retry','3',url,'-o',str(path)],check=True)
    im=Image.open(path)
    im.load()
    assert im.size==(256,256)
    return dict(url=url,sha256=hashlib.sha256(path.read_bytes()).hexdigest())
with ThreadPoolExecutor(5) as pool:
    items=list(pool.map(get,[(x,y) for x in range(394,407) for y in range(226,249)]))
(out.parent/'truecolor.json').write_text(json.dumps(items,indent=2)+'\n')

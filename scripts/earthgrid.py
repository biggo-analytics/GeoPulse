"""Download native zoom-8 NASA Black Marble and Terrain Tiles for Thailand."""
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
from PIL import Image
import numpy as np
import subprocess, json
from hashlib import sha256

root=Path(__file__).resolve().parents[1]/'public/data/grids'
def fetch(key):
    layer,x,y=key
    path=Path(f"{layer}/{x}-{y}.png")
    path.parent.mkdir(exist_ok=True)
    if layer=='terrain':
        url=f'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/8/{x}/{y}.png'
    else:
        url=f'https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/VIIRS_Black_Marble/default/{layer}-01-01/GoogleMapsCompatible_Level8/8/{y}/{x}.png'
    if not path.exists():
        subprocess.run(['curl','--retry','3','--max-time','50','-fsSL',url,'-o',str(path)],check=True)
    img=Image.open(path).convert('RGB')
    assert img.size==(256,256)
    out=root/layer
    out.mkdir(exist_ok=True,parents=True)
    channels=np.array(img,dtype='int32')
    if layer!='terrain':
        codes=channels[:,:,0]
    else:
        # Whole-metre elevation offset by 32768. Use the high and low bytes to permit browser readback.
        codes=channels.copy()
        codes[:,:,2]=0
    Image.fromarray(codes.astype('uint8')).save(out/path.name,optimize=True)
    return dict(url=url,sha256=sha256(path.read_bytes()).hexdigest())
if __name__=='__main__':
    with ThreadPoolExecutor(5) as pool:
        rec=list(pool.map(fetch,[(layer,x,y) for layer in ('2016','2012','terrain') for x in range(197,204) for y in range(113,125)]))
    (root/'earth.json').write_text(json.dumps(rec,indent=2)+'\n')

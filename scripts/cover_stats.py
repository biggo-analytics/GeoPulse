"""Zonal summaries over native pixels, plus indexed TIFF block ranges for the browser."""
from pathlib import Path
import json, math, zlib
import numpy as np
from rasterio.features import rasterize
from rasterio.transform import from_origin
import shapely.geometry as sg
from shapely import STRtree
import tifffile

root=Path(__file__).resolve().parents[1]/'public/data'
features=json.loads((root/'thailand.json').read_text())['features']
shapes=[sg.shape(f['geometry']) for f in features]
index=STRtree(shapes)
areas=np.zeros((len(features)+1,256),dtype=float)
classes={10:'tree',20:'shrub',30:'grass',40:'crop',50:'built',60:'bare',70:'snow',80:'water',90:'wetland',95:'mangrove',100:'moss'}
for item in json.loads((root/'grids/esa.json').read_text()):
    code=item['key']
    fn=Path(item['url'].split('/')[-1])
    blocks=[]
    with tifffile.TiffFile(fn) as t,fn.open('rb') as src:
        for level in (0,3):
            p=t.pages[level]
            assert p.tilewidth==p.tilelength==1024 and p.compression==8 and p.predictor==1
            step=2**level/12000
            n=math.ceil(p.shape[0]/1024)
            for i,(offset,count) in enumerate(zip(p.dataoffsets,p.databytecounts)):
                x,y=i%n,i//n
                west=item['x']+x*1024*step
                north=item['y']+3-y*1024*step
                w=min(1024,p.shape[1]-x*1024)
                h=min(1024,p.shape[0]-y*1024)
                box=sg.box(west,north-h*step,west+w*step,north)
                ids=sorted(index.query(box,predicate='intersects'))
                if not ids:continue
                name=f'{code}-{level}-{x}-{y}'
                blocks.append([name,west,north,w,h,offset,count])
                src.seek(offset)
                compressed=src.read(count)
                if level==3:
                    dst=root/'grids/cover'
                    dst.mkdir(exist_ok=True)
                    (dst/(name+'.bin')).write_bytes(compressed)
                    continue
                pixels=np.frombuffer(zlib.decompress(compressed),np.uint8).reshape(1024,1024)[:h,:w]
                if len(ids)==1 and shapes[ids[0]].contains(box):
                    bins=np.bincount(pixels.ravel(),minlength=256)
                    areas[ids[0]+1]+=bins*math.cos(math.radians(north-h*step/2))
                else:
                    mask=rasterize([(shapes[j],int(j)+1) for j in ids],out_shape=(h,w),transform=from_origin(west,north,step,step),dtype='uint8')
                    bins=np.bincount((mask.astype(np.uint16)*256+pixels).ravel(),minlength=areas.size)
                    areas+=bins.reshape(areas.shape)*math.cos(math.radians(north-h*step/2))
    print(code,len(blocks),flush=True)
    (root/f'grids/{code}.json').write_text(json.dumps(blocks,separators=(',',':')))
out={}
for i,f in enumerate(features):
    a=areas[i+1]
    assert a[1:].sum()>0 and abs(a[1:].sum()-a[list(classes)].sum())<1e-4
    out[f['properties']['code']]={name:round(100*a[k]/a[1:].sum(),4) for k,name in classes.items()}
(root/'grids/cover.json').write_text(json.dumps(out,indent=2)+'\n')

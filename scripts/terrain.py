"""Build local relief and light layers. Run inside a scratch folder with Python, Pillow, shapely, scipy, numpy."""
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from refresh_utils import DATA, fetch as download
import argparse
import math, json
from PIL import Image, ImageDraw
import numpy as np
from scipy.ndimage import gaussian_filter
from shapely.geometry import shape, box

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--output", type=Path, default=DATA)
out = parser.parse_args().output
def fetch(item):
    url, name = item
    if not Path(name).exists():
        Path(name).write_bytes(download(url))
tiles = [(x,y) for x in range(46,54) for y in range(27,33)]
datasets = {'countries':'admin_0_countries','rivers':'rivers_lake_centerlines','states':'admin_1_states_provinces_lines'}
jobs = [(f'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_10m_{kind}.geojson',f'{key}.json') for key,kind in datasets.items()]
for x,y in tiles:
    jobs += [(f'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/6/{x}/{y}.png',f'{x}_{y}.png'),
    (f'https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/VIIRS_Black_Marble/default/2016-01-01/GoogleMapsCompatible_Level8/6/{y}/{x}.png',f'light{x}_{y}.png')]
with ThreadPoolExecutor(4) as pool: list(pool.map(fetch,jobs))
def project(p):
    x,y=p[:2]
    return ((x+180)/360*64-46)*256,((1-math.asinh(math.tan(math.radians(y)))/math.pi)*32-27)*256
def mosaic(prefix):
    im=Image.new('RGB',(2048,1536))
    for x,y in tiles:
        im.paste(Image.open(f'{prefix}{x}_{y}.png'),((x-46)*256,(y-27)*256))
    return np.asarray(im,dtype=float)
elev=mosaic('')
z=elev[:,:,0]*256+elev[:,:,1]+elev[:,:,2]/256-32768
light=mosaic('light')
bounds=box(78.75,-5.62,123.75,27.06)
def parts(g):
    if g.is_empty: return
    if hasattr(g,'geoms'):
        for part in g.geoms: yield from parts(part)
    elif g.geom_type=='Polygon': yield list(map(project,g.exterior.coords))
    else: yield list(map(project,g.coords))
def lines(ds):
    for f in json.load(open(ds+'.json'))['features']:
        if not f["geometry"]: continue
        g=shape(f['geometry'])
        if g.intersects(bounds):
            yield from parts(g.intersection(bounds))
mask=Image.new('L',(2048,1536))
coasts=list(lines('countries'))
for points in coasts: ImageDraw.Draw(mask).polygon(points,fill=255)
land=np.asarray(mask)/255.
def shade(z):
    dy,dx=np.gradient(z)
    return np.tanh((dy+dx)/175)
relief=shade(z)*.75+shade(gaussian_filter(z,2))*.55
def rgb(d):return d[:,:,None]
noise=np.random.default_rng(10).normal(0,1.4,z.shape)
sea=[7,17,34]+rgb(gaussian_filter(land,10))*[5,12,21]+rgb(np.maximum(z,-3000)/3000)*[3,5,7]+rgb(noise*.3)
earth=[21,34,55]+rgb(relief)*[12,19,23]+rgb(noise)
base=sea*rgb(1-land)+earth*rgb(land)
def render(a,name):
    im=Image.fromarray(a.clip(0,255).astype('uint8'))
    draw=ImageDraw.Draw(im,'RGBA')
    for key,color in [('states',(125,164,206,34)),('rivers',(59,118,172,86))]:
        for line in lines(key): draw.line(line,fill=color)
    for line in coasts: draw.line(line,fill=(132,166,204,80))
    im.save(out/name,quality=90)
render(base+rgb(np.maximum(0,light[:,:,0]-27)/255.)*[80,102,113],'relief.webp')
render(base*.5+light*.91,'lights.webp')
# Relative bright-pixel share, not calibrated radiance or population.
values={}
for f in json.load(open(DATA/'thailand.json'))['features']:
    m=Image.new('L',mask.size)
    for pts in parts(shape(f['geometry'])): ImageDraw.Draw(m).polygon(pts,fill=1)
    pixels=light[:,:,0][np.asarray(m)==1]
    values[f['properties']['code']]=round(float((pixels>=80).mean()*100),2)
(out/'brightness.json').write_text(json.dumps(values,sort_keys=True))

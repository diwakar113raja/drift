"""Build house-number and business search by snapping OSM objects to the local graph."""
import gzip,json,math,re,struct
from collections import defaultdict
from pathlib import Path
import osmium as osm
base=Path('src/main/resources/static')
with gzip.open(base/'columbus.bin.gz','rb') as f:
    size,edges=struct.unpack('>ii',f.read(8))
    nodes=f.read(size*12)
    f.read(edges*9)
    names=json.load(f)['labels']
def norm(s):
    return re.sub(r'[^a-z0-9]','',s.lower())
grid=defaultdict(list)
for i,(y,x,label) in enumerate(struct.iter_unpack('>iii',nodes)):
    if label:
        grid[y//1200,x//1600].append((i,y,x,norm(names[label])))
cache={}
def snap(lat,lon,street):
    y,x=round(lat*1e6),round(lon*1e6)
    a,b=y//1200,x//1600
    if (a,b) not in grid and not (39.84<lat<40.17 and -83.19<lon<-82.78):return
    if (a,b) not in cache:
        cache[a,b]=[point for r in range(a-1,a+2) for c in range(b-1,b+2) for point in grid.get((r,c),())]
    best=1200**2
    result=None
    street=norm(street)
    for i,v,u,name in cache[a,b]:
        cost=(v-y)**2+((u-x)*.766)**2
        if cost>best:continue
        if street and street not in name:cost+=550**2
        if cost<best:best=cost;result=i
    return result
fp=osm.FileProcessor('target/ohio.osm.pbf',osm.osm.NODE|osm.osm.WAY).with_locations('sparse_mem_array')
fp=fp.with_filter(osm.filter.KeyFilter('addr:housenumber','shop','amenity','tourism','leisure','railway'))
addresses=defaultdict(dict)
places={}
for item in fp:
    if item.is_node():
        lat,lon=item.location.lat,item.location.lon
    else:
        if not len(item.nodes):continue
        lat,lon=item.nodes[0].lat,item.nodes[0].lon
    if not (39.84<lat<40.17 and -83.19<lon<-82.78):continue
    if item.is_way():
        lat=sum(n.lat for n in item.nodes)/len(item.nodes)
        lon=sum(n.lon for n in item.nodes)/len(item.nodes)
    tags=item.tags
    num=tags.get('addr:housenumber','')
    street=tags.get('addr:street','')
    name=tags.get('name','')
    if not name and not (num and street):continue
    i=snap(lat,lon,street)
    if i is None:continue
    address=(num+' '+street).strip()
    area=tags.get('addr:city','')+' '+tags.get('addr:postcode','')
    if num and street and num[0].isdigit():
        addresses[num][street,area.strip()]=i
    if name and any(k in tags for k in ['shop','amenity','leisure','tourism','railway']):
        places[name,address or names[struct.unpack_from('>i',nodes,i*12+8)[0]],i]=True
with gzip.open(base/'destinations.json.gz','wt',encoding='utf8') as output:
    json.dump(dict(addresses={n:[[s,a,i] for (s,a),i in group.items()] for n,group in addresses.items()},places=list(places)),output,separators=(',',':'))
print(sum(map(len,addresses.values())),'addresses',len(places),'places')

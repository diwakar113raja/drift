"""Pack directed Columbus roads, intersection labels and landmark stops."""
import json,struct,gzip,math
from collections import defaultdict
from pathlib import Path
output=Path("src/main/resources/static")
coords={}
roads=[]
names=defaultdict(set)
out=defaultdict(list)
back=defaultdict(list)
speeds=dict(motorway=95,trunk=70,primary=45,secondary=42,tertiary=36,residential=26,service=14)
with open('target/roads.ndjson') as f:
    for row in f:
        name,kind,oneway,points=json.loads(row)
        speed=speeds.get(kind,32)
        for i,lat,lon in points:
            coords[i]=(lat,lon)
            if name and kind not in ('motorway','trunk') and not kind.endswith('_link'):
                names[i].add(name)
        for p,q in zip(points,points[1:]):
            a,b=p[0],q[0]
            if a==b:continue
            roads.append((a,b,speed if oneway else -speed))
            out[a].append(b);back[b].append(a)
            if not oneway:out[b].append(a);back[a].append(b)

def near(i,y,x):
    a,b=coords[i]
    return (a-y)**2+((b-x)*.766)**2
root=min(names,key=lambda i:near(i,39.96,-83))
def reach(edges):
    todo=[root];seen={root}
    while todo:
        for n in edges.get(todo.pop(),()):
            if n not in seen:
                seen.add(n);todo.append(n)
    return seen
valid=reach(out)&reach(back)
del out,back
# Bootstrap demo and legacy node IDs on nearby streets around Downtown.
stops=[
 (124,'North Market Downtown',39.97186,-83.00436),
 (71,'Franklin Park Conservatory',39.96489,-82.9529),
 (97,'Columbus City Hall',39.96241,-83.00369),
 (50,'Ohio Statehouse',39.96175,-82.99955),
 (76,'COSI',39.95977,-83.00767),
 (38,'Columbus Museum of Art',39.96457,-82.9872),
 (146,'John Glenn Columbus Airport (CMH)',39.9983,-82.8849),
 (153,'German Village · The Book Loft',39.94648,-82.99586),
 (156,'Ohio Stadium · OSU',40.00178,-83.01813),
 (102,'Columbus Metropolitan Library',39.9605,-82.98899),
 (32,'Ohio State University · Ohio Union',39.99767,-83.0082),
 (42,'Easton Town Center',40.05165,-82.91557),
 (127,'Nationwide Children’s Hospital',39.9527,-82.9787),
 (93,'Nationwide Arena',39.9688,-83.00683),
 (80,'Short North · Goodale Park',39.97445,-83.00563),
 (115,'Greater Columbus Convention Center',39.972,-83.00193),
 (163,'Scioto Audubon Metro Park',39.944,-83.0091),
 (21,'Polaris Fashion Place',40.1456,-82.9812),
 (19,'Huntington Park',39.96954,-83.01183),
 (20,'Lower.com Field',39.968,-83.01695),
 (23,'Schiller Park',39.93895,-82.99395),
 (24,'The Ohio Theatre',39.95966,-82.99905),
 (25,'Wexner Medical Center',39.9946,-83.0184),
 (26,'Grandview Heights',39.9831,-83.0458),
 (27,'Downtown Dublin',40.0999,-83.11445),
 (28,'Worthington',40.0874,-83.0183),
 (29,'Westerville',40.126,-82.93),
 (30,'Gahanna · Creekside',40.0192,-82.8797),
 (31,'Bexley',39.9573,-82.9378)]
demo={122:(39.970,-83.01),110:(39.966,-82.995),67:(39.972,-82.981),100:(39.961,-82.964),142:(39.958,-82.987),63:(39.976,-82.997),57:(39.974,-82.961),95:(39.963,-83.002)}
ids=sorted(valid)
index={n:i for i,n in enumerate(ids)}
selectable=list(valid&names.keys())
def closest(j,y,x):
    n=min(selectable,key=lambda n:near(n,y,x))
    a=index[n];old=ids[j]
    index[n],index[old]=j,a
    ids[a],ids[j]=old,n
    selectable.remove(n)
    return n
places=[]
for j,name,y,x in stops:
    n=closest(j,y,x)
    street=' & '.join(sorted(names[n])[:2])
    places.append(dict(id=j,name=name,street=street))
    print(j,street,coords[n],round(math.sqrt(near(n,y,x))*111195))
for j,(lat,lon) in demo.items():closest(j,lat,lon)
roads=[(index[a],index[b],s) for a,b,s in roads if a in valid and b in valid]
labels={'':0}
# Signed speed: positive one-way, negative two-way. WGS84 coordinates in microdegrees.
with gzip.open(output/'columbus.bin.gz','wb',compresslevel=5) as f:
    f.write(struct.pack('>ii',len(ids),len(roads)))
    for i in ids:
        lat,lon=coords[i]
        name=' & '.join(sorted(names.get(i,()))[:2])
        f.write(struct.pack('>iii',round(lat*1e6),round(lon*1e6),labels.setdefault(name,len(labels))))
    for edge in roads:f.write(struct.pack('>iib',*edge))
    f.write(json.dumps(dict(places=places,labels=list(labels)),separators=(',',':')).encode())
print(len(ids),'points',len(roads),'road segments',len(labels),'labels')

"""Extract Columbus drivable roads from a Geofabrik Ohio PBF using pyosmium."""
import osmium as osm
import json
from pathlib import Path
src=Path("target/ohio.osm.pbf")
types="motorway trunk primary secondary tertiary unclassified residential living_street motorway_link trunk_link primary_link secondary_link tertiary_link service".split()
fp=osm.FileProcessor(str(src),osm.osm.NODE|osm.osm.WAY).with_locations("sparse_mem_array")
fp=fp.with_filter(osm.filter.EntityFilter(osm.osm.WAY)).with_filter(osm.filter.TagFilter(*[("highway",v) for v in types]))
n=0
with open("target/roads.ndjson","w") as out:
    for w in fp:
        if len(w.nodes)<2:continue
        first=w.nodes[0]
        if not (-83.19<first.lon<-82.78 and 39.84<first.lat<40.17):continue
        t=w.tags
        if t.get('area')=='yes' or t.get('motorcar',t.get('motor_vehicle',t.get('vehicle',t.get('access')))) in ('private','no','agricultural','delivery','emergency'):continue
        highway=t['highway']
        if highway=='service' and t.get('service') in ('driveway','parking_aisle','drive-through','emergency_access'):continue
        oneway=t.get('oneway','yes' if highway in ('motorway','motorway_link') or t.get('junction')=='roundabout' else 'no')
        pts=[[nd.ref,round(nd.lat,6),round(nd.lon,6)] for nd in w.nodes]
        if oneway=='-1':pts.reverse()
        out.write(json.dumps([t.get('name',t.get('ref','')),highway,oneway in ('yes','true','1','-1'),pts])+'\n')
        n+=1
print(n,'roads')

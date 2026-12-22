const L=window.L
let map,city,overlay,fitPoints,signature='',animation
const purple='#6141e6'
const credit='<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap contributors</a>'

// Binary layout in tools/network.py. Keep the half-million coordinates in a typed buffer.
export async function loadCity(config){
  const response=await fetch(config.graph)
  if(!response.ok)throw Error('Street network unavailable')
  const bytes=new Uint8Array(await response.arrayBuffer())
  const raw=bytes[0]===31?await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer():bytes.buffer
  const data=new DataView(raw)
  const count=data.getInt32(0),edges=data.getInt32(4),start=8+count*12
  const {places,labels}=JSON.parse(new TextDecoder().decode(new Uint8Array(raw,start+edges*9)))
  const lat=i=>data.getInt32(8+i*12)/1e6,lon=i=>data.getInt32(12+i*12)/1e6
  const coord=i=>[lat(i),lon(i)]
  const label=i=>data.getInt32(16+i*12)
  const street=i=>labels[label(i)]
  const ids=new Map()
  for(let i=0;i<count;i++)if(label(i)&&!ids.has(label(i)))ids.set(label(i),i)
  const search=Array.from(ids,([idx,i])=>({id:i,name:labels[idx],street:coord(i).map(n=>n.toFixed(4)).join(', ')}))
  function nearest(p){
    let best=Infinity,result=null
    for(let i=0;i<count;i++){
      if(!label(i))continue
      const distance=(p.lat-lat(i))**2+(.766*(p.lng-lon(i)))**2
      if(distance<best){best=distance;result=i}
    }
    return best<(.003)**2?result:null
  }
  return {...config,places,coord,street,search,nearest,edges,start,data,lat,lon}
}

// Local road layer underneath online tiles. No requests for routes or geocoding.
function offline(){
  const layer=L.canvas({padding:.15})
  const streets=L.layerGroup().addTo(map)
  function draw(){
    streets.clearLayers()
    const bounds=map.getBounds().pad(.2),zoom=map.getZoom()
    const min=bounds.getSouth(),max=bounds.getNorth(),left=bounds.getWest(),right=bounds.getEast()
    const lines=[[],[],[]],labels=new Set(),grid=new Set()
    for(let j=0;j<city.edges;j++){
      const off=city.start+9*j,a=city.data.getInt32(off)
      const speed=Math.abs(city.data.getInt8(off+8))
      if(speed<14||(zoom<=11&&speed<36)||(zoom<=13&&speed<20))continue
      if(city.lat(a)<min||city.lat(a)>max||city.lon(a)<left||city.lon(a)>right)continue
      const b=city.data.getInt32(off+4)
      lines[speed>=70?2:speed>=36?1:0].push([city.coord(a),city.coord(b)])
      const name=city.street(a)
      if(!name||name.includes('&')||labels.has(name)||speed<=(zoom<14?36:zoom<16?26:14))continue
      const xy=map.latLngToContainerPoint(city.coord(a)),key=Math.floor(xy.x/170)+':'+Math.floor(xy.y/65)
      if(grid.has(key))continue
      labels.add(name);grid.add(key)
      L.tooltip({permanent:true,direction:'center',className:'road-label',interactive:false})
        .setLatLng(city.coord(a)).setContent(document.createTextNode(name)).addTo(streets)
    }
    lines.forEach((paths,i)=>{if(paths.length)L.polyline(paths,{renderer:layer,color:['#fff','#fff','#ffcf8d'][i],weight:[2,4,5][i],interactive:false}).addTo(streets)})
  }
  draw();map.on('moveend',draw)
}

function fit(){
  if(!fitPoints?.length)return
  const small=map.getSize().x<550
  map.fitBounds(fitPoints,{paddingTopLeft:small?[38,53]:[110,100],paddingBottomRight:small?[50,40]:[110,74],maxZoom:fitPoints.length===1?13.75:16,animate:false})
}
export function initMap(data,choose){
  city=data
  map=L.map('streets',{zoomControl:false,minZoom:10,maxZoom:19,zoomSnap:.25,
    maxBounds:[[39.78,-83.26],[40.23,-82.71]],maxBoundsViscosity:1}).setView([39.968,-82.998],13)
  map.attributionControl.setPrefix('<a href="https://leafletjs.com">Leaflet</a>')
  map.attributionControl.addAttribution(credit)
  const tiles=L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,keepBuffer:2})
  let failures=0
  tiles.on('tileerror',()=>{
    if(++failures===3)setTimeout(()=>{map.removeLayer(tiles);offline()},0)
  })
  if(navigator.onLine)tiles.addTo(map)
  else offline()
  overlay=L.layerGroup().addTo(map)
  map.on('click',e=>choose(city.nearest(e.latlng)))
  new ResizeObserver(()=>{map.invalidateSize({pan:false});fit()}).observe(map.getContainer())
}
function pin(id,title,start){
  const label=document.createElement('span')
  label.textContent=title
  const dot=document.createElement('div')
  dot.append(label)
  L.marker(city.coord(id),{interactive:false,keyboard:false,icon:L.divIcon({
    className:'map-pin '+(start?'pickup':''),iconSize:[20,20],html:dot})}).addTo(overlay)
}
function car(point,active){
  return L.marker(point,{interactive:false,keyboard:false,zIndexOffset:active?500:0,
    icon:L.divIcon({className:'map-car '+(active?'active':''),iconSize:[16,29],
    html:'<div><b></b></div>'})}).addTo(overlay)
}
function animate(points,m){
  const distances=[0]
  points.forEach((p,i)=>{if(i)distances.push(distances[i-1]+L.latLng(p).distanceTo(points[i-1]))})
  const vehicle=car(points[0],true)
  function frame(){
    const progress=Math.max(0,Math.min(1,(Date.now()-m.since)/m.duration))
    const target=progress*distances.at(-1)
    let i=1
    while(i<points.length-1&&target>distances[i])i++
    const a=points[i-1],b=points[i]||a
    const ratio=(target-distances[i-1])/(distances[i]-distances[i-1]||1)
    vehicle.setLatLng([a[0]+(b[0]-a[0])*ratio,a[1]+(b[1]-a[1])*ratio])
    vehicle.getElement().firstChild.style.transform='rotate('+Math.atan2((b[1]-a[1])*.766,b[0]-a[0])+'rad)'
    if(progress<1)animation=requestAnimationFrame(frame)
  }
  frame()
}
export function setMap(m){
  if(!map)return
  cancelAnimationFrame(animation)
  overlay.clearLayers()
  const path=m.route?.path.map(city.coord)||[],moving=m.moving?.path.map(city.coord)||[]
  const ends=[m.from,m.to].filter(i=>i!=null).map(city.coord)
  const preview=m.preview?.path.map(city.coord)||[]
  fitPoints=[...path,...ends,...moving,...preview]
  if(m.driver!=null)fitPoints.push(city.coord(m.driver))
  if(!fitPoints.length)fitPoints=[city.coord(97)]
  const key=[m.from,m.to,m.approaching,m.driver].join(':')
  if(key!==signature){signature=key;fit()}
  if(path.length){
    for(const [weight,color] of [[10,'white'],[6,purple]])L.polyline(path,{weight,color,interactive:false}).addTo(overlay)
  }
  if(preview.length)L.polyline(preview,{color:'#171b2b',weight:4,dashArray:'7 7',interactive:false}).addTo(overlay)
  for(const v of m.cars||[])if(![m.from,m.to].includes(v.location))car(city.coord(v.location),false)
  if(m.from!=null)pin(m.from,m.start,true)
  if(m.to!=null)pin(m.to,m.end,false)
  if(moving.length){
    if(m.approaching)L.polyline(moving,{color:'#19182b',weight:4,dashArray:'7 7',interactive:false}).addTo(overlay)
    animate(moving,m)
  }else if(m.driver!=null)car(city.coord(m.driver),true)
}
export function zoomMap(n){
  if(!n)fit()
  else if(n>1)map.zoomIn()
  else map.zoomOut()
}

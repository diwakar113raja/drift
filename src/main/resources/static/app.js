import {initMap,setMap,zoomMap,loadCity} from './map.js'
import {icon,car} from './art.js'
const $=s=>document.querySelector(s)
const dialog=$('dialog'),panel=$('#panel')
const h=s=>String(s??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]))
const money=n=>'$'+(n/100).toFixed(2),miles=n=>n<160?Math.round(n*3.28084)+' ft':(n/1609.344).toFixed(1)+' mi'
const time=ms=>new Date(ms).toLocaleString('en-US',{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})
const btn=(label,act,cls='primary')=>`<button type="button" data-act="${act}" class="${cls}">${label}</button>`
const ib=(k,act,name)=>`<button type="button" title="${name}" aria-label="${name}" data-act="${act}" class="icon">${icon(k)}</button>`
const avatar=name=>`<span class="avatar">${h(name.split(' ').slice(0,2).map(w=>w[0]).join('').toUpperCase())}</span>`
const opts=(values,v)=>values.map(([id,name])=>`<option value="${id}" ${id===v?'selected':''}>${h(name)}</option>`).join('')
const brand='<div class="brand"><img src="/mark.svg" alt="">Drift</div>'
const phases={SEARCHING:'Finding a driver',ACCEPTED:'Driver on the way',ARRIVED:'Driver has arrived',RIDING:'On your way',COMPLETED:'Trip complete',CANCELLED:'Ride cancelled'}
let city,s,q,from=124,to=null,tier='City',pay='Wallet',auto=true,page='ride',busy=false,focus='to',tick=0,polling=false
let timer,modal='',clockOffset=0,quoteKey=0
const driver=()=>s?.me.kind==='DRIVER'
const place=i=>city.places.find(p=>p.id===i)||{id:i,name:city.street(i),street:city.coord(i).map(n=>n.toFixed(5)).join(', ')}
const name=i=>h(place(i).name)
async function api(path,body){
  const r=await fetch('/api/'+path,body?{method:'POST',headers:{'Content-Type':'application/json','X-Drift':'local'},body:JSON.stringify(body)}:{cache:'no-store'})
  if(r.status===401){s=null;return null}
  const v=await r.json()
  if(!r.ok)throw Error(v.error||'Unable to complete this action.')
  return v.signedOut?null:v
}
function show(message){
  clearTimeout(timer);$('#toast').textContent=message
  timer=setTimeout(()=>$('#toast').textContent='',3500)
}
function fail(e){
  if(dialog.open&&$('.error'))$('.error').textContent=e.message
  else show(e.message)
}
function pop(kind,title,content){
  modal=kind
  dialog.innerHTML=`<div class="line"><h2>${title}</h2>${ib('x','dismiss','Close')}</div><p class="error" role="alert"></p>${content}`
  if(!dialog.open)dialog.showModal()
}
dialog.onclose=()=>{if(!dialog.open)modal=''}
dialog.addEventListener('cancel',()=>{saveSlot=''})
function auth(register=false){
  const fields=register?`<label>Full name<input name="name" maxlength="70" required autocomplete="name"></label>
  <label>Account type<select name="kind"><option value="RIDER">Rider</option><option value="DRIVER">Driver</option></select></label>
  <div id="vehicle" hidden><label>Vehicle class<select name="tier"><option>City</option><option>Comfort</option><option>XL</option></select></label>
  <label>Vehicle make &amp; model<input name="vehicle" placeholder="Toyota Camry"></label>
  <label>License plate<input name="plate" maxlength="18"></label></div>`:''
  pop('auth',register?'Create an account':'Sign in to Drift',`<form data-form="${register?'register':'login'}">${fields}
  <label>Email<input name="email" type="email" autocomplete="email" required></label>
  <label>Password<input name="password" type="password" minlength="8" required autocomplete="${register?'new-password':'current-password'}"></label>
  <button class="primary">${register?'Create account':'Sign in'}</button></form>
  ${btn(register?'Already registered? Sign in':'Create an account',register?'login':'register','text')}
  ${city.demo?`<div class="row">${btn('Demo rider','rider','secondary')}${btn('Demo driver','driver','secondary')}</div>`:''}`)
}
function profile(){
  const me=s.me
  pop('account','Account',`<section class="box row">${avatar(me.name)}<div><b>${h(me.name)}</b><p>${driver()?'Driver':'Rider'} · ★ ${me.rating} · ${me.votes} ratings</p></div></section>
    ${s.demo?btn(icon('wheel')+'Switch to demo '+(driver()?'rider':'driver'),driver()?'rider':'driver','secondary'):''}
    ${btn(icon('person')+'Sign in to another account','login','secondary')}
    ${btn(icon('logout')+'Sign out','logout','text')}
    <p class="fine">Local simulation. Streets are real. Drivers, rides and payments are simulated.</p>`)
}
function navigation(){
  const me=s.me
  const tab=(v,k,label)=>btn(icon(k)+label,'page:'+v,'tab '+(page===v?'selected':''))
  $('#bar').innerHTML=brand+`<nav>${tab('ride',driver()?'wheel':'ride',driver()?'Drive':'Ride')}${tab('trips','clock','Trips')}${tab('wallet','wallet',driver()?'Earnings':'Wallet')}</nav>
  <div class="row user">${s.demo?btn(icon(driver()?'ride':'wheel')+(driver()?'Rider mode':'Driver mode'),driver()?'rider':'driver','mode'):''}
  ${btn(avatar(me.name)+`<strong>${h(me.name.split(' ')[0])}</strong>`+icon('down'),'profile','profile')}</div>`
}

const pickup=t=>t.pickupLabel||place(t.origin).name
const dropoff=t=>t.dropoffLabel||place(t.destination).name
const startName=()=>pickupLabel||place(from).name
const endName=()=>dropoffLabel||place(to).name
let pickupLabel='',dropoffLabel='',saveSlot='',matches=[],directory,geoToken=0
const formatClock=minutes=>new Date(Date.now()+minutes*60000).toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit'})
function resetRoute(){
  quoteKey++
  from=s?.me.location??124
  to=null;q=null;pickupLabel='';dropoffLabel='';tier='City';pay='Wallet'
  auto=city.demo
}
function tripStops(t){
  return `<div class="stops"><div><i class="start"></i>${h(pickup(t))}</div><div><i class="end"></i>${h(dropoff(t))}</div></div>
    ${t.pickupNote?`<p class="note"><b>Pickup note</b> · ${h(t.pickupNote)}</p>`:''}`
}
async function loadDirectory(){
  const response=await fetch('/destinations.json.gz')
  if(!response.ok)throw Error('Address index unavailable. Search by street or use the map.')
  let buffer=await response.arrayBuffer()
  if(new Uint8Array(buffer)[0]===31)buffer=await new Response(new Blob([buffer]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
  directory=JSON.parse(new TextDecoder().decode(buffer))
  directory.places=directory.places.map(([name,street,id])=>({name,street,id,term:normalize(name)}))
  if(dialog.open&&modal==='place')renderPlaces($('#search').value)
}
const words={ave:'avenue',st:'street',rd:'road',dr:'drive',blvd:'boulevard',ln:'lane',ct:'court',pkwy:'parkway',n:'north',s:'south',e:'east',w:'west'}
function normalize(x){
  return x.toLowerCase().replace(/[.,]/g,'').trim().split(/\s+/).map(k=>words[k]||k).join(' ')
}
function chooser(field,slot=''){
  focus=field;saveSlot=slot
  pop('place',slot?'Set '+slot:field==='from'?'Pickup location':'Where to?',`<input type="search" id="search" placeholder="Address, business or street" autocomplete="off" aria-label="Search stops">
    ${field==='from'?btn(icon('aim')+'Use my location','geo','text'):''}
    <div class="results"></div>${btn(icon('pin')+'Choose on map','map','secondary')}`)
  renderPlaces('');$('#search').focus()
}
function renderPlaces(query){
  const term=normalize(query)
  const list=city.places.filter(p=>normalize(p.name+' '+p.street).includes(term))
  if(!term&&!saveSlot){
    list.unshift(...s.saved.map(x=>({id:x.location,name:x.label,street:x.slot})))
  }
  if(term.length>1){
    const [num,...tail]=term.split(' ')
    if(/^\d/.test(num)){
      const group=directory?.addresses[num]||[]
      list.unshift(...group.filter(([street,area])=>normalize(street+' '+area).includes(tail.join(' '))).map(([street,area,id])=>({id,name:num+' '+street,street:area||'Columbus area'})))
    }
    if(directory)list.push(...directory.places.filter(p=>p.term.includes(term)).slice(0,20))
    list.push(...city.search.filter(p=>p.name.toLowerCase().includes(term)).slice(0,40))
  }
  matches=list
  $('.results').innerHTML=list.map((p,i)=>btn(icon('pin')+`<span><b>${h(p.name)}</b><small>${h(p.street)}</small></span>`,'result:'+i,'place')).join('')||'<p>No exact match in the local index. Search a cross street or choose on the map.</p>'
}
function locate(){
  if(!navigator.geolocation)return show('Location unavailable. Pick a street instead.')
  const seq=++geoToken
  const button=$('[data-act="geo"]')
  const reader=button.textContent
  button.textContent='Locating…';button.disabled=true
  function reset(){
    if(seq!==geoToken||!button.isConnected||!dialog.open)return false
    button.disabled=false;button.textContent=reader
    return true
  }
  navigator.geolocation.getCurrentPosition(pos=>{
    if(!reset())return
    const i=city.nearest({lat:pos.coords.latitude,lng:pos.coords.longitude})
    if(i==null)return fail(Error('Outside the Columbus service area. Choose a local pickup.'))
    pop('gps','Confirm nearby street',`<b>${name(i)}</b><p>Device accuracy ±${Math.round(pos.coords.accuracy)} m. Check the street before confirming.</p>${btn('Use this street','pick:'+i)}${btn('Choose another pickup','find:from','text')}`)
  },()=>{if(reset())fail(Error('Location unavailable. Search by address or choose on map.'))},
  {enableHighAccuracy:true,timeout:10000,maximumAge:30000})
}
async function quote(){
  const token=++quoteKey
  if(to===null){q=null;render();return}
  const result=await api('quote?from='+from+'&to='+to+'&auto='+auto)
  if(token===quoteKey){q=result;render()}
}
async function pick(i,label=''){
  if(saveSlot){
    const slot=saveSlot;saveSlot=''
    await command('savePlace',{slot,location:i,label:label||place(i).name})
    show(slot+' saved');return
  }
  if(i===(focus==='to'?from:to))throw Error('Pickup and drop-off must be different.')
  if(focus==='to'){to=i;dropoffLabel=label}else{from=i;pickupLabel=label}
  focus='to';dialog.close();await quote()
}
function mapPick(i){
  if(!s||driver()||page!=='ride'||s.trip)return
  if(i==null)return show('Choose a named street within the Columbus service area.')
  pop('map',name(i),`<p>${h(place(i).street)}</p>${saveSlot?btn('Save as '+saveSlot,'pick:'+i):btn('Set as drop-off','to:'+i)+btn('Set as pickup','from:'+i,'secondary')}`)
}
function favorites(){
  pop('favorites','Saved places',['Home','Work'].map(slot=>{
    const saved=s.saved.find(x=>x.slot===slot)
    return `<div class="line entry"><div><b>${slot}</b><small>${h(saved?.label||'Add an address')}</small></div>
      <div class="row">${btn(saved?'Edit':'Add','save:'+slot,'pill')}${saved?ib('x','forget:'+slot,'Remove '+slot):''}</div></div>`
  }).join(''))
}
function quickStops(){
  const recent=[]
  for(const t of s.history){
    if(t.phase==='COMPLETED'&&t.destination!==from&&!recent.some(x=>x.destination===t.destination))recent.push(t)
    if(recent.length===3)break
  }
  return `<div class="row quick">${['Home','Work'].map(slot=>{
    const saved=s.saved.find(x=>x.slot===slot)
    return btn(icon(slot==='Home'?'house':'case')+slot+(saved?'':icon('plus')),saved?'saved:'+slot:'save:'+slot,'secondary')
  }).join('')}${ib('edit','favorites','Edit saved places')}</div>
  ${recent.length?`<h2>Recent destinations</h2>${recent.map(t=>btn(icon('clock')+`<span><b>${h(dropoff(t))}</b><small>${time(t.created)}</small></span>`+icon('right'),'recent:'+t.id,'place shortcut')).join('')}`:''}
  <h2>Popular in Columbus</h2><div class="suggestions">${[146,156,71,42,93,124].filter(i=>i!==from).slice(0,recent.length?3:5).map(i=>btn(icon(i===146?'plane':'pin')+`<span><b>${name(i)}</b><small>${h(place(i).street)}</small></span>`+icon('right'),'popular:'+i,'place shortcut')).join('')}</div>
  <p class="fine">Local simulation · Real streets, simulated drivers and fares</p>`
}
function book(){
  const address=(field,label,title)=>btn(`<i class="${field==='from'?'start':'end'}"></i><span><small>${title}</small><b>${h(label)}</b></span>`,'find:'+field,'address')
  const top=`<div class="line">${q?ib('back','reset','New search'):''}<h1 class="grow">${q?'Choose a ride':'Where to?'}</h1>${btn(icon('wheel')+(auto?'Auto':'Manual')+icon('down'),'settings','pill')}</div>
  <div class="addresses ${!q?'initial':''}">${address('from',startName(),'Pickup') }${address('to',q?endName():'Enter destination','Drop-off')}${q?ib('swap','swap','Swap locations'):ib('aim','locate','Use my location')}</div>`
  if(!q)return top+quickStops()
  const selected=q.options.find(o=>o.tier===tier)
  return top+`<div class="line group"><h2>${miles(q.route.meters)} · ${q.route.minutes} min</h2><p>${selected.eta?'Arrive by '+formatClock(q.route.minutes+selected.eta):'Pickup time unknown'}</p></div>
  <div class="vehicles">${q.options.map(o=>btn(`${car(o.tier)}<span class="grow"><span class="row model">${o.tier} <small>${icon('person')}${o.seats}</small></span>
  <small>${o.eta?o.eta+' min away · '+({City:'Everyday rides',Comfort:'Extra legroom',XL:'For groups'})[o.tier]:'No drivers online'}</small></span><b>${money(o.fare)}</b>`,'tier:'+o.tier,'vehicle '+(tier===o.tier?'chosen':''))).join('')}</div>
  <div class="bottom">
  ${btn(icon(pay==='Wallet'?'wallet':'money')+`<b>${pay==='Wallet'?'Drift Wallet':'Cash'}</b><small>${pay==='Wallet'?money(s.me.balance):'Pay driver'}</small>`+icon('down'),'payment','pay')}
  ${btn(`<span>Review ${tier}</span><span>${money(selected.fare)} ${icon('arrow')}</span>`,'request','primary request')}
  ${btn(icon('bolt')+(auto?'Auto-match on':'Manual matching')+' · Simulated ride','settings','fine text')}</div>`
}
function review(){
  const opt=q.options.find(o=>o.tier===tier)
  const insufficient=pay==='Wallet'&&s.me.balance<opt.fare
  const distance=Math.round(q.route.meters*.129),duration=q.route.minutes*14
  pop('review','Confirm pickup',`<div class="review-stops">${tripStops({origin:from,destination:to,pickupLabel,dropoffLabel})}${ib('edit','find:from','Edit pickup')}</div>
    <p>Meet on ${h(city.street(from))}. ${opt.eta?'Estimated pickup in '+opt.eta+' min.':'No driver available right now. Requesting will put you in the queue.'}</p>
    <form data-form="confirm"><label>Pickup note for your driver (optional)<input name="pickupNote" maxlength="240" placeholder="e.g. North entrance, by the flagpole"></label>
    <details class="price"><summary>Drift ${tier} · ${money(opt.fare)} · ${pay}</summary>
    <p>Base fare ${money(330)}</p><p>${miles(q.route.meters)} · ${money(distance)}</p><p>${q.route.minutes} min · ${money(duration)}</p>${tier==='City'?'':`<p>Vehicle upgrade ${money(opt.fare-330-distance-duration)}</p>`}</details>
    ${insufficient?`<p class="warn">Wallet balance too low. Choose cash or add demo funds.</p>${btn('Change payment','payment','secondary')}`:`<button class="primary">Confirm ${tier} · ${money(opt.fare)}</button>`}
    <small>Simulated trip · Free cancellation before pickup verification.</small></form>`)
}
function settings(){
  pop('settings','Ride matching',`<p>On-demand rides in Columbus, Ohio. Choose how you want to try the trip.</p>
    ${s.demo?btn('Automatic driver'+(auto?icon('check'):''),'auto','secondary'):''}
    ${btn('Manual driver'+(!auto?icon('check'):''),'manual','secondary')}
    <p class="fine">Automatic trips take about a minute. For a manual ride, use a second browser profile or switch roles. The demo driver accepts City rides. Drivers must be online with the right vehicle class.</p>`)
}
function payment(){
  pop('payment','Payment method',`<p>Simulated payments only</p>${btn(icon('wallet')+'Drift Wallet · '+money(s.me.balance)+(pay==='Wallet'?icon('check'):''),'wallet','secondary')}
  ${btn(icon('money')+'Cash'+(pay==='Cash'?icon('check'):''),'cash','secondary')}${btn('Add demo funds','topup','text')}`)
}
function driving(){
  const u=s.me,requests=s.requests||[]
  return `<div class="line"><h1>Drive</h1><span class="tag ${u.online?'green':''}">${u.online?'Online':'Offline'}</span></div>
    <div class="row box">${car(u.tier)}<div><b>${h(u.vehicle)}</b><p>${h(u.plate)} · ${u.tier}</p></div></div>
    <label>Current location<select id="location">${opts([...new Map([[u.location,place(u.location).name],...city.places.map(p=>[p.id,p.name])])],u.location)}</select></label>
    ${btn(u.online?'Go offline':'Go online','available',u.online?'secondary':'primary')}
    <div class="line group"><h2>Ride requests</h2><p>${requests.length} available</p></div>
    ${requests.map(t=>`<section class="box"><p>${miles(t.approach.meters)} · ${t.approach.minutes} min to pickup</p><div class="line"><b>${h(t.other.name)} · ★ ${t.other.rating}</b><b>${money(t.fare)}</b></div>
    ${tripStops(t)}<p>${miles(t.distance)} · ${t.minutes} min · ${t.payment}</p>${btn('Accept ride','accept:'+t.id)}</section>`).join('')||
    `<div class="empty">${icon('wheel')}<b>${u.online?'Waiting for rides':'You’re offline'}</b><p>${u.online?'New '+u.tier+' requests appear here automatically.':'Go online to receive requests.'}</p></div>`}`
}
function live(){
  const t=s.trip,d=driver(),other=t.other,phase=t.phase
  const title=d?({ACCEPTED:'Head to pickup',ARRIVED:'Verify pickup',RIDING:'Trip in progress'})[phase]:phases[phase]
  const body=phase==='SEARCHING'?`<div class="box"><b>${t.auto?'Matching you with a nearby driver':'Waiting for a manual driver'}</b><p>${t.auto?'Stay on this screen for live updates.':'An online '+t.tier+' driver must accept this request.'}</p></div>`:
  `<section class="box"><div class="row">${avatar(other.name)}<div class="grow"><b>${h(other.name)} · ★ ${other.rating}</b><p>${d?'Rider':h(other.vehicle)}</p></div>${ib('chat','chat','Message')} </div>
   ${d?'':`<div class="line vehicle-info">${car(t.tier)}<b class="plate">${h(other.plate)}</b></div>`}
   ${t.pin?`<div class="line code"><span>Pickup PIN</span><strong>${t.pin}</strong></div><small>${other.bot?'The demo driver verifies this automatically.':'Share only after matching the license plate.'}</small>`:''}
   ${t.messages.length?btn(h(t.messages.at(-1).body),'chat','preview'):''}</section>`
  let control=''
  if(d&&phase==='ACCEPTED')control=btn('Arrived at pickup','arrive')
  if(d&&phase==='ARRIVED')control=`<form data-form="start"><label>Rider’s pickup PIN<input name="pin" inputmode="numeric" pattern="[0-9]{4}" maxlength="4" required></label><button class="primary">Start trip</button></form>`
  if(d&&phase==='RIDING')control=btn(t.payment==='Cash'?'Confirm cash & finish trip':'Complete trip','complete')
  return `<span class="status"><i></i>Live ride #${t.id}</span><h1>${title}</h1>
    <div class="steps">${['SEARCHING','ACCEPTED','ARRIVED','RIDING'].map(p=>`<i class="${Object.keys(phases).indexOf(phase)>=Object.keys(phases).indexOf(p)?'on':''}"></i>`).join('')}</div>
    ${['ACCEPTED','RIDING'].includes(phase)?'<p class="eta" id="trip-progress"></p>':''}
    ${body}
    <div class="line group"><h2>${t.tier} · ${money(t.fare)}</h2><p>${t.payment}</p></div>
    ${tripStops(t)}<p>${miles(t.distance)} · ${t.minutes} min ride</p>
    <div class="bottom">${control}${phase!=='RIDING'?btn('Cancel ride','cancel','text warn'):''}</div>`
}
function updateProgress(){
  const el=$('#trip-progress'),trip=s?.trip
  if(!el||!trip)return
  const pickup=trip.phase==='ACCEPTED'
  const route=pickup?trip.approach:trip.route
  const fraction=Math.max(0,Math.min(1,1-(Date.now()-clockOffset-trip.changed)/(pickup?12000:30000)))
  const target=pickup?'pickup':'drop-off'
  el.textContent=fraction>0?Math.ceil(route.minutes*fraction)+' min to '+target+' · '+miles(route.meters*fraction)+' · Simulated':
    (trip.auto?'Arriving at '+target:'Waiting for driver confirmation')
}
function chat(){
  const messages=s.trip.messages
  if(modal!=='chat')pop('chat',h(s.trip.other.name),`<div class="conversation"></div>
    <form data-form="message" class="row"><input name="body" autocomplete="off" maxlength="400" placeholder="Message…" required><button class="primary">Send</button></form>`)
  const el=$('.conversation')
  el.innerHTML=messages.map(m=>`<div class="bubble ${m.sender===s.me.id?'mine':''}">${h(m.body)}</div>`).join('')||'<p>No messages yet.</p>'
  el.scrollTop=el.scrollHeight
}
function history(){
  return `<h1>Trips</h1>${s.trip?btn('View current trip '+icon('arrow'),'page:ride','secondary'):''}
    ${s.history.map(t=>btn(`<div class="line"><b>${h(dropoff(t))}</b><b>${t.phase==='COMPLETED'?money(t.fare):'Cancelled'}</b></div>
      <p>From ${h(pickup(t))} · ${t.tier}</p><small>${time(t.created)}</small>`,'detail:'+t.id,'box history')).join('')||'<div class="empty"><b>No past trips yet</b><p>Finished and cancelled rides appear here.</p></div>'}`
}
function wallet(){
  const d=driver()
  const cash=s.history.filter(t=>t.phase==='COMPLETED'&&t.payment==='Cash').reduce((n,t)=>n+t.fare,0)
  return `<h1>${d?'Earnings':'Drift Wallet'}</h1><section class="balance"><p>${d?'Wallet earnings':'Available balance'}</p><h1>${money(s.me.balance)}</h1>
   ${d?`<b>Cash collected · ${money(cash)}</b>`:btn(icon('plus')+'Add funds','topup','pill')}</section>
   <p>Demo credits only. No real payments.</p><h2>Wallet activity</h2>${s.ledger.map(e=>`<div class="line entry"><div><b>${h(e.memo)}</b><small>${time(e.time)}</small></div><b>${e.amount>=0?'+':'−'}${money(Math.abs(e.amount))}</b></div>`).join('')||'<p>No wallet transactions.</p>'}`
}
async function detail(id){
  const t=await api('trips/'+id),done=t.phase==='COMPLETED'
  pop('detail',phases[t.phase],`<p>Ride #${id} · ${time(t.created)}</p>${tripStops(t)}
    <div class="line"><b>${t.tier} · ${miles(t.distance)}</b><b>${done?money(t.fare):'$0.00'} · ${t.payment}</b></div>
    ${t.other?`<p>${driver()?'Rider':'Driver'} · ${h(t.other.name)} ${h(t.other.plate)}</p>`:''}
    ${t.reason?`<p>${h(t.reason)}</p>`:''}
    ${done?`<div class="rating"><b>${t.rating?'Your rating':'Rate your '+(driver()?'rider':'driver')}</b><div>${[1,2,3,4,5].map(n=>`<button aria-label="${n} stars" ${t.rating?'disabled':''} data-act="rate:${id}:${n}" class="${n<=t.rating?'gold':''}">★</button>`).join('')}</div></div>`:''}
    <details><summary>Trip timeline</summary>${t.events.map(e=>`<p>${phases[e.phase]} · ${time(e.time)}</p>`).join('')}</details>
    ${done?btn('Print receipt','print','secondary'):''}${!driver()?btn('Book again','again:'+id):btn('Done','dismiss')}`)
}

function map(){
  const t=s?.trip
  const preview=s&&driver()&&!t?s.requests?.[0]:null
  const r=t||preview
  let a=r?.origin??(driver()?null:from),b=r?.destination??(driver()?null:to)
  const approach=t?.phase==='ACCEPTED'
  const moving=approach?t.approach:t?.phase==='RIDING'?t.route:null
  setMap({from:a,to:b,route:r?.route||(!driver()?q?.route:null),preview:preview?.approach,
    start:a==null?'':r?pickup(r):startName(),end:b==null?'':r?dropoff(r):endName(),cars:driver()||t?[]:s?.cars.filter(v=>v.bot===auto),
    driver:t?.phase==='ARRIVED'?a:driver()&&!moving?s.me.location:null,
    moving,since:t?.changed+clockOffset,duration:approach?12000:30000,approaching:approach})
  $('#mapbar').innerHTML=`<span class="city">${icon('pin')}Columbus, OH</span>${!driver()&&s&&!t?`<span class="near"><i></i>${s.cars.filter(v=>v.bot===auto).length} drivers online</span>`:''}`
}
function render(){
  if(!s){
    $('#bar').innerHTML=brand
    panel.innerHTML=`<h1>Ride with Drift</h1><p>Book a trip or start driving in Columbus, OH.</p>${btn('Sign in','login')}${btn('Create an account','register','secondary')}${city.demo?btn('Try demo rider','rider','text')+btn('Try demo driver','driver','text'):''}`
  }else{
    navigation()
    panel.innerHTML=page==='trips'?history():page==='wallet'?wallet():s.trip?live():driver()?driving():book()
  }
  map()
  updateProgress()
}
async function update(next,reload=false){
  const prev=s?.trip,me=s?.me.id
  s=next
  if(s)clockOffset=Date.now()-s.now
  if(reload||me!==s?.me.id){resetRoute();page='ride';render();return}
  if(prev&&!s.trip){
    dialog.close()
    resetRoute();page='trips';render();await detail(prev.id);return
  }
  render()
}
async function command(action,data={},reload=false){
  if(busy)return
  busy=true;tick++
  try{
    const next=await api(action,{...data,...(s?.trip&&!data.trip?{trip:s.trip.id}:{})})
    if(action!=='message')dialog.close()
    if(action==='logout'){localStorage.driftSignedOut='yes';await update(null,true);return}
    if(['demo','login','register'].includes(action))delete localStorage.driftSignedOut
    await update(next,reload)
    if(action==='message'&&s?.trip)chat()
    if(action==='credit')show('Demo funds added')
  }finally{busy=false}
}
async function poll(){
  if(!s||busy||polling||document.hidden)return
  polling=true
  const seq=tick
  try{
    const next=await api('state')
    if(seq!==tick||busy)return
    const comparable=x=>JSON.stringify({...x,now:0})
    if(comparable(next)!==comparable(s)){
      const before=s.trip?.messages.length
      const refresh=!!q&&JSON.stringify(s.cars)!==JSON.stringify(next?.cars)
      await update(next)
      if(refresh&&q&&!s?.trip)await quote()
      if(next?.trip&&modal==='chat'&&before!==next.trip.messages.length)chat()
    }
  }catch(e){show('Connection lost. Retrying…')}finally{polling=false}
}
async function act(value){
  const [a,b,d]=value.split(':')
  switch(a){
    case 'dismiss':saveSlot='';dialog.close();break
    case 'login':case 'register':auth(a==='register');break
    case 'logout':await command(a);break
    case 'rider':case 'driver':await command('demo',{kind:a.toUpperCase()},true);break
    case 'profile':profile();break
    case 'page':page=b;panel.scrollTop=0;render();break
    case 'find':chooser(b);break
    case 'result':await pick(matches[b].id,matches[b].name);break
    case 'reset':to=null;dropoffLabel='';await quote();break
    case 'geo':locate();break
    case 'locate':chooser('from');locate();break
    case 'favorites':favorites();break
    case 'forget':await command('forgetPlace',{slot:b});break
    case 'save':chooser('to',b);break
    case 'saved':{
      const x=s.saved.find(v=>v.slot===b)
      focus='to';saveSlot='';await pick(x.location,x.label);break
    }
    case 'popular':focus='to';saveSlot='';await pick(+b);break
    case 'recent':{
      const t=s.history.find(v=>v.id===+b)
      focus='to';saveSlot='';await pick(t.destination,dropoff(t));break
    }
    case 'map':dialog.close();show('Tap a street to set a stop.');break
    case 'pick':await pick(+b);break
    case 'from':case 'to':focus=a;await pick(+b);break
    case 'swap':[from,to]=[to,from];[pickupLabel,dropoffLabel]=[dropoffLabel,pickupLabel];await quote();break
    case 'tier':tier=b;render();break
    case 'settings':settings();break
    case 'auto':case 'manual':auto=a==='auto';dialog.close();await quote();break
    case 'payment':payment();break
    case 'cash':case 'wallet':pay=a==='cash'?'Cash':'Wallet';dialog.close();render();break
    case 'topup':pop('topup','Add demo funds',`<p>Choose an amount to credit your local wallet.</p><div class="row">${[10,25,50].map(n=>btn('$'+n,'credit:'+n,'secondary')).join('')}</div>`);break
    case 'credit':await command('credit',{amount:+b*100});break
    case 'request':review();break
    case 'available':await command('availability',{online:!s.me.online,location:$('#location').value});break
    case 'accept':await command(a,{trip:b});break
    case 'arrive':case 'complete':await command(a);break
    case 'cancel':pop('cancel','Cancel this ride?',`<p>No fees apply before the trip starts.</p><form data-form="cancel"><label>Reason<select name="reason"><option>Plans changed</option><option>Pickup issue</option><option>Wait too long</option><option>Other</option></select></label><button class="primary">Confirm cancellation</button></form>${btn('Keep ride','dismiss','text')}`);break
    case 'chat':chat();break
    case 'detail':await detail(+b);break
    case 'again':{
      if(s.trip)throw Error('Finish your current ride first.')
      const t=s.history.find(t=>t.id===+b)
      from=t.origin;to=t.destination;pickupLabel=pickup(t);dropoffLabel=dropoff(t);tier=t.tier;pay=t.payment;page='ride';dialog.close();await quote();break
    }
    case 'rate':await command(a,{trip:b,stars:d});await detail(+b);break
    case 'print':window.print();break
    case 'zoom':zoomMap(+b);break
  }
}
document.addEventListener('click',e=>{
 const el=e.target.closest('[data-act]')
 if(el)act(el.dataset.act).catch(fail)
})
document.addEventListener('input',e=>{if(e.target.id==='search')renderPlaces(e.target.value)})
document.addEventListener('change',e=>{
 if(e.target.name==='kind')$('#vehicle').hidden=e.target.value!=='DRIVER'
 if(e.target.id==='location')command('availability',{location:e.target.value,online:s.me.online}).catch(fail)
})
document.addEventListener('submit',async e=>{
  e.preventDefault()
  const form=e.target
  try{
    if(form.dataset.form==='confirm'){
      await command('request',{from,to,tier,payment:pay,auto,pickupLabel:startName(),dropoffLabel:endName(),pickupNote:form.elements.pickupNote.value})
      panel.scrollTop=0;$('main').scrollTop=0
      return
    }
    await command(form.dataset.form,Object.fromEntries(new FormData(form)))
    if(form.dataset.form==='message'){form.reset();form.elements.body.focus()}
  }catch(e){fail(e)}
})
async function boot(){
  city=await loadCity(await api('city'))
  auto=city.demo
  initMap(city,mapPick)
  $('#controls').innerHTML=ib('aim','zoom:0','Fit route')+`<div>${ib('plus','zoom:1.3','Zoom in')}${ib('minus','zoom:0.76923','Zoom out')}</div>`
  loadDirectory().catch(fail)
  s=await api('state')
  if(!s&&city.demo&&!localStorage.driftSignedOut)s=await api('demo',{kind:'RIDER'})
  if(s)clockOffset=Date.now()-s.now
  resetRoute();render()
  setInterval(poll,1500)
  setInterval(updateProgress,500)
  document.addEventListener('visibilitychange',poll)
}
boot().catch(e=>{panel.textContent='Could not open Drift. '+e.message})

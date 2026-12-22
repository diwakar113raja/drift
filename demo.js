import {router} from './router.js'
const key='drift.columbus.v1'
let route
const tiers=['City','Comfort','XL']
const open=t=>!['CANCELLED','COMPLETED'].includes(t.phase)
function seed(){
  const drivers=[
    ['Jamie Rivera','City','Toyota Corolla','DPT 264',122],
    ['Kai Bennett','City','Toyota Prius','BLU 821',110],
    ['Lena Ortiz','Comfort','Polestar 2','SKY 401',67],
    ['Will Evans','XL','Kia Carnival','GEO 744',100],
    ['Riley Green','City','Honda Civic','RIV 271',142],
    ['Nora Moon','Comfort','Volvo S60','HOP 618',63],
    ['Robin Hale','XL','Honda Odyssey','LUX 712',57]
  ].map(([name,tier,vehicle,plate,location],i)=>({id:i+2,name,tier,vehicle,plate,location,kind:'DRIVER',bot:i!==0,online:true,balance:0,rating:4.99-i*.02,votes:100}))
  return {rider:{id:1,name:'Avery Chen',kind:'RIDER',rating:4.9,votes:20,location:124,balance:7500},
    drivers,trips:[],saved:[],ledger:[{account:1,amount:7500,memo:'Welcome credit',time:Date.now()}]}
}
function check(ok,msg='This action is unavailable. Refresh and try again.'){
  if(!ok)throw Error(msg)
}
function change(t,phase,time){
  t.phase=phase;t.changed=time;t.events.push({phase,time})
}
function credit(db,u,amount,memo,time,trip){
  check(u.balance+amount>=0,'Add demo funds or pay cash.')
  u.balance+=amount
  db.ledger.unshift({account:u.id,amount,memo,time,trip})
}
function finish(db,t,now){
  check(t.phase==='RIDING')
  const d=db.drivers[t.driver-2]
  if(t.payment==='Wallet'){
    credit(db,db.rider,-t.fare,'Ride #'+t.id,now,t.id)
    credit(db,d,t.fare,'Ride earnings #'+t.id,now,t.id)
  }
  d.location=db.rider.location=t.destination
  change(t,'COMPLETED',now)
}
function assign(t,d,now){
  check(t.phase==='SEARCHING'&&d.online&&d.tier===t.tier&&d.bot===t.auto)
  t.driver=d.id;t.start=d.location
  change(t,'ACCEPTED',now)
}
function advance(db,t,now){
  if(!t?.auto||!open(t))return
  if(t.phase==='SEARCHING'&&now>=t.changed+3000){
    const d=db.drivers.filter(d=>d.bot&&d.tier===t.tier)
      .sort((a,b)=>route(a.location,t.origin).minutes-route(b.location,t.origin).minutes)[0]
    if(d)assign(t,d,t.changed+3000)
  }
  if(t.phase==='ACCEPTED'&&now>=t.changed+12000)change(t,'ARRIVED',t.changed+12000)
  if(t.phase==='ARRIVED'&&now>=t.changed+9000)change(t,'RIDING',t.changed+9000)
  if(t.phase==='RIDING'&&now>=t.changed+30000)finish(db,t,t.changed+30000)
}
function quote(db,a,b,auto){
  check(a!==b,'Choose another destination.')
  const r=route(a,b)
  const base=330+Math.round(r.meters*.129)+14*r.minutes
  const options=tiers.map((tier,i)=>{
    const eta=db.drivers.filter(d=>d.bot===auto&&d.online&&d.tier===tier)
      .map(d=>route(d.location,a).minutes).sort((l,r)=>l-r)[0]||0
    return {tier,eta,seats:i===2?6:4,fare:Math.floor(base*[100,132,163][i]/100)}
  })
  return {route:r,options}
}
function view(db,t,me,details=false){
  const rider=me.id===1
  const {ratings,pin,pickupNote,events,messages,...data}=t
  const other=rider?db.drivers[t.driver-2]:db.rider
  if(other){
    const {name,vehicle,plate,bot,rating}=other
    data.other={name,vehicle,plate,bot,rating}
  }
  if(rider||me.id===t.driver)data.pickupNote=pickupNote
  data.rating=ratings[me.id]
  if(rider&&['ACCEPTED','ARRIVED'].includes(t.phase))data.pin=pin
  if(details||open(t)){
    data.route=route(t.origin,t.destination)
    if(t.start!=null||!rider)data.approach=route(t.start??me.location,t.origin)
    data.events=events;data.messages=messages
  }
  return data
}
function handle(path,data,city){
  if(path==='city')return {demo:true,graph:'./columbus.bin.gz'}
  if(path==='reset'){localStorage.removeItem(key);sessionStorage.removeItem(key);return}
  route??=router(city)
  const raw=localStorage.getItem(key)
  const db=raw?JSON.parse(raw):seed()
  const now=Date.now()
  let t=db.trips[0]
  advance(db,t,now)
  if(path==='demo')sessionStorage.setItem(key,data.kind)
  const rider=sessionStorage.getItem(key)!=='DRIVER'
  const me=rider?db.rider:db.drivers[0]
  const belongs=trip=>rider||trip.driver===me.id
  function persist(){
    const json=JSON.stringify(db)
    if(json!==raw)localStorage.setItem(key,json)
  }
  if(path.startsWith('quote?')){
    const params=new URLSearchParams(path.split('?')[1])
    persist()
    return quote(db,+params.get('from'),+params.get('to'),params.get('auto')==='true')
  }
  if(path.startsWith('trips/')){
    const trip=db.trips.find(x=>x.id===+path.split('/')[1])
    check(trip&&belongs(trip),'Trip not found')
    persist()
    return view(db,trip,me,true)
  }
  if(data?.trip&&path!=='rate')check(t&&+data.trip===t.id&&open(t))
  switch(path){
    case 'demo':case 'state':break
    case 'credit':
      check(rider&&[1000,2500,5000].includes(data.amount)&&me.balance+data.amount<=100000,'Maximum balance is $1,000.')
      credit(db,me,data.amount,'Demo top-up',now)
      break
    case 'savePlace':case 'forgetPlace':
      check(rider&&['Home','Work'].includes(data.slot))
      db.saved=db.saved.filter(x=>x.slot!==data.slot)
      if(path==='savePlace')db.saved.push({slot:data.slot,location:data.location,label:data.label})
      break
    case 'availability':
      check(!rider&&!(t&&open(t)&&belongs(t)))
      me.online=data.online;me.location=+data.location
      break
    case 'request':{
      check(rider&&(!t||!open(t)),'Finish the current ride first.')
      const {from:origin,to:destination,auto,tier,payment,pickupNote,pickupLabel,dropoffLabel}=data
      const q=quote(db,origin,destination,auto)
      const {fare}=q.options.find(x=>x.tier===tier)
      check(payment==='Cash'||(payment==='Wallet'&&me.balance>=fare),'Add demo funds or pay cash.')
      t={id:db.trips.length+1,origin,destination,auto,tier,payment,pickupNote,pickupLabel,dropoffLabel,
        created:now,distance:q.route.meters,minutes:q.route.minutes,fare,events:[],messages:[],ratings:{},
        pin:String(1000+crypto.getRandomValues(new Uint32Array(1))[0]%9000)}
      change(t,'SEARCHING',now);db.trips.unshift(t);break
    }
    case 'accept':check(!rider);assign(t,me,now);break
    case 'arrive':check(!rider&&belongs(t)&&t.phase==='ACCEPTED');change(t,'ARRIVED',now);break
    case 'start':
      check(!rider&&belongs(t)&&t.phase==='ARRIVED'&&t.pin===data.pin,'Verify the pickup PIN.')
      change(t,'RIDING',now);break
    case 'complete':check(!rider&&belongs(t));finish(db,t,now);break
    case 'cancel':
      check(belongs(t)&&['SEARCHING','ACCEPTED','ARRIVED'].includes(t.phase),'Cancellation is no longer available.')
      change(t,'CANCELLED',now);t.reason=data.reason;break
    case 'message':
      check(belongs(t)&&t.driver&&data.body.trim(),'Enter a message.')
      t.messages.push({sender:me.id,body:data.body.trim(),time:now});break
    case 'rate':{
      const trip=db.trips.find(x=>x.id===+data.trip)
      check(trip&&belongs(trip)&&trip.phase==='COMPLETED'&&!trip.ratings[me.id]&&[1,2,3,4,5].includes(+data.stars))
      trip.ratings[me.id]=+data.stars
      const other=rider?db.drivers[trip.driver-2]:db.rider
      other.rating=Math.round((other.rating*other.votes+Number(data.stars))*100/(other.votes+1))/100
      other.votes++;break
    }
    default:throw Error('Unknown demo action')
  }
  persist()
  const current=t&&open(t)
  return {me,now,demo:true,saved:rider?db.saved:[],ledger:db.ledger.filter(e=>e.account===me.id),
    trip:current&&belongs(t)?view(db,t,me,true):undefined,
    history:db.trips.filter(trip=>!open(trip)&&belongs(trip)).map(trip=>view(db,trip,me)),
    requests:!rider&&me.online&&current&&!t.auto&&t.tier===me.tier&&t.phase==='SEARCHING'?[view(db,t,me)]:[],
    cars:db.drivers.filter(d=>d.online&&!(current&&d.id===t.driver)).map(({location,bot,tier})=>({location,bot,tier}))}
}
export async function localApi(path,data,city){
  const run=()=>handle(path,data,city)
  return navigator.locks?navigator.locks.request(key,run):run()
}

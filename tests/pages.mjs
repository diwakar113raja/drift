import {chromium} from 'playwright-core'
import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import {readFile} from 'node:fs/promises'
import {extname} from 'node:path'
let server,url=process.argv[2]
if(!url){
  server=createServer(async(req,res)=>{
    const path=new URL(req.url,'http://localhost').pathname
    if(!/^\/drift\/[\w/.-]*$/.test(path)||path.includes('..'))return res.writeHead(404).end()
    const file=path==='/drift/'?path+'index.html':path
    try{
      const body=await readFile('site'+file)
      res.setHeader('Content-type',({'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.ttf':'font/ttf'})[extname(file)]||'application/octet-stream')
      res.end(body)
    }catch{res.writeHead(404).end()}
  })
  await new Promise(r=>server.listen(0,'127.0.0.1',r))
  url='http://127.0.0.1:'+server.address().port+'/drift/'
}
const b=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'msedge'})
const errors=[]
try{
  const context=await b.newContext()
  const session=async(width,height)=>{
    const p=await context.newPage()
    p.on('pageerror',e=>errors.push(e.message))
    p.on('request',r=>{if(r.url().includes('/api/'))errors.push(r.url())})
    p.on('response',r=>{if(r.url().startsWith(url)&&r.status()>=400)errors.push(r.url()+' '+r.status())})
    await p.setViewportSize({width,height})
    p.setDefaultTimeout(16000)
    await p.route('https://tile.openstreetmap.org/**',r=>r.abort())
    await p.goto(url)
    await p.waitForSelector('.quick')
    assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),width)
    return p
  }
  const r=await session(390,844),d=await session(1366,860)
  const act=(p,a)=>p.locator('button[data-act="'+a+'"]:visible').first().click()
  const ride=a=>act(r,a),drive=a=>act(d,a)
  const submit=p=>p.locator('form .primary:visible').click()
  await drive('driver')
  await ride('popular:71')
  await r.waitForSelector('.request:has-text("$12.21")')
  await ride('settings');await ride('manual')
  await ride('request');await r.fill('[name=pickupNote]','East entrance');await submit(r)
  await drive('accept:1')
  await d.waitForSelector('.note:has-text("East entrance")')
  await drive('arrive')
  await d.fill('[name=pin]',await r.locator('.code strong').innerText())
  await submit(d)
  await r.waitForSelector('h1:has-text("On your way")')
  await drive('complete')
  await r.waitForSelector('dialog h2:has-text("Trip complete")')
  await ride('rate:1:5')
  await r.waitForSelector('.gold')
  await ride('dismiss')
  await r.reload()
  await ride('page:wallet')
  await r.waitForSelector('.balance:has-text("$62.79")')
  console.log('Pass: mobile, desktop, manual dispatch, PIN, rating and persisted wallet')
  await ride('page:ride')
  await ride('popular:146')
  await ride('request')
  await submit(r)
  await r.waitForSelector('h1:has-text("Driver on the way")')
  await r.waitForSelector('dialog h2:has-text("Trip complete")',{timeout:65000})
  assert.deepEqual(errors,[])
  console.log('Pass: automatic trip and static hosting without backend calls')
}catch(e){
  console.error(errors)
  for(const p of b.contexts()[0].pages())console.error((await p.locator('body').innerText()).slice(-400))
  throw e
}finally{await b.close();server?.close()}

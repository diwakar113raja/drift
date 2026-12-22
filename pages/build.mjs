import fs from 'node:fs/promises'
const target='site/drift/'
const source='src/main/resources/static/'
await fs.mkdir(target,{recursive:true})
await fs.cp(source,target,{recursive:true})
for(const path of ['router.js','demo.js'])await fs.copyFile('pages/'+path,target+path)
await fs.writeFile(target+'.nojekyll','')
for (const file of ['index.html','style.css','app.js']){
  let text=await fs.readFile(source+file,'utf8')
  if(file==='index.html')text=text.replaceAll('="/','="./').replace('Ride local','Columbus demo')
  if(file==='style.css')text=text.replace('url(/Manrope','url(./Manrope')
  if(file==='app.js'){
    const section=(begin,end,code)=>{
      const a=text.indexOf(begin),b=text.indexOf(end,a+1)
      if(a<0||b<0)throw Error('Missing section '+begin)
      text=text.slice(0,a)+code+'\n'+text.slice(b)
    }
    section('async function api(','function show(',`import {localApi} from './demo.js'
const api=(path,body)=>localApi(path,body,city)`)
    section('function auth(','function profile()', '')
    section("    ${btn(icon('person')+'Sign in to another account'",'    <p class="fine">',"    ${btn('Reset demo data','reset-demo','text warn')}")
    section("    case 'login':","    case 'rider':",`    case 'reset-demo':
      if(confirm('Clear all simulated trips, places, messages and balances in this browser?')){
        await api('reset');location.reload()
      }
      break`)
    text=text.replace('src="/mark.svg"','src="./mark.svg"')
      .replace("fetch('/destinations","fetch('./destinations")
      .replace('>Drift</div>','>Drift<small class="demo-tag">Demo</small></div>')
      .replace("${btn('Sign in','login')}${btn('Create an account','register','secondary')}",'')
      .replace('Local simulation.','Data stays in this browser profile. Use fictional details. Map tiles load from OpenStreetMap.')
      .replace("if(!s&&city.demo&&!localStorage.driftSignedOut)","if(!s)")
    if(text.includes("'/api/")||text.includes('type="password"'))throw Error('Unexpected server dependency')
  }
  if(file==='style.css')text+='\n.demo-tag{font-size:10px;letter-spacing:.4px;color:#5932bf;background:#f1edff;padding:4px 6px;border-radius:6px;font-weight:800;text-transform:uppercase}@media(max-width:550px){.brand img{display:none}.demo-tag{font-size:9px;padding:2px}.brand{font-size:19px}#bar{gap:6px}}\n'
  await fs.writeFile(target+file,text)
}
console.log('Built '+target)

import {readFileSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {readSplitTeam} from '../../../ds-bot/src/host/team-storage/split.js'
import {modelsFor} from '../../../ds-bot/src/client/agent-routes.js'
const [home,port,rounds='180',output]=process.argv.slice(2)
const url=readFileSync(join(home,'web.log'),'utf8').match(new RegExp(`http://127\\.0\\.0\\.1:${port}/\\?token=[^\\s]+`))?.[0]
if(!url)throw Error('Missing isolated bench login')
const login=await fetch(url,{redirect:'manual'}),cookie=login.headers.getSetCookie().map(s=>s.split(';')[0]).join('; ')
const api=async(endpoint,payload={})=>{const r=await fetch(`http://127.0.0.1:${port}/api/bot`,{method:'POST',headers:{'content-type':'application/json',cookie},body:JSON.stringify({endpoint,payload})});const d=await r.json();if(!d.ok)throw Error(endpoint+': '+d.error.message);return d.value}
const state=()=>readSplitTeam(join(home,'bot/state'))
const initial=await api('state'),model=modelsFor(initial.models).at(-1).ref
const chief=Object.values(state().bots).find(b=>b.name==='Chief')
await api('update-bot',{id:chief.id,model})
const coder=await api('create-bot',{name:'Coder',model})
const group=await api('create-room',{name:'History performance group',members:[chief.id,coder.id],admin:chief.id})
const started=Date.now()
for(let i=0;i<Number(rounds);i++){
 const before=state().rooms[group.id].seq??0
 await api('send',{sessionId:group.id,text:`群里的 Bot 各自负责什么？ history-probe-${String(i).padStart(4,'0')}`})
 const deadline=Date.now()+30000
 while(Date.now()<deadline){
  const current=state().rooms[group.id]
  if((current.seq??0)>before+1){const v=await api('state');if(!Object.values(v.activity??{}).some(a=>a?.roomId===group.id))break}
  await new Promise(r=>setTimeout(r,20))
 }
 if(Date.now()>=deadline)throw Error('Seed round did not settle: '+i)
 if((i+1)%30===0)console.log(JSON.stringify({seeded:i+1,elapsedMs:Date.now()-started}))
}
const end=state().rooms[group.id]
const result={home,port:Number(port),roomId:group.id,roomName:group.name,rounds:Number(rounds),roomSequence:end.seq,elapsedMs:Date.now()-started}
writeFileSync(output,JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify(result))

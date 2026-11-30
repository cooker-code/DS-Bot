import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {readFileSync,writeFileSync} from 'node:fs'
import {performance} from 'node:perf_hooks'
const [source,home,output]=process.argv.slice(2)
const {install:ledger}=await import(pathToFileURL(resolve(source,'src/host/ledger.js')))
const {install:groups}=await import(pathToFileURL(resolve(source,'src/host/groups.js')))
const ids=['session-acd85940-4fb4-41fc-888b-70722ef6ae27','session-a1751d58-73bf-43ab-974d-d0f60f76b0e7']
const result=[]
for(const id of ids){
 const room={id,seq:Number.MAX_SAFE_INTEGER,log:[]},rt={home,state:{rooms:{[id]:room}},ctx:{on(){},effect(){}},teamTools:[],readOnly:()=> 'read only',roomOf:key=>key===id?room:undefined,botOf:()=>undefined,warn(){}}
 ledger(rt);groups(rt)
 const start=performance.now(),records=rt.ledger.records('group-'+id),anchors=records.filter(r=>r.event==='anchor'),readMs=performance.now()-start
 const samples=[]
 for(let i=0;i<4;i++) {const s=performance.now();for(const a of anchors.slice(-100))rt.groupRowsView(id,a.from,undefined,a.id);samples.push(performance.now()-s)}
 result.push({roomId:id,records:records.length,anchors:anchors.length,readMs,last100Ms:samples})
}
writeFileSync(output,JSON.stringify(result,null,2)+'\n')
console.log(JSON.stringify(result))

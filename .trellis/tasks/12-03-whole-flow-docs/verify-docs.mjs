import {execFileSync} from 'node:child_process'
import {readFileSync,writeFileSync,existsSync,statSync} from 'node:fs'
import {createRequire} from 'node:module'
import {resolve,dirname,extname} from 'node:path'
import {fileURLToPath} from 'node:url'
const task=dirname(fileURLToPath(import.meta.url)), root=resolve(task,'../../..')
const yaml=createRequire(resolve(root,'ds-bot/package.json'))('yaml')
const files=execFileSync('git',['ls-files','--cached','--others','--exclude-standard','-z'],{cwd:root,encoding:'utf8',maxBuffer:20e6}).split('\0')
const scope=['specs/README.md','specs/index.md','specs/project-understanding.md','specs/runtime-flows.md','specs/docs/node-state-interactions.md','specs/code-structure.md','specs/database-design.md','specs/database-tables.md','specs/architecture.md','specs/architecture/README.md','specs/thinkrail.md','specs/project-document-extraction.md','docs/README.md','docs/jiagou.md','docs/bot-task-workflow.zh.md','docs/group-task-routing.zh.md','docs/bot-role-handbook.zh.md','docs/bot-role-profiles.zh.md','docs/bot-and-group-writing.zh.md',...files.filter(p=>p.startsWith('.trellis/tasks/12-03-whole-flow-docs/')&&p.endsWith('.md'))]
const docs=new Map(),ids=new Map(),failures=[],existing=[]
const plain=s=>s.replace(/^(`{3,}|~{3,})[^\n]*\n[\s\S]*?^\1[^\n]*(?:\n|$)/gm,'')
for(const file of new Set(files.filter(f=>f.endsWith('.md')&&existsSync(resolve(root,f))))){
 const source=readFileSync(resolve(root,file),'utf8'),fm=/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(source)
 let meta
 try{if(fm){const parsed=yaml.parseDocument(fm[1],{uniqueKeys:true});if(parsed.errors.length)throw parsed.errors[0];meta=parsed.toJS()}}
 catch(e){(scope.includes(file)?failures:existing).push({file,kind:'yaml',message:e.message})}
 docs.set(file,{source,meta,body:fm?source.slice(fm[0].length):source})
 if(meta?.id)ids.set(meta.id,[...(ids.get(meta.id)||[]),file])
}
for(const [id,paths]of ids)if(paths.length>1)failures.push({kind:'duplicate-id',id,paths})
for(const [file,{meta,body}]of docs){
 if(!scope.includes(file))continue
 if(!meta||['id','type','title','status'].some(k=>typeof meta[k]!=='string'||!meta[k].trim())){failures.push({file,kind:'metadata'});continue}
 for(const key of ['parent','references','implements','depends-on']){
  const refs=key==='parent'?(meta[key]?[meta[key]]:[]):meta[key]||[]
  if(!Array.isArray(refs)){failures.push({file,kind:'relation-type',key});continue}
  for(const id of refs)if(!ids.has(id))failures.push({file,kind:'dangling-id',key,id})
 }
 let parent=meta.parent;const seen=new Set([meta.id])
 while(parent&&ids.has(parent)){if(seen.has(parent)){failures.push({file,kind:'parent-cycle',parent});break}seen.add(parent);parent=docs.get(ids.get(parent)[0])?.meta?.parent}
 const fences=[...body.matchAll(/^(`{3,}|~{3,})[^\n]*$/gm)];if(fences.length%2)failures.push({file,kind:'unclosed-fence'})
 for(const m of body.matchAll(/^```mermaid\s*\n[\s\S]*?^```\s*\n/gm)){
  const following=body.slice(m.index+m[0].length).trimStart()
  if(!following||following.startsWith('#')||following.startsWith('```'))failures.push({file,kind:'missing-diagram-caption',line:body.slice(0,m.index).split('\n').length})
 }
}
const slug=s=>s.replace(/\[([^\]]+)\]\([^)]*\)/g,'$1').replace(/<[^>]*>/g,'').toLowerCase().replace(/[^\p{L}\p{N}\p{M}\s_-]/gu,'').replace(/\s/g,'-')
const anchors=s=>{const r=new Set(),c=new Map();for(const m of plain(s).matchAll(/^#{1,6}\s+(.+?)\s*#*$/gm)){const a=slug(m[1]),n=c.get(a)||0;r.add(a+(n?'-'+n:''));c.set(a,n+1)}for(const m of s.matchAll(/\b(?:id|name)=["']([^"']+)["']/g))r.add(m[1]);return r}
let links=0,inbound=0
for(const [file,{body}]of docs){for(const m of plain(body).matchAll(/!?\[[^\]\n]*\]\(([^\s)]+)(?:\s+"[^"]*")?\)/g)){
 const dest=m[1];if(/^[a-z][\w+.-]*:/i.test(dest)||dest.startsWith('//'))continue
 const [path,frag]=dest.split('#');let target
 try{target=path?resolve(root,dirname(file),decodeURI(path)):resolve(root,file)}catch{continue}
 const rel=target.startsWith(root+'/')?target.slice(root.length+1):target
 const affected=scope.includes(file)||scope.includes(rel)
 if(!affected)continue
 links++;if(!scope.includes(file))inbound++
 if(!existsSync(target)){failures.push({file,kind:'missing-link',dest});continue}
 if(frag&&extname(target)==='.md'&&statSync(target).isFile()&&!anchors(readFileSync(target,'utf8')).has(decodeURIComponent(frag)))failures.push({file,kind:'missing-anchor',dest})
}}
const nav=JSON.parse(readFileSync(resolve(root,'.thinkrail/navigation.json'),'utf8'))
for(const id of Object.keys(nav.order||{}))if(!ids.has(id))failures.push({kind:'nav-unknown-id',id})
const roots=[...docs].filter(([,d])=>d.meta?.parent==='dsbot-specs-index').map(([file,d])=>({file,id:d.meta.id}))
const expected=['dsbot-agent-entry','dsbot-docs-architecture','dsbot-docs-standards','dsbot-adr','dsbot-docs-index','dsbot-ideas','dsbot-docs-tasks','dsbot-docs-skills']
if(roots.length!==8||roots.some(r=>!expected.includes(r.id)))failures.push({kind:'root-children',roots})
const report={scope:scope.filter(f=>docs.has(f)),indexed_identities:ids.size,links_checked:links,inbound_links_checked:inbound,diagrams:scope.flatMap(file=>{const d=docs.get(file);return d?[{file,count:[...d.body.matchAll(/^```mermaid\s*$/gm)].length}]:[]}).filter(r=>r.count),root_children:roots,failures,unrelated_yaml_issues:existing}
writeFileSync(resolve(task,'evidence/document-checks.json'),JSON.stringify(report,null,2)+'\n')
console.log(JSON.stringify(report,null,2));if(failures.length)process.exitCode=1

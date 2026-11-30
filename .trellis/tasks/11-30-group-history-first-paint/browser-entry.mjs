// Task-only redirect into isolated public DSH logins. Never serves daily profiles
// or prints login material; browsers use the unchanged official login flow.
import {createServer} from 'node:http'
import {readFileSync} from 'node:fs'
import {resolve,join} from 'node:path'
const research=resolve('.trellis/tasks/11-30-group-history-first-paint/research')
const homes={37:[join(research,'package37/.dsh-test-history-baseline37'),3211],38:[join(research,'package38/.dsh-test-history-baseline38'),3212],fixed:[resolve('.dsh-test-history-fixed'),3213]}
const server=createServer((req,res)=>{
 const pair=homes[req.url.slice(1)]
 if(!pair){res.writeHead(404);res.end();return}
 try{const [home,port]=pair;const login=readFileSync(join(home,'web.log'),'utf8').match(new RegExp(`http://127\\.0\\.0\\.1:${port}/\\?token=[^\\s]+`))?.[0];if(!login)throw Error('Not ready');res.writeHead(302,{'location':login,'cache-control':'no-store'});res.end()}catch{res.writeHead(503);res.end('Isolated bench is not ready')}
})
server.listen(3241,'127.0.0.1',()=>console.log('isolated browser entry ready on 3241'))
for(const signal of ['SIGTERM','SIGINT'])process.on(signal,()=>server.close())

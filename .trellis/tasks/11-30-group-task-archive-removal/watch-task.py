from pathlib import Path
import subprocess,json,time,datetime,zoneinfo
base=Path(__file__).resolve().parent
repo=base.parents[2]
api=repo/'.agents/skills/ds-bot-doc/scripts/request.py'
payload={'roomId':'session-b39f62b8-49e1-468c-8887-d08ea903f7e0','taskId':'c097c3d2-5d1a-4946-9eab-85f331ecdddb'}
fields=['status','requirementsVersion','lifecycleRevision','handoff','stages','todos','issues','nextAction','questions','rounds','requirementHistory','acceptance','requirement']
raw=base/'evidence/raw';raw.mkdir(exist_ok=True)
previous=json.loads(sorted(raw.glob('task-*.json'))[-1].read_text())
def key(d):return json.dumps({k:d.get(k) for k in fields},ensure_ascii=False,sort_keys=True)
for i in range(4):
 run=subprocess.run(['python3',str(api),'project-task-detail','--local','--desktop','--payload','-','--jq','.'],input=json.dumps(payload),stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True,timeout=30,cwd=repo)
 if run.returncode:
  print(json.dumps({'error':'task read failed','exit':run.returncode}),flush=True);raise SystemExit(run.returncode)
 data=json.loads(run.stdout)
 if key(data)!=key(previous):
  name='task-'+str(len(list(raw.glob('task-*.json')))+1).zfill(2)+'.json';(raw/name).write_text(json.dumps(data,ensure_ascii=False,indent=2)+'\n')
  event={'at':datetime.datetime.now(zoneinfo.ZoneInfo('Asia/Taipei')).isoformat(),'taskId':payload['taskId'],'observationApi':'project-task-detail','snapshot':'evidence/raw/'+name,**{k:data.get(k) for k in ['status','requirementsVersion','lifecycleRevision','stages','todos','issues','nextAction','questions']}}
  with (base/'evidence/timeline.jsonl').open('a') as f:f.write(json.dumps(event,ensure_ascii=False)+'\n')
  print(json.dumps(event,ensure_ascii=False),flush=True);previous=data
 if data.get('status')=='done':break
 if i<3:time.sleep(10)
else:print(json.dumps({'unchangedEnd':previous.get('status'),'requirementsVersion':previous.get('requirementsVersion'),'snapshots':len(list(raw.glob('task-*.json')))}),flush=True)

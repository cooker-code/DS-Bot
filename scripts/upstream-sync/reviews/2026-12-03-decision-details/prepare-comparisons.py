"""Convert existing reviewed evidence into explicit capability records; no adoption writes."""
import collections
import hashlib
import json
import re
import sys
from pathlib import Path
root=Path(__file__).resolve().parents[4]
sys.path.insert(0,str(root/'scripts/upstream-sync'))
from upstream_catalog.store import Store, plain
from upstream_catalog.source import database_path
folder=Path(__file__).parent
main=database_path(root).parents[2]
history=json.loads((root/'scripts/upstream-sync/reviews/2026-12-03-historical/pr-assessments.json').read_text())
reviewed={r['number']:r for r in history}
latest={r['number']:r for r in json.loads((root/'scripts/upstream-sync/reviews/2026-12-03/pr-assessments.json').read_text())}
latest.update(reviewed)
hashes=json.loads((root/'scripts/upstream-sync/reviews/2026-12-03-historical/local-baseline.json').read_text())['fileHashes']
unchanged=all((main/p).is_file() and hashlib.sha256((main/p).read_bytes()).hexdigest()==h for p,h in hashes.items())
if not unchanged:raise RuntimeError('Local source changed since the prior review; reassess rather than reuse evidence')
records=[]
with Store(database_path(root),readonly=True) as db:
 for raw in db.db.execute('SELECT * FROM prs ORDER BY number'):
  row=dict(raw);source=json.loads(row['upstream_json'] or '{}');old=reviewed.get(row['number'],{})
  evidence=old.get('local_evidence',[])
  assessment=latest.get(row['number'],{})
  local=plain(assessment.get('local_difference') or row['reason'] or '现有资料未充分核实本地对应实现')
  local=re.sub(r'^【[^】]*】','',local);local=re.sub(r'^【[^】]*】','',local)
  # A reviewed observation is stronger than a file-name overlap. Keep missing proof explicit.
  presence='unknown';basis='复用现有逐PR评估；尚不足以确认功能等价，不能把未采用解释为本地没有。'
  if row['number'] in (1298,1302,2016,2304):
   presence='absent';basis='上一批逐项源码核验确认目标能力未实现；相关基础模块仍保留，详见代码观察。'
  elif old.get('status')=='采用' and any(e.get('exists') for e in evidence):
   presence='equivalent';basis='上一批已采用实现逐项核对有代码证据；本轮校验该批686份本地源码指纹未变化，复用其验证范围与限制。'
  elif old and any(e.get('exists') for e in evidence) and not re.search(r'本地无|尚无|尚未|未有|不存在|没有|未接入|缺少',local):
   presence='related';basis='已有源码核验确认相关本地实现，仍有列明的上游差异；不表示整个PR已采用。'
  elif row['status']=='跳过' and re.search(r'范围排除|仅.*(?:app|App|Windows|Linux|Android|Docker|iOS)|独立(?:桌面|应用)|仅.*文档',row['reason'] or ''):
   presence='excluded';basis='既有范围评估确认不属于本地macOS DSH插件运行能力；保留来源供了解社区方向。'
  elif not old and re.search(r'本地已有|本地仍(?:有|保留)|本地[^。；]{0,45}同样|本地[^。；]{0,45}现有',local):
   candidates=[p for p in source.get('files',[]) if p.startswith('ds-bot/src/') and '/locales/' not in p and (main/p).is_file()]
   if candidates:
    presence='related';basis='现有逐PR评估明确记录本地相关能力，并再次核对涉及模块存在；等价性仍以差异和验证记录为界。'
    evidence=[{'path':p,'observation':'模块存在；功能对应关系来自现有逐PR评估：'+local[:650],'exists':True} for p in candidates[:3]]
  if row['number'] in (2039,2042):
   presence='related';local='本地已保留同一Bot的多个并行会话，以及手动新建/切换会话。上游PR删除这些能力，与本地用户决定相反。'
   basis='用户已明确保留，原采用状态与不需要选择不变；相关本地parts会话管理仍存在。'
   evidence=[{'path':'ds-bot/src/host/parts.js','observation':'本地会话段和并行会话管理保留；此处不是采用上游删除方案。','exists':(main/'ds-bot/src/host/parts.js').is_file()}]
  if row['number'] in (1678,1712,1914,1945):
   presence='excluded';basis='独立复核确认属于原生手机壳、Windows或独立App专用路径；共享文件存在不能证明本地插件已有该功能。'
  if row['number']==2102:
   presence='unknown';basis='本地缺少上游插件runtime/catalog/kill-list；现有browser-plugin与capabilities模块不能证明具备该目标能力。'
  upstream=old.get('source_evidence',{}).get('behavior') or assessment.get('purpose') or row['purpose'] or row['title']
  difference=plain(assessment.get('local_difference') or row['reason'] or '需补核对');difference=re.sub(r'【[^】]*】','',difference)
  records.append({'number':row['number'],'presence':presence,'local':local,'upstream':upstream,'difference':difference,'basis':basis,'evidence':evidence,'localSHA':row['local_sha'],'sourceSHA':source.get('sha'),'sourceAssessmentAt':row['analyzed_at']})
(folder/'comparison-assessments.json').write_text(json.dumps(records,ensure_ascii=False,indent=2))
print(json.dumps({'count':len(records),'presence':dict(collections.Counter(r['presence'] for r in records)),'previousSourceFingerprintsReused':len(hashes)},ensure_ascii=False))

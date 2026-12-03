"""Cache public GitHub PR discussions separately from local adoption decisions."""
import json
import re
import subprocess
from .store import CatalogError, REPO_ID, SOURCE_URL, now


def _read(endpoint, pages=False):
    command = ['gh','api',endpoint]
    if pages:command += ['--paginate','--slurp']
    try:result = subprocess.run(command,capture_output=True,text=True,timeout=90)
    except (OSError,subprocess.TimeoutExpired) as exc:raise CatalogError('GitHub讨论读取失败；原缓存保留，请检查gh登录和网络') from exc
    if result.returncode:raise CatalogError('GitHub讨论读取失败；原缓存保留，请检查gh权限、网络或限流')
    try:
        data = json.loads(result.stdout)
        if pages:
            if not isinstance(data,list) or any(not isinstance(page,list) for page in data):raise ValueError('Invalid pages')
            return [item for page in data for item in page]
        return data
    except (ValueError,TypeError) as exc:raise CatalogError('GitHub讨论响应不完整；原缓存保留') from exc


def cached(store, number):
    row = store.db.execute('SELECT url FROM prs WHERE repo_id=? AND number=?',(REPO_ID,number)).fetchone()
    if not row:raise CatalogError('PR not found')
    return store.meta(f'pr_discussion:{number}') or {'number':number,'url':row['url'],'complete':False,'entries':[]}


def refresh(store, number, force=False):
    old = cached(store,number)
    if old.get('complete') and not force:return old
    endpoint = f'repos/Fei-Craft/DS-Bot/pulls/{number}'
    pr = _read(endpoint)
    if not isinstance(pr,dict) or pr.get('number') != number or pr.get('html_url') != f'{SOURCE_URL}/pull/{number}' or pr.get('base',{}).get('repo',{}).get('id') != REPO_ID:raise CatalogError('GitHub讨论来源不匹配；原缓存保留')
    entries = []
    for kind,path in [('comment',f'repos/Fei-Craft/DS-Bot/issues/{number}/comments'),('review',endpoint+'/reviews'),('code',endpoint+'/comments')]:
        for item in _read(path+'?per_page=100',pages=True):
            if not isinstance(item,dict) or type(item.get('id')) is not int:raise CatalogError('GitHub讨论条目不完整；原缓存保留')
            url = item.get('html_url','')
            if not isinstance(url,str) or not url.startswith((f'{SOURCE_URL}/pull/{number}#',f'{SOURCE_URL}/issues/{number}#')):raise CatalogError('GitHub讨论条目来源不匹配')
            body = re.sub(r'https?://[^\s<>"()]*(?:token=|X-Amz-|signature=)[^\s<>"()]*','[附件地址省略，请从原PR查看]',item.get('body') or '',flags=re.I)
            entries.append({'key':kind+':'+str(item['id']),'kind':kind,'author':(item.get('user') or {}).get('login','已删除用户'),'body':body,'createdAt':item.get('submitted_at') or item.get('created_at'),'updatedAt':item.get('updated_at'),'state':item.get('state'),'path':item.get('path'),'line':item.get('line') or item.get('original_line'),'replyTo':item.get('in_reply_to_id'),'url':url})
    entries.sort(key=lambda item:(item['createdAt'] or '',item['key']))
    after = {'number':number,'url':pr['html_url'],'title':pr['title'],'body':re.sub(r'https?://[^\s<>"()]*(?:token=|X-Amz-|signature=)[^\s<>"()]*','[附件地址省略，请从原PR查看]',pr.get('body') or '',flags=re.I),'mergedAt':pr.get('merged_at'),'mergedBy':(pr.get('merged_by') or {}).get('login'),'sourceUpdatedAt':pr.get('updated_at'),'fetchedAt':now(),'complete':True,'entries':entries}
    # Network/pagination finishes before the write transaction; a failure keeps the old snapshot.
    with store.db:store.set_meta(f'pr_discussion:{number}',after)
    return after

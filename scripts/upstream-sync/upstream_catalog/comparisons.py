"""Persist evidence-backed local capability assessments without changing adoption."""
from .store import CatalogError, now

PRESENCE = {'equivalent':'已有相同能力','related':'已有相关能力，仍有差异','absent':'尚无同类能力','excluded':'本地不适用','unknown':'待核实'}


def get(store, number):
    item = store.meta(f'pr_comparison:{number}')
    return item or {'presence':'unknown','local':'现有采用记录不能单独证明功能等价，需核对本地实现。','upstream':'','difference':'','evidence':[]}


def annotate(store, number, values):
    if not isinstance(values,dict):raise CatalogError('同类功能评估必须为JSON对象')
    if not store.db.execute('SELECT 1 FROM prs WHERE number=?',(number,)).fetchone():raise CatalogError('PR not found')
    if values.get('presence') not in PRESENCE or any(not isinstance(values.get(k),str) or not values[k].strip() for k in ('local','upstream','difference','basis')):raise CatalogError('同类功能必须有分类、本地/上游实现、差异及判断依据')
    if not isinstance(values.get('evidence'),list):raise CatalogError('代码依据必须为数组')
    for evidence in values['evidence']:
        if not isinstance(evidence,dict) or not isinstance(evidence.get('path'),str) or not isinstance(evidence.get('observation'),str):raise CatalogError('代码依据需包含路径及观察结论')
    old = store.meta(f'pr_comparison:{number}') or {}
    if all(old.get(k)==v for k,v in values.items()):return old
    after = {**values,'reviewedAt':now()}
    with store.db:store.set_meta(f'pr_comparison:{number}',after)
    return after


def for_design(related):
    comparisons = [r.get('comparison',{}) for r in related]
    if any(c.get('presence') in ('equivalent','related') for c in comparisons):
        return {'presence':'related','local':'关联PR中已有本地相同或相关实现；设计整体是否完整具备，需逐项核对下方差异，不能仅凭部分PR已采用认定。'}
    if comparisons and all(c.get('presence')=='excluded' for c in comparisons):return {'presence':'excluded','local':'相关实现均属于本地排除范围。'}
    if comparisons and all(c.get('presence')=='absent' for c in comparisons):return {'presence':'absent','local':'已核对的关联PR均未发现本地同类能力；完整依据见各PR。'}
    return {'presence':'unknown','local':'设计整体的本地对应能力尚待核实；下方逐项列出已有评估与实现依据。'}

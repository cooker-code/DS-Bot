"""Design information must support adoption decisions without changing PR facts."""
import json
import sqlite3
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from upstream_catalog.store import Store, CatalogError, SCHEMA, REPO_ID
from upstream_catalog.source import sync, snapshot, coverage
from upstream_catalog import community

NOTE=dict(title='会话能力包',purpose='按当前会话装卸能力，减少无关工具开销',scenario='需要工具时加载能力包，换段后清理',limitations='管理能力只给Main，执行仍校验权限',upstream_stage='已实现',stage_evidence='固定实现PR与设计正文',local_notes='保留并行会话、项目卡与本地权限',scope='plugin')

class CommunityTests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory(prefix='ds-community-test-');self.addCleanup(self.tmp.cleanup)
        self.repo=Path(self.tmp.name)/'repo';self.repo.mkdir()
        self.git('init','-b','catalog-test');self.git('config','user.name','Test');self.git('config','user.email','test@example.invalid')
        self.git('remote','add','upstream','https://github.com/Fei-Craft/DS-Bot.git')
        (self.repo/'plugin.js').write_text('initial');self.git('add','.');self.git('commit','-m','Initial')
        self.base=self.git('rev-parse','HEAD');self.dbpath=Path(self.tmp.name)/'catalog.sqlite3';self.store=Store(self.dbpath);self.addCleanup(self.store.db.close)
        self.ledger=self.repo/'scripts/upstream-sync/upstream-changelog.md';self.ledger.parent.mkdir(parents=True);self.ledger.write_text('## 2026-11-26\n\n| [#1](https://example.invalid/1) | 采用 | 9 | 修复 | 已验证 | 原始证据 | 原通过条件 |\n| [#2](https://example.invalid/2) | 暂缓 | 7 | 设置 | 适配待完成 | 本地差异 | 完整适配 |\n')
        self.store.bootstrap(self.ledger,{},self.base,self.base,{})
        self.metadata=patch('upstream_catalog.source.github_metadata',side_effect=lambda ns:{n:{'createdAt':'2026-11-20T01:00:00Z','githubMergedAt':'2026-11-21T01:00:00Z','prTitle':f'PR {n}','prBody':''} for n in ns});self.metadata.start();self.addCleanup(self.metadata.stop)
    def git(self,*args):return subprocess.check_output(['git','-C',str(self.repo),*args],text=True,stderr=subprocess.DEVNULL).strip()
    def plan(self,path='docs/plans/feature.md',body='# 会话能力包\n\n## 为什么\n按需装卸工具。',number=9001):
        p=self.repo/path;p.parent.mkdir(parents=True,exist_ok=True);p.write_text(body)
        (self.repo/'ds-bot').mkdir(exist_ok=True);(self.repo/'ds-bot/tool.js').write_text(body)
        self.git('add','.');self.git('commit','-m',f'Merge pull request #{number} from fixture/design');return self.git('rev-parse','HEAD')
    def apply(self,sha,number=1,historical=False):
        bundle=community.prepare(self.store,self.repo,[(number,snapshot(self.repo,sha))],sha,historical)
        with self.store.db:return community.apply(self.store,bundle)

    def test_all_community_columns_have_bidirectional_sorting(self):
        with self.store.db:
            for identity,title,stage,date in [
                (1,'Alpha','已实现','2026-11-22T23:00:00-08:00'),
                (2,'beta','设计/计划','2026-11-23T06:30:00Z'),
                (3,'gamma','进行中','invalid'),
                (4,'delta','待核实',''),
            ]:
                self.store.db.execute('INSERT INTO designs(id,repo_id,path,title,purpose,kind,document_state,blob_sha,source_sha,changed_at,synced_at,upstream_stage,needs_review) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)',(identity,REPO_ID,f'docs/plans/{identity}.md',title,'排序测试','design','active',self.base,self.base,date,'2026-11-26',stage,0))
            for number,identity in [(1,1),(2,2),(1,3),(2,3)]:
                self.store.db.execute('INSERT INTO pr_designs VALUES(?,?,?,?,?,?,?,?,?)',(REPO_ID,number,identity,'implementation','M','docs/plans/feature.md',None,self.base,self.base))
        expected = {
            'title':([1,2,4,3],[3,4,2,1]),
            'stage':([1,3,2,4],[4,2,3,1]),
            'status':([1,3,2,4],[2,3,1,4]),
            'weight':([4,2,1,3],[1,3,2,4]),
            'changed':([2,1,3,4],[1,2,3,4]),
        }
        before = self.store.stats()
        for column,orders in expected.items():
            for direction,identities in zip(('asc','desc'),orders):
                with self.subTest(column=column,direction=direction):
                    args = dict(kind='design',sort=column,direction=direction)
                    self.assertEqual([r['id'] for r in community.list_entries(self.store,args)['rows']],identities)
                    self.assertEqual(community.list_entries(self.store,{**args,'limit':'1','offset':'1'})['rows'][0]['id'],identities[1])
        self.assertEqual(community.list_entries(self.store,{'kind':'design','status':'暂缓','sort':'title','direction':'desc'})['total'],2)
        self.assertEqual(self.store.stats(),before)
        for args in ({'sort':'unknown'},{'sort':'title','direction':'invalid'}):
            with self.assertRaises(CatalogError):community.list_entries(self.store,args)

    def test_community_sort_covers_more_than_one_page_and_keeps_ties_stable(self):
        records = {str(i):dict(sha=str(i),purpose=f'变更 {i:03}',weight=(i%10)+1,reviewed=True,mergedAt='2026-11-26T00:00:00Z') for i in range(55)}
        with self.store.db:self.store.set_meta('direct_commits',records)
        args = dict(kind='commit',q='变更',sort='title',direction='desc',limit='50')
        first = community.list_entries(self.store,args)
        second = community.list_entries(self.store,{**args,'offset':'50'})
        self.assertEqual(first['total'],55)
        self.assertEqual([r['sha'] for r in first['rows']+second['rows']],[str(i) for i in reversed(range(55))])
        ties = {**args,'sort':'changed'}
        self.assertEqual(community.list_entries(self.store,ties),community.list_entries(self.store,ties))
    def test_capture_all_sources_before_analysis_and_preserve_choices(self):
        first=self.plan()
        self.git('commit','--allow-empty','-m','修正无 PR 的直接提交')
        end=self.git('rev-parse','HEAD')
        self.store.preference(2,0,'用户不需要',0)
        before=self.store.detail(2)
        with self.store.db:self.store.set_meta('upstream_check',{'tip':end,'tipAt':'2026-11-29T01:00:00Z','checkedAt':'2026-11-29T02:00:00Z'})
        self.assertEqual(coverage(self.store,self.repo)['uncapturedCommits'],2)
        result=sync(self.store,self.repo,end)
        self.assertTrue(result['sourceCaptured']);self.assertFalse(result['checkpointAdvanced'])
        state=coverage(self.store,self.repo)
        self.assertEqual(state['uncapturedCommits'],0)
        self.assertEqual(state['unseenPRs'],1)
        self.assertEqual(state['capturedTip'],end)
        self.assertTrue(state['captureVerified']);self.assertEqual(state['pendingDirectCommits'],1)
        self.assertGreater(state['pendingAnalysis'],0);self.assertEqual(state['pendingDesigns'],1)
        self.assertEqual(self.store.stats()['source']['checkpoint_sha'],self.base)
        self.assertEqual(self.store.detail(2)['wanted'],before['wanted'])
        self.assertEqual(self.store.detail(2)['choice_reason'],before['choice_reason'])
        self.assertEqual(self.store.list({'sort':'merged'})['rows'][0]['number'],9001)
        self.assertIn('按需装卸工具',community.design_detail(self.store,result['pendingDesigns'][0])['body'])
        self.assertEqual(community.list_entries(self.store,{'kind':'commit'})['rows'][0]['sha'],end)
        captured=self.store.meta('upstream_capture');synced=self.store.detail(9001)['synced_at']
        runs=self.store.db.execute('SELECT count(*) FROM sync_runs').fetchone()[0]
        events=self.store.db.execute('SELECT count(*) FROM events').fetchone()[0]
        with patch('upstream_catalog.source.github_metadata',return_value={}) as fetch:
            sync(self.store,self.repo,end)
            self.assertEqual(fetch.call_args.args[0],[])
        self.assertEqual(self.store.meta('upstream_capture'),captured)
        self.assertEqual(self.store.detail(9001)['synced_at'],synced)
        self.assertEqual(self.store.db.execute('SELECT count(*) FROM sync_runs').fetchone()[0],runs)
        self.assertEqual(self.store.db.execute('SELECT count(*) FROM events').fetchone()[0],events)
        self.git('commit','--allow-empty','-m','Merge pull request #9002 from fixture/new')
        newer=self.git('rev-parse','HEAD')
        with self.store.db:self.store.set_meta('upstream_check',{'tip':newer,'checkedAt':'2026-11-29T03:00:00Z'})
        self.assertEqual(coverage(self.store,self.repo)['uncapturedPRs'],1)
        self.assertEqual(coverage(self.store,self.repo)['capturedTip'],end)

    def test_cached_pr_keys_without_matching_capture_marker_are_unverified(self):
        end=self.plan()
        with self.store.db:self.store.set_meta('upstream_check',{'tip':end,'checkedAt':'2026-11-29T02:00:00Z'})
        sync(self.store,self.repo,end)
        self.assertTrue(coverage(self.store,self.repo)['captureVerified'])
        for capture in ({},{'tip':self.base}):
            with self.store.db:self.store.set_meta('upstream_capture',capture)
            state=coverage(self.store,self.repo)
            self.assertEqual(state['uncapturedCommits'],0)
            self.assertFalse(state['captureVerified'])

    def test_legacy_cached_dates_do_not_prevent_pr_body_backfill(self):
        end=self.plan();sync(self.store,self.repo,end)
        item=json.loads(self.store.detail(9001)['upstream_json'])
        created=item['createdAt'];item.pop('prBody');item.pop('prTitle')
        with self.store.db:
            self.store.db.execute('UPDATE prs SET upstream_json=? WHERE number=9001',(json.dumps(item),))
            self.store.set_meta('upstream_capture',{})
        with patch('upstream_catalog.source.github_metadata',return_value={9001:{'createdAt':created,'githubMergedAt':'2026-11-21T01:00:00Z','prTitle':'完整标题','prBody':'完整 PR 功能说明'}}) as fetch:
            sync(self.store,self.repo,end)
            self.assertEqual(fetch.call_args.args[0],[9001])
        restored=json.loads(self.store.detail(9001)['upstream_json'])
        self.assertEqual(restored['prBody'],'完整 PR 功能说明')
        self.assertEqual(restored['createdAt'],created)
        self.assertEqual(self.store.meta('upstream_capture')['tip'],end)

    def test_no_new_commits_still_repairs_legacy_pr_body_before_capture(self):
        end=self.plan();sync(self.store,self.repo,end)
        item=json.loads(self.store.detail(9001)['upstream_json']);item.pop('prTitle');item.pop('prBody')
        with self.store.db:
            self.store.db.execute('UPDATE prs SET upstream_json=? WHERE number=9001',(json.dumps(item),))
            self.store.db.execute('UPDATE sources SET checkpoint_sha=?',(end,))
            self.store.set_meta('upstream_capture',{})
            self.store.set_meta('upstream_check',{'tip':end,'checkedAt':'2026-11-29T02:00:00Z'})
        self.assertFalse(coverage(self.store,self.repo)['captureVerified'])
        result=sync(self.store,self.repo,end)
        self.assertEqual(result['commitsExamined'],0)
        self.assertIn(9001,result['metadataUpdatedPRs'])
        self.assertIn('prBody',json.loads(self.store.detail(9001)['upstream_json']))
        self.assertTrue(coverage(self.store,self.repo)['captureVerified'])

    def test_design_versions_repeat_and_local_decisions_remain_separate(self):
        sha=self.plan();result=self.apply(sha);identity=result['changedDesigns'][0]
        self.assertEqual(result['pendingDesigns'],[identity])
        with self.assertRaises(CatalogError):community.annotate(self.store,identity,{'title':'只改标题'})
        community.annotate(self.store,identity,NOTE)
        first=community.design_detail(self.store,identity);self.assertEqual(first['counts']['采用'],1)
        self.assertIn('blob/',first['url']);self.assertIn('按需装卸工具',first['body'])
        self.store.preference(1,0,'用户不需要',0)
        self.assertEqual(self.apply(sha)['changedDesigns'],[])
        self.assertEqual(self.store.db.execute('SELECT count(*) FROM design_versions').fetchone()[0],1)
        self.assertEqual(community.design_detail(self.store,identity)['synced_at'],first['synced_at'])
        self.assertEqual(self.store.detail(1)['wanted'],0);self.assertEqual(self.store.detail(1)['status'],'采用')
        self.assertTrue(self.store.detail(1)['designs'][0]['pr_body'])
    def test_incremental_checkpoint_waits_for_pr_and_design_explanations(self):
        end=self.plan();result=sync(self.store,self.repo,end);identity=result['pendingDesigns'][0]
        self.assertFalse(result['checkpointAdvanced']);self.assertEqual(self.store.stats()['source']['checkpoint_sha'],self.base)
        self.store.annotate(9001,dict(purpose='按需工具',scenario='加载工具',effect='减少开销',reason='适配待完成',solution='保留权限后验证',status='暂缓'),end)
        self.assertFalse(sync(self.store,self.repo,end)['checkpointAdvanced'])
        community.annotate(self.store,identity,NOTE)
        self.assertTrue(sync(self.store,self.repo,end)['checkpointAdvanced'])
        self.assertEqual(sync(self.store,self.repo,end)['commitsExamined'],0)
    def test_design_failure_rolls_back_pr_source_and_document(self):
        end=self.plan();original=community.apply
        def fail(*args):original(*args);raise RuntimeError('controlled design failure')
        with patch('upstream_catalog.community.apply',side_effect=fail):
            with self.assertRaises(RuntimeError):sync(self.store,self.repo,end)
        self.assertEqual(self.store.db.execute('SELECT count(*) FROM designs').fetchone()[0],0)
        self.assertIsNone(self.store.meta('upstream_capture'))
        self.assertEqual(self.store.stats()['total'],2);self.assertEqual(self.store.stats()['source']['checkpoint_sha'],self.base)
    def test_rename_delete_and_source_changes_preserve_identity(self):
        sha=self.plan();identity=self.apply(sha)['changedDesigns'][0];community.annotate(self.store,identity,NOTE)
        self.git('mv','docs/plans/feature.md','docs/plans/renamed.md');self.git('commit','-m','Rename design')
        renamed=self.git('rev-parse','HEAD');self.apply(renamed,2)
        row=community.design_detail(self.store,identity);self.assertEqual(row['path'],'docs/plans/renamed.md');self.assertEqual(row['effective_stage'],'待核实')
        p=self.repo/'docs/plans/renamed.md';p.write_text('# 新能力包\n新增行为');self.git('add','.');self.git('commit','-m','Change design');self.apply(self.git('rev-parse','HEAD'),2)
        self.assertEqual(self.store.db.execute('SELECT count(*) FROM designs').fetchone()[0],1)
        self.assertEqual(self.store.db.execute('SELECT count(*) FROM design_versions').fetchone()[0],2)
        self.git('rm','docs/plans/renamed.md');self.git('commit','-m','Remove design');self.apply(self.git('rev-parse','HEAD'),2)
        self.assertEqual(community.design_detail(self.store,identity)['document_state'],'deleted')
        self.assertIn('新增行为',community.design_detail(self.store,identity)['body'])
    def test_index_is_not_a_feature_and_doc_only_change_is_not_adoption(self):
        sha=self.plan(path='docs/plans/README.md',body='# 设计目录');result=self.apply(sha)
        self.assertEqual(result['pendingDesigns'],[]);self.assertEqual(community.list_entries(self.store,{'kind':'design'})['total'],0)
        self.assertTrue(any(r['key']=='pr:1' for r in community.list_entries(self.store,{'kind':'pr'})['rows']))
        path=self.repo/'docs/plans/doc-only.md';path.write_text('# 群目标\n调整说明');self.git('add','.');self.git('commit','-m','Docs only')
        identity=self.apply(self.git('rev-parse','HEAD'),2)['changedDesigns'][0]
        self.assertEqual(sum(community.design_detail(self.store,identity)['counts'].values()),0)
        self.assertEqual(community.design_detail(self.store,identity)['designChanges'][0]['status'],'暂缓')
    def test_historical_hydration_is_repeatable(self):
        first=self.plan();p=self.repo/'docs/plans/feature.md';p.write_text('# 能力包\n新版');self.git('add','.');self.git('commit','-m','Docs update');end=self.git('rev-parse','HEAD')
        items=[(1,snapshot(self.repo,first)),(2,snapshot(self.repo,end))]
        with self.store.db:result=community.apply(self.store,community.prepare(self.store,self.repo,items,end,True))
        before=[tuple(r) for r in self.store.db.execute('SELECT * FROM designs')]
        bundle=community.prepare(self.store,self.repo,items,end,True);self.assertEqual(bundle['documents'],[])
        with self.store.db:self.assertEqual(community.apply(self.store,bundle)['changedDesigns'],[])
        self.assertEqual([tuple(r) for r in self.store.db.execute('SELECT * FROM designs')],before)
    def test_unchanged_blob_rename_keeps_every_fixed_source_link_valid(self):
        from urllib.parse import unquote
        first=self.plan();self.git('mv','docs/plans/feature.md','docs/plans/renamed.md');self.git('commit','-m','Rename unchanged design');end=self.git('rev-parse','HEAD')
        items=[(1,snapshot(self.repo,first)),(2,snapshot(self.repo,end))]
        with self.store.db:community.apply(self.store,community.prepare(self.store,self.repo,items,end,True))
        identity=self.store.db.execute('SELECT id FROM designs').fetchone()[0]
        current=community.design_detail(self.store,identity)
        links=[current['url']]+[r['pr_url'] for n in (1,2) for r in community.for_pr(self.store,n)]
        for url in links:
            sha,path=unquote(url.split('/blob/',1)[1]).split('/',1)
            self.assertEqual(self.git('rev-parse',sha+':'+path),current['blob_sha'])
        self.assertEqual(self.store.db.execute('SELECT count(*) FROM designs').fetchone()[0],1)

    def test_direct_design_commit_waits_for_both_reviews(self):
        path=self.repo/'docs/plans/direct.md';path.parent.mkdir(parents=True);path.write_text('# 新功能设计\n直接提交说明')
        self.git('add','.');self.git('commit','-m','Add a direct design change');end=self.git('rev-parse','HEAD')
        result=sync(self.store,self.repo,end);identity=result['pendingDesigns'][0]
        self.assertFalse(result['checkpointAdvanced']);self.assertEqual(result['directCommits'],[end])
        records=self.store.meta('direct_commits');records[end].update(reviewed=True,status='暂缓',purpose='新增设计',reason='待本地适配',solution='保持原逻辑并评估')
        with self.store.db:self.store.set_meta('direct_commits',records)
        self.assertFalse(sync(self.store,self.repo,end)['checkpointAdvanced'])
        community.annotate(self.store,identity,{**NOTE,'upstream_stage':'设计/计划','stage_evidence':'仅设计提交，尚无实现PR'})
        self.assertTrue(sync(self.store,self.repo,end)['checkpointAdvanced'])
        self.assertEqual(community.design_detail(self.store,identity)['relatedPRs'],[])
    def test_failed_schema_upgrade_rolls_back_without_changing_v1_data(self):
        target=Path(self.tmp.name)/'failed-v1.sqlite3';self.store.backup(target)
        raw=sqlite3.connect(target)
        try:raw.executescript('DROP TABLE pr_designs;DROP TABLE design_versions;DROP TABLE designs;PRAGMA user_version=1;')
        finally:raw.close()
        original=Path.read_text
        def read(path,*args,**kwargs):return 'CREATE TABLE broken(;' if path.name=='community-schema.sql' else original(path,*args,**kwargs)
        with patch('upstream_catalog.store.Path.read_text',read):
            with self.assertRaises(CatalogError):Store(target)
        raw=sqlite3.connect(target)
        try:
            self.assertEqual(raw.execute('PRAGMA user_version').fetchone()[0],1)
            self.assertEqual(raw.execute('SELECT count(*) FROM prs').fetchone()[0],2)
            self.assertEqual(raw.execute("SELECT count(*) FROM sqlite_master WHERE name='broken'").fetchone()[0],0)
        finally:raw.close()

    def test_schema_v1_upgrade_preserves_existing_rows_and_choices(self):
        self.store.preference(1,0,'保留选择',0);target=Path(self.tmp.name)/'v1.sqlite3';self.store.backup(target)
        raw=sqlite3.connect(target)
        try:raw.executescript('DROP TABLE pr_designs;DROP TABLE design_versions;DROP TABLE designs;PRAGMA user_version=1;')
        finally:raw.close()
        with Store(target) as migrated:
            self.assertEqual(migrated.stats()['schemaVersion'],2);self.assertEqual(migrated.stats()['total'],2)
            self.assertEqual(migrated.detail(1)['choice_reason'],'保留选择');self.assertEqual(migrated.db.execute('PRAGMA integrity_check').fetchone()[0],'ok')
        with Store(target,readonly=True) as reopened:self.assertEqual(reopened.detail(1)['wanted'],0)

if __name__=='__main__':unittest.main()

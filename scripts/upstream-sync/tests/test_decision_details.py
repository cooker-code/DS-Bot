"""Discussion capture and local capability facts must preserve adoption and choices."""
import json
import unittest
from unittest.mock import patch
from types import SimpleNamespace
import test_upstream_catalog as fixtures
from upstream_catalog import comparisons, discussions, community
from upstream_catalog.store import CatalogError, REPO_ID, SOURCE_URL


class DecisionTests(unittest.TestCase):
    setUp = fixtures.CatalogTests.setUp
    tearDown = fixtures.CatalogTests.tearDown
    run_git = fixtures.CatalogTests.run_git

    def pr(self):return dict(number=1,title='PR',body='original body',html_url=SOURCE_URL+'/pull/1',base={'repo':{'id':REPO_ID}},merged_at='2026-11-25T00:00:00Z',updated_at='2026-11-26T00:00:00Z')
    def comment(self,identity=1):return dict(id=identity,html_url=SOURCE_URL+'/pull/1#issuecomment-'+str(identity),body='原文 <script>text only</script>',created_at='2026-11-26T00:00:00Z',user={'login':'reviewer'})

    def test_complete_discussions_keep_all_types_and_skip_repeat_network_reads(self):
        before=self.store.detail(1)
        with patch.object(discussions,'_read',side_effect=[self.pr(),[self.comment(1)],[{**self.comment(2),'state':'APPROVED','submitted_at':'2026-11-26T01:00:00Z'}],[{**self.comment(3),'created_at':'2026-11-26T00:01:00Z','path':'ds-bot/tool.js','line':12,'in_reply_to_id':1}]]) as fetch:
            result=discussions.refresh(self.store,1)
            self.assertEqual(fetch.call_count,4)
        self.assertTrue(result['complete']);self.assertEqual(len(result['entries']),3)
        self.assertEqual([e['kind'] for e in result['entries']],['comment','code','review'])
        self.assertEqual(result['entries'][1]['replyTo'],1)
        with patch.object(discussions,'_read') as fetch:
            self.assertEqual(discussions.refresh(self.store,1),result);fetch.assert_not_called()
        after=self.store.detail(1)
        for field in ['status','wanted','revision','choice_revision','updated_at','pr_merged_at','synced_at']:self.assertEqual(after[field],before[field])

    def test_empty_complete_is_different_from_missing_and_failure_keeps_old_cache(self):
        self.assertFalse(discussions.cached(self.store,1)['complete'])
        with patch.object(discussions,'_read',side_effect=[self.pr(),[],[],[]]):old=discussions.refresh(self.store,1)
        self.assertTrue(old['complete']);self.assertEqual(old['entries'],[])
        with patch.object(discussions,'_read',side_effect=[self.pr(),[],CatalogError('network unavailable')]):
            with self.assertRaises(CatalogError):discussions.refresh(self.store,1,True)
        self.assertEqual(discussions.cached(self.store,1),old)

    def test_discussion_identity_is_validated_before_writing(self):
        for pr in [{**self.pr(),'base':{'repo':{'id':0}}},{**self.pr(),'number':2}]:
            with patch.object(discussions,'_read',return_value=pr):
                with self.assertRaises(CatalogError):discussions.refresh(self.store,1)
        with patch.object(discussions,'_read',side_effect=[self.pr(),[{**self.comment(),'html_url':'https://example.invalid/'}]]):
            with self.assertRaises(CatalogError):discussions.refresh(self.store,1)
        self.assertFalse(discussions.cached(self.store,1)['complete'])

    def test_every_rest_connection_is_paginated_and_all_pages_are_kept(self):
        pages=[[self.comment(1)],[self.comment(2)]]
        with patch.object(discussions.subprocess,'run',return_value=SimpleNamespace(returncode=0,stdout=json.dumps(pages))) as command:
            result=discussions._read('repos/Fei-Craft/DS-Bot/issues/1/comments?per_page=100',pages=True)
            self.assertEqual([c['id'] for c in result],[1,2])
            self.assertIn('--paginate',command.call_args.args[0]);self.assertIn('--slurp',command.call_args.args[0])

    def test_comparison_is_independent_from_adoption_and_repeat_is_idempotent(self):
        self.store.preference(2,0,'保留',0)
        before=self.store.detail(2)
        note={'presence':'related','local':'本地单工作目录','upstream':'额外多个目录','difference':'缺少extraDirs解析与审批','basis':'核对源码','evidence':[{'path':'ds-bot/src/host/folders.js','observation':'现有单目录解析'}]}
        result=comparisons.annotate(self.store,2,note)
        self.assertEqual(comparisons.annotate(self.store,2,note),result)
        after=self.store.detail(2)
        self.assertEqual(after['comparison']['presence'],'related')
        for field in ['status','wanted','choice_reason','choice_revision','updated_at','revision']:self.assertEqual(after[field],before[field])
        self.assertEqual(self.store.list({'sort':'local'})['rows'][0]['number'],2)
        self.assertEqual(self.store.list({'sort':'difference'})['rows'][0]['number'],2)

    def test_design_does_not_infer_complete_adoption_from_one_merged_pr(self):
        related=[{'comparison':{'presence':'equivalent'},'status':'采用'}]
        self.assertEqual(comparisons.for_design(related)['presence'],'related')
        self.assertEqual(comparisons.for_design([])['presence'],'unknown')

    def test_invalid_or_unreviewed_comparison_is_not_silently_accepted(self):
        with self.assertRaises(CatalogError):comparisons.annotate(self.store,1,{'presence':'equivalent'})
        with self.assertRaises(CatalogError):comparisons.annotate(self.store,999,{})

    def test_discussion_http_cache_origin_and_dev_guard(self):
        host=fixtures.server(self.repo,self.path,0)
        thread=fixtures.threading.Thread(target=host.serve_forever);thread.start()
        origin=f'http://127.0.0.1:{host.server_port}'
        def call(path,body=None,origin_header=None):
            headers={} if body is None else {'Content-Type':'application/json'}
            if origin_header:headers['Origin']=origin_header
            req=fixtures.urllib.request.Request(origin+path,data=None if body is None else json.dumps(body).encode(),headers=headers)
            with fixtures.urllib.request.urlopen(req,timeout=5) as response:return json.load(response)
        try:
            self.assertFalse(call('/api/discussion/1')['complete'])
            with self.assertRaises(fixtures.urllib.error.HTTPError) as error:call('/api/discussion',{'number':1})
            self.assertEqual(error.exception.code,403);error.exception.close()
            with patch.object(discussions,'_read',side_effect=[self.pr(),[],[],[]]):self.assertTrue(call('/api/discussion',{'number':1},origin)['complete'])
            self.assertTrue(call('/api/discussion/1')['complete'])
            self.run_git('switch','-c','dev')
            with patch.object(discussions,'_read') as fetch:
                with self.assertRaises(fixtures.urllib.error.HTTPError) as error:call('/api/discussion',{'number':1,'refresh':True},origin)
                self.assertEqual(error.exception.code,400);error.exception.close();fetch.assert_not_called()
        finally:
            host.shutdown();host.server_close();thread.join(5);self.assertFalse(thread.is_alive())

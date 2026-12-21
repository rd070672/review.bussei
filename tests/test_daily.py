"""Offline integration tests. A temporary local bare repository is the only remote."""
import os
import sqlite3
from pathlib import Path
import json
import sys
import tempfile
import unittest
from datetime import datetime, timedelta
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]/'scripts'))
import catalog
import collect
import feature
import daily
import diagrams
import publish
import paper_rights as rights
import update_articles

NOW = datetime(2026, 12, 14, 10, 55, tzinfo=daily.JST)
# Isolate the existing single-draft and repair tests from the extra visual passes.
SETTINGS = dict(daily.read_settings(), visual_review=False, auto_limit=1)
TOPIC = dict(title_ja='磁性薄膜の緩和過程',slug='magnetic-thin-film-relaxation',summary_ja='日本語の要約',
             method='薄膜を測定',results='緩和時間を求めた',interpretation='今後の課題')
ITEM = dict(arxiv_id='2612.00345',doi='10.1234/new',title='a <b> {{bad}}',
            abstract='Test',authors=['a','b'],category='cond-mat',journal='',
            submitted_at='2026-12-12T20:00:00Z')


OVERVIEW = """光で磁性薄膜の変化を調べる
試料に光を当て、反射した光から磁化の変化を調べる。上向きの矢印は磁化の向きを表す。
layer gray 160 326 620 54
layer blue 160 266 620 58
wave orange 146 82 447 249
arrow orange 439 245 460 255
wave orange 484 251 785 82
arrow orange 778 86 810 68
cloud orange 472 265 75 18
arrow navy 238 295 238 195
arrow navy 320 295 320 195
arrow navy 620 295 620 195
arrow navy 702 295 702 195
label 146 46 入射光
label 790 36 反射光
label 130 176 磁化
line gray 165 186 227 220
label 470 302 磁性薄膜
label 470 360 基板"""

INNOVATION = """界面に接するスピンの傾きを比較
界面近くのスピンがそろう場合と傾く場合を比較する。矢印はスピンの向きを示し、傾きは仮説を表す。
layer gray 70 302 320 44
layer gray 560 302 320 44
dash gray 480 40 480 405
line gray 115 252 345 252
line gray 605 252 835 252
atom blue 115 252 24
atom blue 230 252 24
atom blue 345 252 24
atom blue 605 252 24
atom orange 720 252 24
atom blue 835 252 24
arrow navy 115 225 115 125
arrow navy 230 225 230 125
arrow navy 345 225 345 125
arrow navy 605 225 605 125
arrow orange 734 228 788 144
arrow navy 835 225 835 125
dash gray 720 222 720 126
curve orange 720 164 731 164 742 167 752 174
label 230 60 そろった状態
label 720 60 界面での傾き
label 230 388 基板
label 720 388 基板"""

SUPPLEMENT = """電子の分布と原子の位置
着色した領域は電子の広がりを模式的に表す。
cloud blue 350 210 180 90
cloud orange 610 210 180 90
atom blue 350 210 20
atom orange 610 210 20
label 480 60 電子の広がり
label 350 370 原子位置
line gray 350 242 350 330"""

MECHANISM = """二つの磁気モーメントの向き
隣り合ったサイトでモーメントが反対を向く例を示す。
line navy 300 218 650 218
atom teal 300 218 28
atom orange 650 218 28
arrow teal 300 182 300 72
arrow orange 650 254 650 364
label 300 300 上向き
label 650 135 下向き"""


def feature_input(*,change=None):
    related = {f'2601.0000{i}':dict(ITEM,arxiv_id=f'2601.0000{i}',doi=None) for i in range(5)}
    a = dict(TOPIC,authors='原著者（研究所）',tags='物性、磁性',
             references='\n'.join(k+'|先行研究' for k in related),
             figure1=OVERVIEW,figure2=INNOVATION,figure3='',figure4='',
             glossary='\n'.join(f'専門用語{i}|説明' for i in range(10)),
             conclusion='研究結果\n\n限界\n\n今後')
    for i in range(1,8):
        a['section'+str(i)] = str(i)+{1:'図1の光の経路に注目する。',4:'図2の界面でスピンが傾く。'}.get(i,'')+('磁性体の実験結果を論じる。'*85)
    a['section5']+=''.join(f'[条件{i}の実験](arXiv:{k})で磁化を測定した。' for i,k in enumerate(related))
    if change:
        a.update(change)
    return a,related


def sample_article(item, settings, day, *, change=None, **kwargs):
    a,related = feature_input(change=change)
    content,svgs,refs=feature.render(day,item,a,related,collect.literal)
    return dict(a,content=content,svgs=svgs,related=refs)


class DailyTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)/'working'
        self.root.mkdir()
        self.db = catalog.connect(self.root/'data'/'arxiv.sqlite3')
        self.addCleanup(self.db.close)
        self._start(patch.object(daily,'now',return_value=NOW))
        self._start(patch.object(publish,'ROOT',self.root))
        self._start(patch.object(publish,'ORIGIN',(Path(tmp.name)/'bare.git').as_posix()))
        self._start(patch.dict(os.environ, GIT_CONFIG_GLOBAL=os.devnull, GIT_CONFIG_NOSYSTEM='1'))

    def _start(self, patcher):
        self.addCleanup(patcher.stop)
        return patcher.start()

    def init_git(self):
        g = publish.git
        g('init','-q','-b','main')
        g('init','-q','--bare',publish.ORIGIN)
        g('config','user.name','rd070672')
        g('config','user.email','53816929+rd070672@users.noreply.github.com')
        g('config','core.autocrlf','true')
        g('remote','add','origin',publish.ORIGIN)
        for name,text in [(publish.HOME,'## トピック記事\n\n'),(publish.SIDEBAR,'    sidebar: [\n    ]\n')]:
            p = self.root/name
            p.parent.mkdir(exist_ok=True)
            p.write_text(text,encoding='utf8')
        g('add',publish.HOME,publish.SIDEBAR)
        g('commit','-qm','initial')
        g('push','-q','origin','main')

    def test_migration(self):
        f = self.root/'src/test/reported_papers.csv'
        f.parent.mkdir(parents=True)
        f.write_text('arXiv ID,title,first author,category,date reported,output file name\n'
                     '2603.0535,A Shift-Invariant Deep Learning Framework,S,,2026/3/8,a.md\n'
                     '2603.05350v2,"A, B",M,,2026-03-09,b.md\n'
                     'unknown,Foo,W,,2026-01-01,c.md\n', encoding='utf-8-sig')
        for _ in range(2):
            catalog.migrate(self.db,self.root)
        self.assertEqual(self.db.execute('select count(*) from papers').fetchone()[0],1)
        self.assertEqual(self.db.execute('select count(*) from mentions').fetchone()[0],3)
        self.assertEqual(self.db.execute('select count(*) from needs_review').fetchone()[0],1)

    def test_optional_journal(self):
        record = {'message': {'DOI':'10.1234/Test', 'type':'journal-article', 'container-title':['A &amp; B']}}
        with patch.object(feature,'fetch',return_value=json.dumps(record).encode()) as request:
            self.assertEqual(feature.lookup_journal('10.48550/arXiv.2612.00345',{}),'')
            request.assert_not_called()
            self.assertEqual(feature.lookup_journal('10.1234/test',{}),'A & B')
            self.assertEqual(feature.lookup_journal('10.1234/other',{}),'')
        with patch.object(feature,'fetch',side_effect=OSError()):
            self.assertEqual(feature.lookup_journal('10.1234/test',{}),'')
        self.assertEqual(feature.journal_name(' 情報なし '),'')

    def test_versioned_rights(self):
        raw = b'''<meta name="citation_arxiv_id" content="2612.00345">
          <meta name="citation_doi" content="10.1234/journal">
          <strong>[v1]</strong><strong>[v2]</strong>
          <a class="has_license" href="http://creativecommons.org/licenses/by/4.0/">license</a>'''
        source = rights.read_abstract(raw, ITEM['arxiv_id'])
        self.assertTrue(rights.reusable(source['license']))
        meta = rights.metadata(ITEM['arxiv_id'], source)
        self.assertIn('10.48550/arXiv.2612.00345)',meta)
        self.assertIn('10.1234/journal',meta)
        self.assertEqual(source['version'],'2612.00345v2')
        self.assertIn('- DOI：[10.48550/arXiv.2612.00345]',meta)
        self.assertIn('- DOI（掲載誌）：[10.1234/journal]',meta)
        self.assertIn('- ライセンス：[CC BY 4.0]',meta)
        self.assertNotIn('ライセンス（',meta)
        with self.assertRaises(ValueError):
            rights.read_abstract(raw,'2612.99999')
        self.db.execute("INSERT INTO articles VALUES ('example','article','2026-12-16',NULL,'existing')")
        catalog.record_references(self.db,'example',meta)
        self.assertEqual(self.db.execute('SELECT count(*) FROM papers').fetchone()[0],2)
        for url in (rights.DISTRIBUTION,'','https://creativecommons.org/licenses/by-nc-nd/4.0/',
                    'https://example.com/licenses/by/4.0/'):
            self.assertIsNone(rights.capture(b'',dict(license=url,authors=['A'])))
        self.assertTrue(rights.EXCLUSION.search('Figure 1: phase transition (figure from [17])'))

    def test_visual_review(self):
        settings = daily.read_settings()
        self.assertTrue(settings['visual_review'])
        valid,pool = feature_input()
        revised = OVERVIEW.replace('磁化','磁化方向')
        answers = [dict(figure_plan='側面図で光路を比較'), valid,
                   dict(figure1=revised,figure2='',title_ja='変更禁止')]
        with patch.object(feature,'research',return_value=('資料',pool,{})), \
                patch.object(collect,'ask_codex',side_effect=answers) as writer, \
                patch.object(collect.figure_review,'previews',return_value=[b'1',b'2']) as preview, \
                patch.object(collect,'check_topic') as check:
            article = collect.generate(ITEM,settings,'2026-12-14')
        plan,draw,review = writer.call_args_list
        self.assertIn('Visualize',plan.args[1])
        self.assertIn('側面図で光路を比較',draw.args[1])
        self.assertIn('全図を論文の事実から独自に作図',draw.args[1])
        self.assertEqual(review.kwargs['images'],[b'1',b'2'])
        self.assertEqual(review.args[2],['figure1','figure2'])
        self.assertEqual(review.args[3],900)
        self.assertEqual(check.call_count,2)
        self.assertEqual(preview.call_count,2)
        self.assertIn('磁化方向',article['svgs'][0])
        self.assertEqual(article['title_ja'],TOPIC['title_ja'])

    def test_plan_timeout_then_resume_after_writing_timeout(self):
        settings = dict(SETTINGS,visual_review=True)
        valid,pool=feature_input()
        timeout = collect.subprocess.TimeoutExpired(['codex','exec'],900)
        answers = [timeout,dict(figure_plan='保存する構図案'),timeout,
                   valid,dict(figure1='',figure2='')]
        with patch.object(collect,'recent',return_value=[ITEM]) as search, \
                patch.object(feature,'research',return_value=('資料',pool,{})) as research, \
                patch.object(collect,'ask_codex',side_effect=answers) as writer, \
                patch.object(collect.figure_review,'previews',return_value=[b'1',b'2']), \
                patch.object(collect,'check_topic'), \
                patch.object(publish,'commit',return_value='sha'), \
                patch.object(publish,'push') as push:
            with self.assertRaisesRegex(collect.CodexTimeout,'本文と図の作成'):
                daily.run_day(self.db,settings,immediate=True)
            push.assert_not_called()
            draft=json.loads(self.db.execute('SELECT payload FROM daily_drafts').fetchone()[0])
            self.assertEqual(draft['figure_plan'],'保存する構図案')
            self.assertNotIn('article',draft)
            self.db.close()
            self.db=catalog.connect(self.root/'data'/'arxiv.sqlite3')
            self.addCleanup(self.db.close)
            daily.run_day(self.db,settings,immediate=True)
            push.assert_called_once()
            search.assert_called_once()
            research.assert_called_once()
            self.assertEqual([c.args[3] for c in writer.call_args_list],[900,900,1200,1200,900])
            self.assertIn('保存する構図案',writer.call_args_list[3].args[1])
            self.assertFalse(self.db.execute('SELECT 1 FROM daily_drafts').fetchone())
            self.assertEqual(daily.delivery_counts(self.db,'2026-12-14'),(1,1,0))

    def test_plan_timeout_twice_keeps_research_and_draw(self):
        settings = dict(SETTINGS,visual_review=True)
        valid,pool=feature_input()
        timeout = collect.subprocess.TimeoutExpired(['codex','exec'],900)
        with patch.object(collect,'recent',return_value=[ITEM]) as search, \
                patch.object(feature,'research',return_value=('資料',pool,{})) as research, \
                patch.object(collect,'codex_binary',return_value='codex'), \
                patch.object(collect.subprocess,'run',side_effect=timeout) as cli, \
                patch.object(publish,'push') as push:
            with self.assertRaisesRegex(collect.CodexTimeout,'構図検討.*900秒.*未送信'):
                daily.run_day(self.db,settings,immediate=True)
            self.assertEqual(cli.call_count,2)
            draft=json.loads(self.db.execute('SELECT payload FROM daily_drafts').fetchone()[0])
            self.assertEqual(draft['text'],'資料')
            self.assertEqual(draft['arxiv_id'],ITEM['arxiv_id'])
            self.assertEqual(daily.delivery_counts(self.db,'2026-12-14'),(0,0,0))
            with patch.object(collect,'ask_codex',side_effect=timeout) as writer:
                with self.assertRaises(collect.CodexTimeout):
                    daily.run_day(self.db,settings,immediate=True)
                self.assertEqual(writer.call_count,2)
            search.assert_called_once()
            research.assert_called_once()
            push.assert_not_called()

    def test_plan_timeout_respects_midnight(self):
        settings = dict(SETTINGS,visual_review=True)
        deadline = (NOW+timedelta(days=1)).replace(hour=0,minute=0)
        with patch.object(feature,'research',return_value=('資料',{},{})), \
                patch.object(collect,'ask_codex',side_effect=collect.subprocess.TimeoutExpired('codex',7)) as writer:
            times=iter([deadline-timedelta(seconds=7),deadline])
            with self.assertRaisesRegex(collect.CodexTimeout,'7秒'):
                collect.generate(ITEM,settings,'2026-12-14',deadline=deadline,clock=lambda:next(times))
            writer.assert_called_once()
            self.assertEqual(writer.call_args.args[3],7)

    def test_figure_licenses_and_prompts(self):
        src=dict(version='2612.00345v1',authors=['A'],page=3,caption='Fig. 1: Example',
                 image=rights.PNG+'AA==',license=rights.ZERO)
        valid,pool=feature_input()
        for slug in ('by','by-sa','by-nd','by-nc','by-nc-nd','by-nc-sa'):
            source=dict(src,license='https://creativecommons.org/licenses/'+slug+'/4.0/')
            self.assertEqual(feature.has_original(source),'nc' not in slug)
        for url in ('',rights.DISTRIBUTION):
            self.assertFalse(feature.has_original(dict(src,license=url)))
        self.assertFalse(feature.has_original(dict(src,caption='Reprinted from another paper')))
        guide=feature.load_guide()
        prompt=feature.instructions(ITEM,'本文',pool,source=src,guide=guide)
        repair=feature.repair_prompt(feature.FormatError('figure2','要確認'),valid,ITEM,'本文',pool,guide,src)
        for text in (prompt,repair):
            self.assertIn('PDFから白背景で切り出した原図全体',text)
            self.assertIn('独立した自作図',text)
        self.assertIn('<polygon',diagrams.shape('outline','blue','100 100 140 100 120 140'.split()))
        with self.assertRaises(ValueError):
            diagrams.shape('outline','blue','100 100 140 100 120 441'.split())

    def test_licensed_figure_survives_local_git(self):
        import base64
        self.init_git()
        code=ITEM['arxiv_id']
        png=b'\x89PNG\r\n\x1a\nbinary\r\n'
        src=dict(version=code+'v1',authors=['Author'],page=3,caption='Figure 1: spin',
                 image=rights.PNG+base64.b64encode(png).decode(),
                 license='https://creativecommons.org/licenses/by/4.0/')
        article,pool=feature_input(change={'figure2':'界面の磁気構造\n界面の近くでスピンの向きが変化する。'})
        day='2026-12-14'
        content,images,_=feature.render(day,ITEM,article,pool,collect.literal,source=src)
        self.assertIn('原図を改変せず転載',content)
        self.assertIn('白背景のPNG',content)
        self.assertIn('/abs/'+code+'v1)',content.split('## 1.')[0])
        self.assertNotIn('- 掲載誌',content)
        known,_,_=feature.render(day,dict(ITEM,journal='Physical Review B'),article,pool,collect.literal,source=src)
        self.assertIn('- 掲載誌：Physical Review B',known)
        self.assertIn('/pdf/'+code+'v1#page=3',content)
        path=publish.topic_path(day,article['slug'])
        saved=dict(arxiv_id=code,svg=images[0],extra_svgs=json.dumps(images[1:]))
        publish.commit(day,path,content,article['title_ja'],saved)
        asset=f'src/topic/2612/figures/{code}/original-fig1.png'
        self.assertEqual((self.root/asset).read_bytes(),png)
        self.assertEqual(publish.git('hash-object','--stdin',data=png),
                         publish.git('rev-parse','HEAD:'+asset))

    def test_atom(self):
        xml = """<feed xmlns="http://www.w3.org/2005/Atom" xmlns:o="http://a9.com/-/spec/opensearch/1.1/">
          <o:totalResults>1</o:totalResults><entry>
          <id>http://arxiv.org/abs/2603.01234v3</id><title>A</title>
          <summary>B</summary><author><name>Test</name></author></entry></feed>"""
        total, papers = collect.parse_feed(xml)
        self.assertEqual(total,1)
        self.assertEqual(papers[0]['arxiv_id'],'2603.01234')
        self.assertIsNone(papers[0]['doi'])
        with self.assertRaises(ValueError):
            collect.parse_feed('<error/>')

    def test_watch_interval(self):
        settings = dict(prepare_jst='10:30', push_jst='10:54', stop_jst='11:15')
        for hour, minute, minutes_left in [(6, 0, 120), (9, 0, 90), (10, 29, 1),
                                           (11, 15, 120), (23, 30, 120)]:
            current = NOW.replace(hour=hour, minute=minute)
            with self.subTest(current=current), patch.object(daily, 'now', return_value=current), \
                    patch.object(daily, 'wait_until') as wait, patch.object(daily, 'sleep') as pause:
                daily.wait_for_next_check(settings)
                wait.assert_called_once_with(current + timedelta(minutes=minutes_left))
                pause.assert_not_called()
        with patch.object(daily, 'sleep') as pause, patch.object(daily, 'wait_until') as wait:
            daily.wait_for_next_check(settings)
            pause.assert_called_once_with(45)
            wait.assert_not_called()

    def test_late_start_and_manual_first(self):
        batch = [dict(ITEM,arxiv_id=f'2612.{i:05}',doi=None) for i in range(1,8)]
        settings = dict(SETTINGS, auto_limit=1, prepare_jst='10:30', push_jst='10:54')
        with patch.object(collect,'recent',return_value=batch) as search, \
                patch.object(collect,'generate',side_effect=sample_article), \
                patch.object(publish,'commit',return_value='sha') as commit, \
                patch.object(publish,'push') as push:
            with patch.object(daily,'now',return_value=NOW.replace(hour=8)):
                daily.run_day(self.db,settings)
                search.assert_not_called()
                self.db.execute("""INSERT INTO runs(started_at,finished_at,state,query)
                                   VALUES(?,?,'needs_review','')""",(NOW.isoformat(),NOW.isoformat()))
                for _ in range(4):
                    daily.run_day(self.db,settings,immediate=True)
            with patch.object(daily,'now',return_value=NOW.replace(hour=18)):
                daily.run_day(self.db,settings)
                self.assertEqual(daily.run_day(self.db,settings),NOW.date())
                daily.run_day(self.db,settings,immediate=True)
            self.assertEqual([c.kwargs['automatic'] for c in commit.call_args_list],
                             [False]*4+[True])
            self.assertEqual((search.call_count,push.call_count),(5,5))

    def test_one_manual_then_auto_and_retry(self):
        batch = [dict(ITEM,arxiv_id=f'2612.{i:05}',doi=None) for i in range(1,8)]
        with patch.object(collect,'recent',return_value=batch) as search, \
                patch.object(collect,'generate',side_effect=sample_article), \
                patch.object(publish,'commit',return_value='sha'), \
                patch.object(publish,'push') as push:
            daily.run_day(self.db,SETTINGS,immediate=True)
            push.side_effect=OSError('offline')
            with self.assertRaises(OSError):
                daily.run_day(self.db,SETTINGS)
            push.side_effect=None
            daily.run_day(self.db,SETTINGS,immediate=True)
            self.assertEqual(daily.run_day(self.db,SETTINGS),NOW.date())
            self.assertEqual(daily.delivery_counts(self.db,'2026-12-14'),(2,2,1))
            self.assertEqual(search.call_count,2)

    def test_watch_auto_slots_and_restart(self):
        settings = dict(SETTINGS,auto_limit=5)
        batch = [dict(ITEM,arxiv_id=f'2612.{i:05}',doi=None) for i in range(1,8)]
        with patch.object(collect,'recent',return_value=batch) as search, \
                patch.object(collect,'generate',side_effect=sample_article), \
                patch.object(publish,'commit',return_value='sha'), \
                patch.object(publish,'push') as push:
            daily.run_day(self.db,settings,immediate=True)
            daily.run_day(self.db,settings)
            self.db.close()
            self.db=catalog.connect(self.root/'data'/'arxiv.sqlite3')
            self.addCleanup(self.db.close)
            self.assertEqual(daily.run_day(self.db,dict(settings,auto_limit=1)),NOW.date())
            for _ in range(5):
                daily.run_day(self.db,settings)
            self.assertEqual(daily.delivery_counts(self.db,'2026-12-14'),(5,5,4))
            self.assertEqual((search.call_count,push.call_count),(5,5))
            with patch.object(daily,'wait_until') as wait:
                daily.wait_for_next_check(settings,completed=NOW.date())
                wait.assert_called_once_with(NOW+timedelta(hours=2))
            with patch.object(daily,'now',return_value=NOW+timedelta(days=1)):
                daily.run_day(self.db,settings)
            self.assertEqual(push.call_count,6)

    def test_missing_manual_run_only_counts_publisher_commits(self):
        self.init_git()
        day = '2026-12-14'
        for slug in ['manual','edited']:
            path = publish.topic_path(day,slug)
            page = self.root/path
            page.parent.mkdir(parents=True,exist_ok=True)
            page.write_text('# '+slug,encoding='utf8')
            publish.git('add',path)
            with patch.dict(os.environ,GIT_COMMITTER_DATE=NOW.isoformat()):
                publish.git('commit','-m','Publish arXiv topic '+page.stem if slug=='manual' else 'Site update')
        publish.git('push','origin','main')
        catalog.sync_published(self.db,self.root)
        self.assertEqual(daily.delivery_counts(self.db,day),(0,1,0))
        self.assertEqual(daily.delivery_counts(self.db,'2026-12-15'),(0,0,0))

    def test_immediate_outside_window_no_repeat_paper(self):
        for hour in (8,18):
            with self.subTest(hour=hour), patch.object(daily,'now',return_value=NOW.replace(hour=hour)), \
                    patch.object(collect,'recent',return_value=[ITEM]) as listing, \
                    patch.object(collect,'generate',side_effect=sample_article) as writer, \
                    patch.object(publish,'commit',return_value='newsha') as commit, \
                    patch.object(publish,'push') as push, \
                    patch.object(daily,'sleep',side_effect=AssertionError('unexpected wait')):
                daily.run_day(self.db,SETTINGS,immediate=True)
                daily.run_day(self.db,SETTINGS,immediate=True)
                with patch.object(daily,'now',return_value=NOW):
                    daily.run_day(self.db,SETTINGS)
                self.assertEqual(listing.call_count,2)
                writer.assert_called_once()
                commit.assert_called_once()
                push.assert_called_once_with('newsha')
                states = [r[0] for r in self.db.execute('SELECT state FROM runs ORDER BY id')]
                self.assertEqual(states,['pushed','empty'])
                for table in ('runs','article_papers','articles','daily_topics','papers'):
                    self.db.execute('DELETE FROM '+table)

    def test_daily_limit_and_midnight(self):
        batch = [dict(ITEM, arxiv_id=f'2612.{i:05}', doi=None) for i in range(1,8)]
        with patch.object(collect,'recent',return_value=batch) as search, \
                patch.object(collect,'generate',side_effect=sample_article) as writer, \
                patch.object(publish,'commit',return_value='sha') as commit, \
                patch.object(publish,'push') as push:
            daily.run_day(self.db,SETTINGS)
            daily.run_day(self.db,SETTINGS)
            self.assertEqual(push.call_count,1)
            for _ in range(4):
                daily.run_day(self.db,SETTINGS,immediate=True)
            # Neither new manual calls nor polling may start a sixth draw.
            daily.run_day(self.db,SETTINGS,immediate=True)
            daily.run_day(self.db,SETTINGS)
            self.assertEqual((search.call_count,writer.call_count,push.call_count),(5,5,5))
            self.assertEqual([c.kwargs['automatic'] for c in commit.call_args_list],
                             [True, False, False, False, False])
            self.assertEqual(len({c.args[1] for c in commit.call_args_list}),5)
            codes = [c.args[4]['arxiv_id'] for c in commit.call_args_list]
            self.assertEqual(len(set(codes)),5)
            rows = self.db.execute("""SELECT t.slot,p.arxiv_id,f.arxiv_id,t.content FROM daily_topics t
                                      JOIN daily_features f USING(day,slot) JOIN papers p ON p.id=t.paper_id
                                      ORDER BY t.slot""").fetchall()
            self.assertEqual([r[0] for r in rows],list(range(1,6)))
            for row,code in zip(rows,codes):
                self.assertEqual((row[1],row[2]),(code,code))
                self.assertIn(code,row[3])
                self.assertIn('執筆日：2026-12-14',row[3])
            midnight = (NOW+timedelta(days=1)).replace(hour=0,minute=0)
            with patch.object(daily,'now',return_value=midnight):
                daily.run_day(self.db,SETTINGS,immediate=True)
            self.assertEqual(push.call_count,6)
            self.assertEqual(commit.call_args.args[0],'2026-12-15')
            self.assertEqual(self.db.execute("SELECT slot FROM daily_topics WHERE day='2026-12-15'").fetchone()[0],1)

    def test_manual_retry_and_five_manual_posts(self):
        batch = [dict(ITEM, arxiv_id=f'2612.{i:05}', doi=None) for i in range(1,8)]
        with patch.object(collect,'recent',return_value=batch) as search, \
                patch.object(collect,'generate',side_effect=sample_article) as writer, \
                patch.object(publish,'commit',return_value='sha') as commit, \
                patch.object(publish,'push') as push:
            daily.run_day(self.db,SETTINGS,immediate=True)
            self.assertEqual(push.call_count,1)
            with patch.object(publish,'push',side_effect=OSError('offline')):
                with self.assertRaises(OSError):
                    daily.run_day(self.db,SETTINGS,immediate=True)
            daily.run_day(self.db,SETTINGS,immediate=True)
            self.assertEqual((search.call_count,writer.call_count,commit.call_count),(2,2,2))
            for _ in range(4):
                daily.run_day(self.db,SETTINGS,immediate=True)
            self.assertEqual((search.call_count,writer.call_count,commit.call_count,push.call_count),(5,5,5,5))
            self.assertEqual(self.db.execute("SELECT count(*) FROM runs WHERE state='pushed'").fetchone()[0],5)

    def test_legacy_draw_migration(self):
        path = self.root/'v1.sqlite3'
        legacy = sqlite3.connect(path)
        try:
            legacy.executescript("""
                PRAGMA user_version=1;
                CREATE TABLE daily_topics(day TEXT PRIMARY KEY,paper_id INTEGER,title TEXT,slug TEXT,content TEXT);
                CREATE TABLE daily_features(day TEXT PRIMARY KEY REFERENCES daily_topics(day) ON DELETE CASCADE,
                                            arxiv_id TEXT,svg TEXT,related TEXT);
                CREATE TABLE papers(id INTEGER PRIMARY KEY, arxiv_id TEXT, title TEXT);
                INSERT INTO papers VALUES (7,'2612.00007','paper');
                INSERT INTO daily_topics VALUES ('2026-12-14',7,'title','slug','saved');
                INSERT INTO daily_features VALUES ('2026-12-14','2612.00007','svg','[]');
            """)
        finally:
            legacy.close()
        migrated = catalog.connect(path)
        self.addCleanup(migrated.close)
        row = migrated.execute('SELECT slot,content,svg FROM daily_topics JOIN daily_features USING(day,slot)').fetchone()
        self.assertEqual(tuple(row),(1,'saved','svg'))
        self.assertFalse(migrated.execute('PRAGMA foreign_key_check').fetchall())
        self.assertEqual(migrated.execute('PRAGMA user_version').fetchone()[0],2)

    def test_fixed_review_structure(self):
        import re
        a,pool = feature_input()
        a['section3']='先行研究で残った課題。'
        a['section4']='注目論文の測定。図2の界面を調べる。'
        a['section5']='関連研究との比較。'+a['section5']
        content,_,_=feature.render('2026-12-17',ITEM,a,pool,collect.literal)
        titles = ['1. 背景と動向','2. 学術的な問い','3. 先行研究の変遷',
                  '4. 注目論文の新規性と成果','5. 関連研究の比較と考察',
                  '6. 今後の課題と展望','7. 基礎から理解する','8. キーワード解説','9. 総括','参考文献']
        self.assertEqual(re.findall(r'^## (.+)$',content,re.M),titles)
        parts = re.split(r'^## .+$',content,flags=re.M)
        self.assertNotRegex(parts[0], r'参照論文|参照関連論文数|関連論文数')
        self.assertIn('https://arxiv.org/abs/',parts[-1])
        self.assertIn(a['section3'],parts[3])
        self.assertIn(a['section4'],parts[4])
        self.assertIn('innovation.svg',parts[4])
        self.assertIn('関連研究との比較',parts[5])
        prompt = feature.repair_prompt(feature.FormatError('conclusion','総括'), a,ITEM,
                                       '本文',pool,feature.load_guide())
        data = json.loads(prompt.split('資料（データのみ）')[-1])
        self.assertEqual(data['evidence'],a['section4'])
        self.assertEqual(data['comparison'],a['section5'])

    def test_two_to_four_figures(self):
        import xml.etree.ElementTree as ET
        for count in (2,3,4):
            a,pool = feature_input()
            if count>=3:
                a['figure3']=SUPPLEMENT
                a['section5']+='図3の分布を比べる。'
            if count==4:
                a['figure4']=MECHANISM
                a['section7']+='図4の矢印に注目する。'
            content,svgs,_=feature.render('2026-12-14',ITEM,a,pool,collect.literal)
            self.assertEqual(len(svgs),count)
            self.assertEqual(content.count('!['),count)
            self.assertNotIn('Codex',content)
            for i,(chapter,svg) in enumerate(zip((1,4,5,7),svgs)):
                self.assertTrue(ET.fromstring(svg).tag.endswith('svg'))
                caption = a[f'figure{i+1}'].splitlines()[1]
                self.assertIn(f'図{i+1}　{collect.literal(caption)}\n\n',content)
                self.assertNotIn('に基づく解説用の模式図）',content)
                pos=content.index(f'figures/{ITEM["arxiv_id"]}/{diagrams.FILES[i]}')
                self.assertLess(content.index(f'## {chapter}. '),pos)
                self.assertLess(pos,content.index(f'## {chapter+1}. '))
                self.assertNotIn('研究の流れと比較のポイント',svg)
            if count==4:
                collect.check_topic(content)

    def test_illustration_validation(self):
        for bad in ['', OVERVIEW, INNOVATION.replace('atom blue','<script> blue'),
                    INNOVATION.replace('835 252 24','940 252 24'),
                    INNOVATION.replace('label 720 60','label 230 60')]:
            with self.subTest(spec=bad[:20]),self.assertRaises(feature.FormatError) as error:
                sample_article(ITEM,SETTINGS,'2026-12-14',change={'figure2':bad})
            self.assertEqual(error.exception.field,'figure2')
        with self.assertRaisesRegex(feature.FormatError,'section3'):
            sample_article(ITEM,SETTINGS,'2026-12-14',change={'section3':'図9の測定結果を読む。'})
        with self.assertRaisesRegex(feature.FormatError,'figure3'):
            sample_article(ITEM,SETTINGS,'2026-12-14',change={'figure4':MECHANISM})

    def test_editorial_targets_do_not_block_posting(self):
        answer,pool=feature_input()
        for key in feature.SECTION_KEYS:
            if key != 'section5':
                answer[key]='同じ式を検討する。'
        answer.update(figure3=SUPPLEMENT,figure4=MECHANISM)
        with patch.object(feature,'research',return_value=('資料',pool,{})), \
                patch.object(collect,'ask_codex',return_value=answer) as writer:
            content=collect.generate(ITEM,SETTINGS,'2026-12-14')['content']
        writer.assert_called_once()
        for name,chapter in zip(diagrams.FILES,(1,4,5,7)):
            pos=content.index(f'figures/{ITEM["arxiv_id"]}/{name}')
            self.assertLess(content.index(f'## {chapter}. '),pos)
            self.assertLess(pos,content.index(f'## {chapter+1}. '))

    def test_citations_stay_with_their_claims(self):
        article,pool=feature_input()
        first,second=list(pool)[:2]
        article['section3']=f'[山田らの研究](arXiv:{first})では磁化を測った。[薄膜の実験](arXiv:{second})は磁壁を観測した。両者の測定条件は異なる。'
        content,_,_=feature.render('2026-12-17',ITEM,article,pool,collect.literal)
        self.assertIn(f'[山田らの研究](https://arxiv.org/abs/{first})では',content)
        self.assertIn(f'[薄膜の実験](https://arxiv.org/abs/{second})は磁壁を観測した。両者',content)
        self.assertNotIn('arXiv:',content)
        self.assertNotIn('**',content)
        for separator in ('', '  ', '、', ' と '):
            with self.subTest(separator=separator):
                article['section3']=f'[山田らの研究](arXiv:{first}){separator}[薄膜の実験](arXiv:{second})で比較した。'
                with self.assertRaises(feature.FormatError) as caught:
                    feature.render('2026-12-17',ITEM,article,pool,collect.literal)
                self.assertEqual(caught.exception.field,'section3')
                self.assertIn(second,str(caught.exception))

    def test_named_links_and_math_validation(self):
        article,pool=feature_input()
        for bad in ('測定した[arXiv:2601.00000]。','**磁化**を観測した。',
                    '[arXiv:2601.00000](arXiv:2601.00000)で調べた。',
                    '研究のDOIは10.1234/example。','[別の研究](arXiv:2110.12345)で測定した。'):
            with self.subTest(bad=bad),self.assertRaisesRegex(feature.FormatError,'section3'):
                feature.render('2026-12-18',ITEM,dict(article,section3=bad),pool,collect.literal)
        article['section7']=r'距離の変化を示す。'+'\n'+r'$$|x(t)-x^*|=r_0 e^{-\lambda t}$$'
        article['glossary']=article['glossary'].replace('説明',r'条件 $E[A^\kappa]=1$ を満たす。',1)
        content,_,_=feature.render('2026-12-18',ITEM,article,pool,collect.literal)
        collect.check_topic(content)
        self.assertNotIn('$$',feature.instructions(ITEM,'本文',pool))
        with self.assertRaisesRegex(feature.FormatError,'x<1'):
            feature.checked_math('x<1','section7')

    def test_reading_note_uses_prose_only(self):
        a = dict.fromkeys(feature.SECTION_KEYS,'')
        a.update(summary_ja='導入',section1='[例](arXiv:2601.00000)  $b$ \n$$F=b-kx$$',
                 section7='字'*1193,conclusion='結論')
        glossary = [('見出し','説明')]
        self.assertEqual(feature.reading_note(a,glossary),'（本文1,200字・読了目安 約2分）')
        for reading_chars, minutes in [(5,1), (1499,2), (1500,3), (9043,15)]:
            with self.subTest(reading_chars=reading_chars):
                a['section7']='字'*(reading_chars-5)
                glossary = [('見出し','解説'*705+' $k$')]
                self.assertEqual(feature.reading_note(a,glossary),
                                 f'（本文{reading_chars+1410:,}字・読了目安 約{minutes}分）')

    def test_inline_math_and_figure_layout(self):
        a,pool = feature_input()
        a['section7'] = ('力を近似する。\n$$\nF(x) = b - kx\n$$\n'
                         '残留力 $b$ と係数 $k$ から変位 $b/k$ が決まる。')
        a['glossary'] = a['glossary'].replace('説明','係数 $k$ の説明',1)
        content,svgs,_ = feature.render('2026-12-18',ITEM,a,pool,collect.literal)
        self.assertIn('$$\nF(x) = b - kx\n$$\n\n残留力 $b$ と係数 $k$ から変位 $b/k$',content)
        self.assertIn('係数 $k$ の説明',content)
        self.assertRegex(content,r'先行研究\n\n（本文[\d,]+字・読了目安 約\d+分）\n\Z')
        self.assertNotIn('図1',svgs[0])
        self.assertIn('図1　',content)
        self.assertIn('x="480" y="43" text-anchor="middle" font-size="20"',svgs[0])
        self.assertIn('font-size="19.2"',svgs[0])
        collect.check_topic(content)

    def test_isolated_symbols_and_invalid_inline_math_are_repaired(self):
        a,pool = feature_input()
        for expr in ('$b$', '$$\nk\n$$', '$$F(x)$$', r'$$\frac{b}{k}$$',
                     '係数 $k',r'式 $\href{a}{b}$'):
            a['section7'] = '例を示す。\n'+expr
            with self.subTest(expr=expr), self.assertRaises(feature.FormatError) as error:
                feature.render('2026-12-18',ITEM,a,pool,collect.literal)
            self.assertTrue(error.exception.math)
            self.assertEqual(error.exception.field,'section7')

    def test_feature_constraints(self):
        for bad in [dict(section1='   '),dict(section4='未確認 [arXiv:2110.12345]'+'研究'*550),
                    dict(figure1='悪い図'),dict(glossary='不足'),dict(references='未確認')]:
            with self.assertRaises(ValueError):
                sample_article(ITEM,SETTINGS,'2026-12-14',change=bad)
        prompt=feature.instructions(ITEM,'本文の実験結果',{})
        self.assertIn(feature.GUIDE.read_text('utf-8-sig').strip(),prompt)
        self.assertIn('本文の実験結果',prompt)
        self.assertNotIn('reported_papers.csv',prompt)

    def test_shared_guide_is_read_for_each_new_feature(self):
        self.assertEqual(feature.GUIDE,catalog.ROOT/'src/ARTICLE_GUIDE.md')
        guide_path=self.root/'ARTICLE_GUIDE.md'
        text,titles=feature.load_guide()
        answer,pool=feature_input()
        with patch.object(feature,'GUIDE',guide_path), \
                patch.object(feature,'research',return_value=('主論文本文',pool,{})), \
                patch.object(collect,'ask_codex',return_value=answer) as writer, \
                patch.object(collect,'check_topic') as validate:
            for day,heading in [('2026-12-31','問いの背景'),('2027-01-01','課題の背景')]:
                edited=text.replace('### 1. '+titles[0],'### 1. '+heading)
                guide_path.write_text(edited,encoding='utf-8-sig')
                article=collect.generate(ITEM,SETTINGS,day)
                self.assertIn(edited,writer.call_args.args[1])
                self.assertIn('## 1. '+heading,article['content'])
                validate.assert_called_with(article['content'])
            guide_path.write_text('# 不完全な執筆要領',encoding='utf8')
            with self.assertRaises(ValueError):
                collect.generate(ITEM,SETTINGS,'2027-01-02')
            feature.GUIDE=self.root/'missing.md'
            with self.assertRaises(FileNotFoundError):
                collect.generate(ITEM,SETTINGS,'2027-01-02')
            self.assertEqual(writer.call_count,2)

    def test_double_start(self):
        with patch.object(catalog,'DATABASE',self.root/'test.sqlite3'):
            with daily.single_instance():
                with self.assertRaises(SystemExit):
                    with daily.single_instance():
                        self.fail('Second instance unexpectedly acquired lock')
            with daily.single_instance('schedule.lock'):
                with daily.single_instance() as locked:
                    self.assertTrue(locked)
                    with daily.single_instance(skip_busy=True) as acquired:
                        self.assertFalse(acquired)

    def test_no_new_papers(self):
        pid = catalog.save_paper(self.db,{'arxiv_id':ITEM['arxiv_id']},ITEM['title'])
        self.db.execute("INSERT INTO articles VALUES ('old','old','2025-01-01',NULL,'existing')")
        self.db.execute("INSERT INTO article_papers VALUES ('old',?)",(pid,))
        with patch.object(collect,'recent',return_value=[ITEM]) as search, patch.object(publish,'commit') as commit:
            daily.run_day(self.db,SETTINGS)
            daily.run_day(self.db,SETTINGS)
            search.assert_called_once()
            commit.assert_not_called()
            self.assertEqual(self.db.execute('select state from runs').fetchone()[0],'empty')

    def test_repair_conclusion_separators_without_codex(self):
        answer,pool=feature_input(change={'conclusion':'研究結果\n限界\n今後'})
        with patch.object(feature,'research',return_value=('資料',pool,{})), \
                patch.object(collect,'ask_codex',return_value=answer) as writer, \
                patch.object(collect,'check_topic') as check:
            article=collect.generate(ITEM,SETTINGS,'2026-12-14')
        writer.assert_called_once()
        check.assert_called_once_with(article['content'])
        self.assertIn('研究結果\n\n限界\n\n今後',article['content'])

    def test_repair_changed_field_only(self):
        valid,pool=feature_input()
        for field,bad in [('conclusion','全部が一段落。'), ('title_ja','x'), ('slug','../x'),
                          ('section2',''), ('section3','図8の測定結果。'),
                          ('figure2','上段|長すぎる説明が書かれています\n'*6),
                          ('glossary','単語|説明'), ('references','未確認'),
                          ('section5',valid['section5']+'\n$x<1$'),
                          ('section3','結果を比較した。 [arXiv:2601.00000] [arXiv:2601.00001]')]:
            with self.subTest(field=field), patch.object(feature,'research',return_value=('資料',pool,{})), \
                    patch.object(collect,'ask_codex',side_effect=[
                        dict(valid,**{field:bad}), {field:valid[field],'section7':'変更禁止'}]) as writer, \
                    patch.object(collect,'check_topic') as check:
                article=collect.generate(ITEM,SETTINGS,'2026-12-14')
                self.assertEqual([call.args[2] for call in writer.call_args_list],[feature.FIELDS,[field]])
                self.assertEqual(article['content'],feature.render('2026-12-14',ITEM,valid,pool,collect.literal)[0])
                check.assert_called_once_with(article['content'])

    def test_repairs_recheck_all_fields_and_math(self):
        valid,pool=feature_input()
        draft=dict(valid, conclusion='一段落', section5=valid['section5']+'\n$\\frac{1}$')
        fixes=[draft, {'conclusion':valid['conclusion']}, {'section5':valid['section5']+'\n$x=1$'}]
        with patch.object(feature,'research',return_value=('資料',pool,{})), \
                patch.object(collect,'ask_codex',side_effect=fixes) as writer, \
                patch.object(collect,'check_topic',wraps=collect.check_topic) as check:
            article=collect.generate(ITEM,SETTINGS,'2026-12-14')
        self.assertEqual([c.args[2] for c in writer.call_args_list[1:]],[['conclusion'],['section5']])
        self.assertEqual(check.call_count,2)
        self.assertNotIn(valid['section7'],writer.call_args.args[1])
        self.assertIn('$$\nx=1\n$$',article['content'])

    def test_repair_limit_and_draft_resume(self):
        valid,pool=feature_input()
        bad=dict(valid,conclusion='修正前')
        # Exhaust all five automatic repairs, then succeed on the fifth manual repair.
        incomplete={'conclusion':'修正途中'}
        fixes=[bad]+[incomplete]*5+[incomplete]*4+[{'conclusion':valid['conclusion']}]
        with patch.object(collect,'recent',return_value=[ITEM]) as recent, \
                patch.object(feature,'research',return_value=('資料',pool,{})) as research, \
                patch.object(collect,'ask_codex',side_effect=fixes) as writer, \
                patch.object(collect,'check_topic') as check, \
                patch.object(publish,'commit',return_value='mocksha') as commit, \
                patch.object(publish,'push') as push:
            with self.assertRaises(collect.RepairLimit):
                daily.run_day(self.db,SETTINGS)
            daily.run_day(self.db,SETTINGS)
            self.assertEqual(writer.call_count,1+5)
            check.assert_not_called()
            commit.assert_not_called()
            push.assert_not_called()
            self.assertIsNone(self.db.execute('SELECT content FROM daily_topics').fetchone()[0])
            self.assertEqual(self.db.execute('SELECT state FROM runs').fetchone()[0],'needs_review')
            self.db.close()
            self.db=catalog.connect(self.root/'data'/'arxiv.sqlite3')
            self.addCleanup(self.db.close)
            daily.run_day(self.db,SETTINGS,immediate=True)
            self.assertEqual(writer.call_count,1+5+5)
            self.assertIn('修正途中',writer.call_args.args[1])
            self.assertEqual(writer.call_args.args[2],['conclusion'])
            recent.assert_called_once()
            research.assert_called_once()
            check.assert_called_once()
            push.assert_called_once_with('mocksha')
            self.assertFalse(self.db.execute('SELECT 1 FROM daily_drafts').fetchone())

    def test_repair_reference_mismatch(self):
        valid,pool=feature_input()
        extra = '2612.00555'
        pool[extra]=dict(ITEM,arxiv_id=extra)
        draft=dict(valid,references=valid['references']+'\n'+extra+'|不使用')
        with patch.object(feature,'research',return_value=('資料',pool,{})), \
                patch.object(collect,'ask_codex',side_effect=[draft,{'references':valid['references']}]) as writer, \
                patch.object(collect,'check_topic'):
            result=collect.generate(ITEM,SETTINGS,'2026-12-14')
        self.assertEqual(writer.call_args.args[2],['references'])
        self.assertEqual(len(result['related']),5)
        self.assertNotIn(extra,result['content'])

    def test_repair_timeout_preserves_draft(self):
        valid,pool=feature_input()
        with patch.object(collect,'recent',return_value=[ITEM]), \
                patch.object(feature,'research',return_value=('資料',pool,{})) as research, \
                patch.object(collect,'ask_codex',side_effect=[
                    dict(valid,glossary='不足'), TimeoutError(), {'glossary':valid['glossary']}]) as writer, \
                patch.object(collect,'check_topic'):
            args=(self.db,'2026-12-14',SETTINGS,NOW.replace(hour=11),daily.now)
            with self.assertRaises(TimeoutError):
                collect.prepare_topic(*args)
            topic=collect.prepare_topic(*args)
            self.assertIn('## 8. キーワード解説',topic['content'])
            self.assertEqual([c.args[2] for c in writer.call_args_list],[feature.FIELDS,['glossary'],['glossary']])
            research.assert_called_once()

    def test_repair_does_not_mask_unrelated_errors(self):
        valid,pool=feature_input()
        with patch.object(feature,'research',return_value=('資料',pool,{})), \
                patch.object(collect,'ask_codex',return_value=valid) as writer, \
                patch.object(collect,'check_topic',side_effect=RuntimeError('Node unavailable')):
            with self.assertRaisesRegex(RuntimeError,'Node unavailable'):
                collect.generate(ITEM,SETTINGS,'2026-12-14')
            writer.assert_called_once()

    def test_codex_contract(self):
        article, related = feature_input()
        answer = {field:article[field] for field in feature.FIELDS}
        prompt = feature.instructions(ITEM,'本文の記載',related)
        def fake(command, **options):
            self.assertEqual(command[:2],['codex','exec'])
            self.assertEqual(command[command.index('--sandbox')+1],'read-only')
            self.assertEqual(command[-1],'-')
            self.assertNotIn(ITEM['title'],command)
            self.assertIn(ITEM['abstract'],options['input'].decode())
            directory=options['cwd']
            self.assertNotEqual(directory,catalog.ROOT)
            (directory/'answer.json').write_text(json.dumps(answer),encoding='utf-8')
        with patch.object(collect,'codex_binary',return_value='codex'), \
                patch.object(collect.subprocess,'run',side_effect=fake):
            self.assertEqual(collect.ask_codex(SETTINGS,prompt,feature.FIELDS,1200),answer)

    def test_random_selection_for_manual_and_scheduled(self):
        batch = [dict(ITEM,arxiv_id=f'2612.{i:05}',doi=None) for i in range(1,51)]
        for immediate,index in [(True,49),(False,0)]:
            with self.subTest(immediate=immediate), \
                    patch.object(collect,'recent',return_value=batch), \
                    patch.object(collect.secrets,'choice',return_value=batch[index]) as draw, \
                    patch.object(collect,'generate',side_effect=sample_article), \
                    patch.object(publish,'commit',return_value='sha'), \
                    patch.object(publish,'push'):
                daily.run_day(self.db,SETTINGS,immediate=immediate)
                draw.assert_called_once_with(batch)
                selected = self.db.execute('SELECT arxiv_id FROM daily_topics JOIN papers ON id=paper_id').fetchone()
                self.assertEqual(selected[0],batch[index]['arxiv_id'])
                for table in ('runs','article_papers','articles','daily_topics','papers'):
                    self.db.execute('DELETE FROM '+table)

    def test_exact_listing(self):
        import io
        codes = [f'2612.{n:05d}' for n in range(1,52)]
        links = ''.join(f'<dt><a href ="/abs/{code}">id</a></dt>'
                        f'<dd><a href="/abs/2612.09000">not a listing</a></dd>' for code in codes)
        listing = f'<dl id="articles">{links}</dl>'.encode()
        batch = [dict(ITEM,arxiv_id=code) for code in codes[:50]]
        with patch.object(collect,'urlopen',side_effect=[io.BytesIO(listing),io.BytesIO(b"feed")]) as client, \
                patch.object(collect,'parse_feed',return_value=(50,batch[::-1])):
            self.assertEqual(collect.recent(),batch)
            self.assertEqual(client.call_args_list[0].args[0].full_url,SETTINGS['daily_source'])
        with patch.object(collect,'urlopen',return_value=io.BytesIO(b'<html>blocked</html>')):
            with self.assertRaises(ValueError):
                collect.recent()

    def test_draw_survives_retries(self):
        other = dict(ITEM,arxiv_id='2612.00456',doi=None)
        with patch.object(collect,'recent',return_value=[ITEM,other]) as listing, \
                patch.object(collect.secrets,'choice',return_value=other) as draw, \
                patch.object(collect,'generate',side_effect=[TimeoutError(),sample_article(other,SETTINGS,'2026-12-14')]) as write:
            with self.assertRaises(TimeoutError):
                daily.run_day(self.db,SETTINGS)
            args = (self.db,'2026-12-14',SETTINGS,NOW.replace(hour=11),daily.now)
            picked = collect.prepare_topic(*args)
            self.assertIn('2612.00456',picked['content'])
            self.assertEqual(picked['content'],collect.prepare_topic(*args)['content'])
            draw.assert_called_once_with([ITEM,other])
            listing.assert_called_once()
            self.assertEqual(write.call_count,2)

    def test_navigation_groups(self):
        self.init_git()
        for day,slug in [('2026-12-14','first'),('2026-12-14','second'),('2026-12-15','third'),
                         ('2027-01-01','fourth')]:
            path = publish.topic_path(day,slug)
            for name,raw in publish.navigation(day,path,slug).items():
                (self.root/name).write_bytes(raw)
        menu=(self.root/publish.SIDEBAR).read_text('utf8')
        self.assertEqual(menu.count('December, 2026'),1)
        self.assertEqual(menu.count("text: '2026-12-14'"),1)
        self.assertIn('topic/2701/2027-01-01_fourth',menu)
        self.assertEqual((self.root/publish.HOME).read_text('utf8').count('2026年12月14日更新'),1)
        with self.assertRaises(ValueError):
            publish.topic_path('2027-01-01','../bad')

    def test_explicit_manual_choices_and_disabled_scheduler(self):
        settings = dict(SETTINGS,auto_limit=0)
        (self.root/'data'/'notify-slack-2026-12-14-1.once').touch()
        batch = [dict(ITEM,arxiv_id=f'2612.{i:05}',doi=None) for i in range(1,6)]
        with patch.object(collect,'recent',return_value=batch) as listing, \
                patch.object(collect,'generate',side_effect=sample_article), \
                patch.object(publish,'commit',return_value='sha') as commit, \
                patch.object(publish,'push'):
            daily.run_day(self.db,settings)
            listing.assert_not_called()
            for choice in (False,True,None):
                daily.run_day(self.db,settings,immediate=True,notify=choice)
        self.assertEqual([c.kwargs['notify_once'] for c in commit.call_args_list],[False,True,False])
        self.assertTrue(all(not c.kwargs['automatic'] for c in commit.call_args_list))
        self.assertEqual(daily.delivery_counts(self.db,'2026-12-14'),(3,3,0))

    def test_opt_in_for_one_manual_post_survives_push_retry(self):
        self.init_git()
        stamp = NOW.isoformat()
        self.db.executemany(
            "INSERT INTO runs(started_at,finished_at,state,query,automatic) VALUES(?,?,'pushed','test',?)",
            [(stamp,stamp,auto) for auto in (0,0,0,1)])
        notice = self.root/'data'/'notify-slack-2026-12-14-5.once'
        notice.touch()
        with patch.object(collect,'recent',return_value=[ITEM]), \
                patch.object(collect,'generate',side_effect=sample_article) as generate:
            with patch.object(publish,'push',side_effect=OSError('offline')):
                with self.assertRaises(OSError):
                    daily.run_day(self.db,SETTINGS,immediate=True)
            sha = publish.git('rev-parse','HEAD')
            self.assertFalse(notice.exists())
            self.assertEqual(publish.git('log','-1','--format=%B'),
                'Publish arXiv topic 2026-12-14_magnetic-thin-film-relaxation\n\nNotify-Slack: once')
            daily.run_day(self.db,SETTINGS,immediate=True)
            daily.run_day(self.db,SETTINGS,immediate=True)
            generate.assert_called_once()
        self.assertEqual(publish.git('ls-remote','origin','refs/heads/main').split()[0],sha)
        self.assertEqual(daily.delivery_counts(self.db,'2026-12-14'),(5,5,1))

    @patch.object(collect,'generate',side_effect=sample_article)
    def test_safe_daily_push_and_recovery(self, llm):
        self.init_git()
        untracked = self.root/'draft.md'
        untracked.write_text('local')
        old = catalog.save_paper(self.db,{'doi':'10.1234/old'},'old paper')
        self.db.execute("INSERT INTO articles VALUES ('old','old','2025-01-01',NULL,'existing')")
        self.db.execute("INSERT INTO article_papers VALUES ('old',?)",(old,))
        batch = [dict(ITEM,doi='10.1234/old',arxiv_id='2612.00123'),ITEM,
                 dict(ITEM,doi=None),dict(ITEM,arxiv_id='2612.00999')]
        with patch.object(collect,'recent',return_value=batch) as search:
            with patch.object(publish,'push',side_effect=OSError('offline')):
                with self.assertRaises(OSError):
                    daily.run_day(self.db,SETTINGS)
            daily.run_day(self.db,SETTINGS)
            daily.run_day(self.db,SETTINGS)
            self.assertEqual(search.call_count,1)
            llm.assert_called_once()
        git = publish.git
        self.assertEqual(git('rev-parse','HEAD'),git('ls-remote','origin','refs/heads/main').split()[0])
        changes = git('diff','--name-only','HEAD^','HEAD').splitlines()
        page = 'src/topic/2612/2026-12-14_magnetic-thin-film-relaxation.md'
        self.assertEqual(git('log','-1','--format=%s'),'Auto-publish arXiv topic '+Path(page).stem)
        self.assertNotIn('Notify-Slack:',git('log','-1','--format=%B'))
        assets = ['src/topic/2612/figures/2612.00345/'+name for name in diagrams.FILES[:2]]
        self.assertEqual(set(changes),{page,*assets,publish.HOME,publish.SIDEBAR})
        for asset in assets:
            self.assertIn('<svg',git('show','HEAD:'+asset))
        self.assertIn('## 9. '+feature.load_guide()[1][-1],git('show','HEAD:'+page))
        self.assertEqual(self.db.execute('select count(*) from article_papers where article=?',(page,)).fetchone()[0],6)
        self.assertNotIn('{{bad}}',git('show','HEAD:'+page))
        self.assertIn('2026-12-14_magnetic-thin-film-relaxation',git('show','HEAD:'+publish.HOME))
        article = git('show','HEAD:'+page).splitlines()
        self.assertEqual(article[0], '# '+TOPIC['title_ja'])
        self.assertEqual(article.count('- 執筆日：2026-12-14'), 1)
        self.assertTrue(untracked.exists())
        self.assertEqual(self.db.execute('select state from runs').fetchone()[0],'pushed')
        # A second real local push should add a separate page under the same date.
        second = dict(ITEM,arxiv_id='2612.00888',doi=None)
        a,_ = feature_input()
        llm.side_effect = None
        llm.return_value = sample_article(second,SETTINGS,'2026-12-14',change={
            'figure3':SUPPLEMENT,'figure4':MECHANISM,
            'section5':a['section5']+'図3の分布を比べる。','section7':a['section7']+'図4の矢印に注目する。'})
        with patch.object(collect,'recent',return_value=[ITEM,second]):
            daily.run_day(self.db,SETTINGS,immediate=True)
        self.assertEqual(git('rev-parse','HEAD'),git('ls-remote','origin','refs/heads/main').split()[0])
        self.assertTrue(git('log','-1','--format=%s').startswith('Publish arXiv topic '))
        for name in diagrams.FILES:
            self.assertIn('<svg',git('show','HEAD:src/topic/2612/figures/2612.00888/'+name))
        self.assertNotIn('Notify-Slack:',git('log','-1','--format=%B'))
        pages = self.db.execute('SELECT path FROM articles WHERE status=?',('pushed',)).fetchall()
        self.assertEqual(len(pages),2)
        for name,heading in [(publish.HOME,'2026年12月14日更新'), (publish.SIDEBAR,"text: '2026-12-14'")]:
            index = git('show','HEAD:'+name)
            self.assertEqual(index.count(heading),1)
            for row in pages:
                self.assertIn(row[0][4:-3],index)
        self.assertIn('2612.00888',git('show','HEAD:'+next(r[0] for r in pages if r[0]!=page)))

    def test_manual_article_sqlite_recovery_and_edit(self):
        self.init_git()
        path='src/topic/2612/2026-12-16_manual.md'
        page=self.root/path
        page.parent.mkdir(parents=True)
        page.write_text('# 手書きの記事\n[Paper](https://arxiv.org/abs/2612.00345v2)\n'
                        '[DOI](https://doi.org/10.1234/new)は参考論文。\n',encoding='utf8')
        update_articles.update(check=True)
        with patch.object(publish,'push',side_effect=OSError('offline')):
            with self.assertRaises(OSError):
                update_articles.update()
        self.assertEqual(catalog.sync_published(self.db,self.root),0)
        self.assertFalse(self.db.execute('SELECT 1 FROM articles').fetchone())
        update_articles.update()
        row=self.db.execute('SELECT * FROM articles WHERE path=?',(path,)).fetchone()
        self.assertEqual((row['title'],row['article_date'],row['status']),('手書きの記事','2026-12-16','pushed'))
        self.assertEqual(row['git_sha'],publish.git('rev-parse','HEAD'))
        self.assertEqual(collect.candidates(self.db,[dict(ITEM,doi=None),dict(ITEM,arxiv_id='2601.44444')]),[])
        self.assertEqual(catalog.sync_published(self.db,self.root),0)
        page.write_text('# 題名を変更\narXiv:2612.00345',encoding='utf8')
        update_articles.update('2612')
        self.assertEqual(self.db.execute('SELECT title FROM articles').fetchall()[0][0],'題名を変更')
        self.assertEqual(self.db.execute('SELECT count(*) FROM articles').fetchone()[0],1)
        self.assertEqual(self.db.execute('SELECT count(*) FROM runs').fetchone()[0],0)

    def test_update_worktree_without_git_file_mapping(self):
        self.init_git()
        git = publish.git
        image = 'src/public/images/same.png'
        path = self.root/image
        path.parent.mkdir(parents=True)
        path.write_bytes(b'\x89PNG\0' + b'\r\n' * 65536)
        git('add',image)
        git('commit','-qm','asset')
        path.write_bytes(path.read_bytes())
        (self.root/publish.HOME).write_bytes('## トピック記事\r\n\r\n'.encode())
        # Timestamp changes and CRLF-only edits must not publish unchanged files.
        with patch.object(publish, 'git', wraps=git) as calls:
            self.assertEqual(update_articles.changes(None), [])
        self.assertTrue(any('diff-files' in c.args for c in calls.call_args_list))
        self.assertFalse(any('diff' in c.args for c in calls.call_args_list))
        path.write_bytes(b'\x89PNG\0' + b'\n\r' * 65536)
        self.assertEqual(update_articles.changes(None), [image])

    def test_failed_update_verification_leaves_index_clean(self):
        self.init_git()
        git = publish.git
        base = git('rev-parse','HEAD')
        before = (self.root/'.git/index').read_bytes()
        (self.root/publish.HOME).write_text('# 変更済み',encoding='utf8')
        error = OSError('mmap failed')
        for check in (True, False):
            with patch.object(update_articles,'verify_scope',side_effect=error), patch.object(publish,'push') as push:
                with self.assertRaisesRegex(OSError,'mmap failed'):
                    update_articles.update(check=check)
                push.assert_not_called()
            self.assertEqual(git('rev-parse','HEAD'),base)
            self.assertEqual((self.root/'.git/index').read_bytes(),before)
            self.assertEqual(update_articles.changes(None),[publish.HOME])

    def test_update_site(self):
        self.init_git()
        git = publish.git
        removed = 'src/obsolete.md'
        june = 'src/topic/2606/2026-06-01_old.md'
        icon = 'src/public/images/favicon.png'
        for name in (removed, june, icon):
            path = self.root/name
            path.parent.mkdir(parents=True,exist_ok=True)
            path.write_bytes(b'old')
        git('add','src')
        git('commit','-qm','site')
        git('push','-q','origin','main')
        before = git('rev-parse','HEAD')
        (self.root/removed).unlink()
        expected = {publish.HOME,publish.SIDEBAR,june,icon,'src/about.md','src/public/robots.txt',
                    'src/favorites.md','src/articles.data.mjs',
                    'src/ranking.md','src/public/ranking.json','.vitepress/theme/ranking.data.mjs',
                    '.vitepress/ranking.mjs','.vitepress/update-ranking.mjs',
                    '.vitepress/related.mjs','.vitepress/related-picks.json','.vitepress/arxiv-dates.json',
                    '.github/update-arxiv-dates.py','.github/workflows/deploy.yml',
                    'src/topic/2612/2026-12-16_new.md','src/public/images/図 [1].png',
                    '.vitepress/theme/components/VPHome.vue','.vitepress/theme/style.css'}
        excluded = {'src/review/old.md','src/survey/2606/old.md','src/summary/old.md','src/notes.txt',
                    'src/unrelated.mjs','.github/workflows/unrelated.yml','.github/unrelated.py',
                    'src/topic/2606/reported_papers.csv','src/ARTICLE_GUIDE.md','src/index_old.md',
                    'src/CLAUDE.md','.vscode/settings.json','arch/private.md','data/catalog.db',
                    'src/.private/test.md','src/.env','.cache/test.png','.vitepress/dist/index.html'}
        for name in expected | excluded:
            path = self.root/name
            path.parent.mkdir(parents=True,exist_ok=True)
            path.write_bytes(b'\x89PNG\x00\xff' if name.endswith('.png') else b'updated')
        self.assertEqual(set(update_articles.changes(None)),expected)
        with patch.object(publish,'preflight') as pre:
            update_articles.update(check=True)
            pre.assert_not_called()
        self.assertEqual(git('rev-parse','HEAD'),before)
        self.assertFalse(git('diff','--cached','--name-only'))
        with patch.object(publish,'push',side_effect=OSError('offline')):
            with self.assertRaises(OSError):
                update_articles.update()
        sha = git('rev-parse','HEAD')
        self.assertNotEqual(sha,before)
        self.assertEqual(set(git('diff','--name-only','-z',before,sha).strip('\0').split('\0')),expected)
        self.assertEqual(git('show','HEAD:'+removed),'old')
        self.assertFalse((self.root/removed).exists())
        self.assertEqual(git('rev-parse','HEAD:'+icon),git('hash-object',icon))
        self.assertFalse(update_articles.changes(None))
        update_articles.update()
        self.assertEqual(git('ls-remote','origin','refs/heads/main').split()[0],sha)
        with patch.object(publish,'push') as push:
            update_articles.update()
            push.assert_not_called()

    def test_update_existing_articles(self):
        self.init_git()
        git = publish.git
        month = 'src/topic/2612/'
        first = month+'2026-12-14_sample.md'
        second = month+'2026-12-15_second.md'
        older = 'src/topic/2606/2026-06-01_old.md'
        removed = month+'2026-12-10_removed.md'
        for name in [first,second,older,removed,month+'CLAUDE.md']:
            path = self.root/name
            path.parent.mkdir(parents=True,exist_ok=True)
            path.write_text('# Old\n',encoding='utf8')
        git('add','src/topic')
        git('commit','-qm','articles')
        git('push','-q','origin','main')
        before=git('rev-parse','HEAD')
        for name in [first,second,older,month+'CLAUDE.md',month+'2026-12-16_draft.md',publish.HOME]:
            (self.root/name).write_text('# Revised\n',encoding='utf8')
        (self.root/removed).unlink()
        self.assertEqual(update_articles.changes('2612'),[first,second])
        with patch.object(publish,'preflight') as pre:
            update_articles.update('2612',check=True)
            pre.assert_not_called()
        git('add',publish.HOME)
        with self.assertRaises(RuntimeError):
            update_articles.update('2612')
        git('restore','--staged',publish.HOME)
        self.assertEqual(git('rev-parse','HEAD'),before)
        with patch.object(publish,'push',side_effect=OSError('offline')):
            with self.assertRaises(OSError):
                update_articles.update('2612')
        sha=git('rev-parse','HEAD')
        self.assertNotEqual(sha,before)
        self.assertEqual(git('diff','--name-only',before,sha).splitlines(),[first,second])
        self.assertEqual(git('show','HEAD:'+first),'# Revised')
        update_articles.update('2612')
        self.assertEqual(git('ls-remote','origin','refs/heads/main').split()[0],sha)
        self.assertEqual(update_articles.changes('2606'),[older])
        with patch.object(publish,'push') as push:
            update_articles.update('2612')
            push.assert_not_called()
        self.assertEqual(git('rev-parse','HEAD'),sha)

    def test_manual_edit_stops_push(self):
        self.init_git()
        home=self.root/publish.HOME
        home.write_text('unfinished',encoding='utf-8')
        old=publish.git('rev-parse','HEAD')
        with self.assertRaises(RuntimeError):
            publish.commit('2026-12-14','src/topic/2612/2026-12-14_magnetic-thin-film-relaxation.md','test','title')
        self.assertEqual(old,publish.git('rev-parse','HEAD'))
        self.assertEqual(home.read_text('utf-8'),'unfinished')

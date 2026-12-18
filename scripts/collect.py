"""Select one unpublished cond-mat paper and prepare its feature with Codex."""
from html.parser import HTMLParser
from pathlib import Path
import secrets
import feature
import figure_review
import diagrams
import paper_rights
import shutil
import subprocess
import sys
import tempfile
from urllib.parse import urlencode
from urllib.request import Request, urlopen
import json
import xml.etree.ElementTree as ET

from catalog import identify, save_paper

ATOM = '{http://www.w3.org/2005/Atom}'
ARXIV = '{http://arxiv.org/schemas/atom}'
API = 'https://export.arxiv.org/api/query'
RECENT = 'https://arxiv.org/list/cond-mat/recent?skip=0&show=50'
HEADERS = {'User-Agent':'bussei.jp/1.0 (+https://github.com/rd070672/review.bussei)'}


def clean(value):
    return ' '.join((value or '').split())


def parse_feed(xml):
    feed = ET.fromstring(xml)
    total = feed.findtext('{http://a9.com/-/spec/opensearch/1.1/}totalResults')
    if feed.tag != ATOM+'feed' or total is None:
        raise ValueError('arXivの応答形式を確認してください')
    entries = []
    for e in feed.findall(ATOM+'entry'):
        code = identify(clean(e.findtext(ATOM+'id'))).get('arxiv_id')
        title = clean(e.findtext(ATOM+'title'))
        abstract = clean(e.findtext(ATOM+'summary'))
        if not code or not title or not abstract:
            raise ValueError('arXiv APIエラー または不完全な論文情報')
        entries.append(dict(
            arxiv_id=code, doi=identify(clean(e.findtext(ARXIV+'doi'))).get('doi'),
            title=title, abstract=abstract, journal=clean(e.findtext(ARXIV+'journal_ref')),
            authors=[clean(a.findtext(ATOM+'name')) for a in e.findall(ATOM+'author')],
            category=', '.join(c.get('term','') for c in e.findall(ATOM+'category')),
            submitted_at=e.findtext(ATOM+'published')))
    return int(total), entries


class RecentList(HTMLParser):
    def __init__(self):
        super().__init__()
        self.codes = []
        self.in_list = self.in_item = False

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == 'dl' and attrs.get('id') == 'articles':
            self.in_list = True
        if self.in_list and tag == 'dt':
            self.in_item = True
        if self.in_item and tag == 'a' and len(self.codes) < 50:
            link = attrs.get('href') or ''
            if link.startswith('/abs/'):
                code = identify(link[5:]).get('arxiv_id')
                if not code:
                    raise ValueError('cond-mat 一覧の論文IDが不正です')
                self.codes.append(code)

    def handle_endtag(self, tag):
        if tag == 'dt' or tag == 'dl':
            self.in_item = False
        if tag == 'dl':
            self.in_list = False


def recent():
    listing = RecentList()
    with urlopen(Request(RECENT, headers=HEADERS),timeout=60) as response:
        listing.feed(response.read().decode('utf-8'))
    listing.close()
    ids = listing.codes
    if len(ids)!=50 or len(set(ids))!=50:
        raise ValueError('cond-mat 一覧の先頭50件を確認できませんでした')
    params = urlencode(dict(id_list=','.join(ids),max_results=len(ids)))
    with urlopen(Request(API+'?'+params,headers=HEADERS),timeout=60) as response:
        _, items = parse_feed(response.read())
    by_id = {p['arxiv_id']:p for p in items}
    if set(by_id)!=set(ids) or len(items)!=len(ids):
        raise ValueError('arXiv APIと一覧の50件が一致しません')
    return [by_id[code] for code in ids]


def candidates(db, items):
    eligible = []
    seen = set()
    for item in items:
        keys = {item['arxiv_id'],item['doi']} - {None,''}
        if keys & seen:
            continue
        seen.update(keys)
        known = db.execute('''SELECT 1 FROM papers p WHERE (arxiv_id=? OR doi=?)
                            AND (EXISTS(SELECT 1 FROM mentions WHERE paper_id=p.id)
                            OR EXISTS(SELECT 1 FROM article_papers WHERE paper_id=p.id))''',
                           (item['arxiv_id'],item['doi'])).fetchone()
        if not known:
            eligible.append(item)
    return eligible


def store_paper(db, item):
    ids = {k:item[k] for k in ('arxiv_id','doi') if item[k]}
    pid = save_paper(db,ids,item['title'],item['category'])
    db.execute('''UPDATE papers SET arxiv_id=coalesce(arxiv_id,?),doi=coalesce(doi,?),
                  title=?, category=?, authors_json=?, journal=?, submitted_at=?, abstract=?
                  WHERE id=?''',
               (item['arxiv_id'],item['doi'],item['title'],item['category'],
                json.dumps(item['authors'],ensure_ascii=False),item['journal'],
                item['submitted_at'],item['abstract'],pid))
    return pid


def codex_binary():
    binary = shutil.which('codex.exe' if sys.platform == 'win32' else 'codex')
    if binary:
        return binary
    # A console started from Explorer does not inherit the VS Code extension PATH.
    binaries = list((Path.home()/'.vscode/extensions').glob(
        'openai.chatgpt-*/bin/windows-x86_64/codex.exe'))
    if not binaries:
        raise FileNotFoundError('Codex CLIが見つかりません。VS CodeのCodex拡張またはCLIを確認してください')
    return str(max(binaries, key=lambda p: p.stat().st_mtime))


def ask_codex(settings, prompt, fields, timeout, *, images=()):
    if settings.get('generator') != 'codex':
        raise ValueError('記事生成にはCodexを指定してください')
    schema = {'type':'object','properties':{key:{'type':'string'} for key in fields},
              'required':fields,'additionalProperties':False}
    with tempfile.TemporaryDirectory(prefix='arxiv-feature-') as tmp:
        folder = Path(tmp)
        (folder/'schema.json').write_text(json.dumps(schema), encoding='utf-8')
        cmd = [codex_binary(),'exec','--ephemeral','--ignore-user-config',
               '--sandbox','read-only','--skip-git-repo-check',
               '--disable','shell_tool','--disable','apps','--disable','plugins',
               '--output-schema','schema.json','--output-last-message','answer.json','-']
        attachments = []
        for i, image in enumerate(images, 1):
            name = f'figure{i}.png'
            (folder/name).write_bytes(image)
            attachments.extend(['--image', name])
        cmd[2:2] = attachments
        # No shell interpolation or access to the Git worktree as the working directory.
        subprocess.run(cmd, input=prompt.encode('utf-8'), cwd=folder, check=True,
                       timeout=timeout, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
        result = json.loads((folder/'answer.json').read_text('utf-8-sig'))
    return {key:result[key].strip() for key in fields}


def check_topic(content):
    root = Path(__file__).resolve().parents[1]
    node = Path.home()/'.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin/node.exe'
    exe = str(node) if node.exists() else shutil.which('node')
    if not exe:
        raise RuntimeError('記事の描画検査にはNode.jsが必要です')
    result = subprocess.run([exe,'scripts/check-topic.mjs'],cwd=root,input=content.encode('utf-8'),
                            stdout=subprocess.PIPE,timeout=240)
    if result.returncode == 2:
        field = result.stdout.decode('utf8').strip()
        if field in (*feature.SECTION_KEYS,'summary_ja','glossary','conclusion'):
            raise feature.FormatError(field,'この項目の数式をMathJaxで描画できません。式の記法だけを修正してください',math=True)
    result.check_returncode()


class CodexTimeout(TimeoutError):
    pass


class RepairLimit(ValueError):
    pass


MAX_REPAIRS = 5
FIGURE_TIMEOUT = 3 * 300


def generate(item, settings, day, *, db=None, slot=1, deadline=None, clock=None, manual=False):
    saved = None
    if db is not None:
        saved = db.execute('SELECT payload FROM daily_drafts WHERE day=? AND slot=?',(day,slot)).fetchone()

    def timeout(seconds):
        if deadline is None:
            return seconds
        remaining = int((deadline-clock()).total_seconds())
        if remaining <= 0:
            raise TimeoutError('公開時間帯を過ぎました')
        return min(remaining, seconds)

    def request(stage, prompt, fields, seconds, *, retry=False, **options):
        for attempt in range(2 if retry else 1):
            limit = timeout(seconds)
            try:
                return ask_codex(settings,prompt,fields,limit,**options)
            except subprocess.TimeoutExpired:
                message = f'{stage}でCodexの応答待ちが{limit}秒を超えました。'
                if not retry or attempt or (deadline is not None and clock() >= deadline):
                    raise CodexTimeout(message + '記事は未送信です。') from None
                print(message + '同じ工程をもう一度試します。',flush=True)

    def checkpoint():
        if db is not None:
            with db:
                db.execute('INSERT OR REPLACE INTO daily_drafts(day,slot,payload) VALUES(?,?,?)',
                           (day,slot,json.dumps(draft,ensure_ascii=False)))

    if saved:
        draft = json.loads(saved[0])
        if draft['arxiv_id'] != item['arxiv_id']:
            raise ValueError('保存原稿の主論文IDが一致しません')
        print('保存したデータから処理を再開します。',flush=True)
    else:
        guide = feature.load_guide()
        text,pool,source = feature.research(item,API,HEADERS,parse_feed)
        draft = dict(arxiv_id=item['arxiv_id'],guide=guide,text=text,pool=pool,
                     attempts=0,source=source,figure_plan='')
        checkpoint()

    pool, guide = draft['pool'], draft['guide']
    if 'article' not in draft:
        text, source = draft['text'], draft['source']
        if settings.get('visual_review'):
            if not draft['figure_plan']:
                print('作図 1/3　構図と論文の根拠を検討します（最長15分、時間切れ時は1回再試行）。',flush=True)
                design = figure_review.design_prompt(text,guide,source)
                draft['figure_plan'] = request('構図検討',design,['figure_plan'],
                                               FIGURE_TIMEOUT,retry=True)['figure_plan']
                checkpoint()
            print('作図 2/3　設計に沿って本文と図を作成します。',flush=True)
        prompt = feature.instructions(item,text,pool,guide=guide,source=source,plan=draft['figure_plan'])
        draft['article'] = request('本文と図の作成',prompt,feature.FIELDS,1200)
        checkpoint()

    article = draft['article']
    if manual:
        # An explicit --now starts a new repair budget, not a new article.
        draft['attempts'] = 0
    while True:
        try:
            content,svgs,related = feature.render(day,item,article,pool,literal,guide=guide,source=draft.get('source'))
            check_topic(content)
            if settings.get('visual_review'):
                with tempfile.TemporaryDirectory(prefix='arxiv-figures-') as tmp:
                    previews = figure_review.previews(svgs,Path(tmp),timeout(90))
                if not draft.get('figures_reviewed'):
                    print('作図 3/3　PC幅とスマホ幅で図を確認し、必要な箇所を修正します。',flush=True)
                    fields = diagrams.FIELDS[:len(svgs)]
                    changes = request('図の確認',figure_review.review_prompt(draft,svgs),
                                      fields,FIGURE_TIMEOUT,images=previews)
                    # The review cannot introduce a new reproduction or change the article.
                    for key in fields:
                        if changes[key].strip():
                            article[key] = changes[key].strip()
                    if (not svgs[1].startswith(paper_rights.PNG)
                            or len(article['figure2'].splitlines()) != 2):
                        (draft.get('source') or {}).pop('image',None)
                    draft['figures_reviewed'] = True
                    checkpoint()
                    if any(changes[key].strip() for key in fields):
                        continue  # Revalidate the replacement drawings and render both widths.
            break
        except feature.FormatError as error:
            field = error.field
            if field == 'conclusion' and not error.math:
                # If paragraph separators alone are missing, preserve every word.
                lines = [s.strip() for s in article[field].splitlines() if s.strip()]
                if len(lines)==3 and '\n\n'.join(lines) != article[field]:
                    article[field] = '\n\n'.join(lines)
                    print('総括の空行を補い、再検査します。',flush=True)
                    checkpoint()
                    continue
            if draft['attempts'] >= MAX_REPAIRS:
                raise RepairLimit(f'部分修正の上限に達しました。未投稿です。{error}') from error
            prompt = feature.repair_prompt(error,article,item,draft['text'],pool,guide,draft.get('source'))
            seconds = FIGURE_TIMEOUT if field in diagrams.FIELDS else 300
            draft['attempts'] += 1
            checkpoint()
            print(f"部分修正 {draft['attempts']}/{MAX_REPAIRS}　{error}",flush=True)
            patch = request('部分修正',prompt,[field],seconds)
            # Only this field can change, even if the generator returns additional keys.
            if patch[field].strip():
                article[field] = patch[field].strip()
            checkpoint()
    return dict(title_ja=article['title_ja'],slug=article['slug'],summary_ja=article['summary_ja'],
                content=content,svgs=svgs,related=related)


def prepare_topic(db, day, settings, deadline, clock, *, slot=1, manual=False):
    # Retain the draw across restarts, Codex timeouts and Git retries.
    key = (day, slot)
    select = 'SELECT * FROM daily_topics WHERE day=? AND slot=?'
    chosen = db.execute(select,key).fetchone()
    if not chosen:
        choices = candidates(db,recent())
        if not choices:
            return None
        with db:
            pid = store_paper(db,secrets.choice(choices))
            db.execute('INSERT INTO daily_topics(day,slot,paper_id) VALUES(?,?,?)',(*key,pid))
        chosen = db.execute(select,key).fetchone()
    if chosen['content'] and db.execute('SELECT 1 FROM daily_features WHERE day=? AND slot=?',key).fetchone():
        return chosen
    if clock() >= deadline:
        raise TimeoutError('公開時間帯を過ぎました')
    paper = db.execute('SELECT * FROM papers WHERE id=?',(chosen['paper_id'],)).fetchone()
    article = generate(paper,settings,day,db=db,slot=slot,deadline=deadline,clock=clock,manual=manual)
    # Two different papers can produce the same English filename on the same day.
    slug = article['slug']
    if db.execute('SELECT 1 FROM daily_topics WHERE day=? AND slug=? COLLATE NOCASE',
                  (day,slug)).fetchone():
        slug = slug[:78].rstrip('-') + '-' + paper['arxiv_id'].replace('.', '-')
    with db:
        db.execute('UPDATE papers SET summary_ja=?,model=? WHERE id=?',
                   (article['summary_ja'],settings['generator'],paper['id']))
        db.execute('UPDATE daily_topics SET title=?,slug=?,content=? WHERE day=? AND slot=?',
                   (article['title_ja'],slug,article['content'],*key))
        db.execute("""INSERT INTO daily_features(day,slot,arxiv_id,svg,related,extra_svgs)
                      VALUES(?,?,?,?,?,?)""",
                   (*key,paper['arxiv_id'],article['svgs'][0],json.dumps(article['related'],ensure_ascii=False),
                    json.dumps(article['svgs'][1:],ensure_ascii=False)))
        db.execute('DELETE FROM daily_drafts WHERE day=? AND slot=?',key)
    return db.execute(select,key).fetchone()


def article_refs(db,feature_row):
    ids=set()
    for item in json.loads(feature_row['related']):
        row=db.execute('SELECT id FROM papers WHERE arxiv_id=? OR doi=?',
                       (item['arxiv_id'],item['doi'])).fetchone()
        ids.add(row[0] if row else store_paper(db,item))
    return ids


def literal(text):
    # Entity-encode markup, Vue interpolation and math delimiters from external data.
    return ''.join(f'&#{ord(c)};' if c in '&<>[]{}$*_|\x60\\!~#' else c for c in clean(text))

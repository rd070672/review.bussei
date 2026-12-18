"""Local paper catalog. Requires only Python 3.10+ and SQLite."""
import csv
import hashlib
import io
import json
import re
import sqlite3
import subprocess
from contextlib import closing
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATABASE_PATH = Path('data/arxiv.sqlite3')
DATABASE = ROOT / DATABASE_PATH
DOIS = json.loads(Path(__file__).with_name('verified_dois.json').read_text('utf-8'))
# Matched to the titles and full IDs in src/arxiv/2026-03-08_{1,3}.md.
VERIFIED = {
    '2603.0535': ('2603.05350', 'A Shift-Invariant Deep Learning Framework'),
    '2603.0462': ('2603.04620', 'Moire Topological Magnetism'),
}
ARXIV = re.compile(
    r'(?:(?:0[7-9]|1[0-4])(?:0[1-9]|1[0-2])\.\d{4}|'
    r'(?:1[5-9]|[2-9]\d)(?:0[1-9]|1[0-2])\.\d{5}|'
    r'[a-z-]+(?:\.[A-Z]{2})?/\d{7})'
)


def connect(path=DATABASE):
    path.parent.mkdir(parents=True, exist_ok=True)
    db = sqlite3.connect(path, timeout=20)
    db.row_factory = sqlite3.Row
    try:
        version = db.execute('PRAGMA user_version').fetchone()[0]
        if version not in (0, 1, 2):
            raise ValueError('未対応のデータベースです')
        db.execute('PRAGMA foreign_keys=ON')
        db.execute('PRAGMA journal_mode=DELETE')
        schema = Path(__file__).with_name('schema.sql').read_text('utf-8')
        if version == 1:
            # Old databases may predate daily_features. Each old draw belongs to slot 1.
            legacy = {'daily_topics': 'day,paper_id,title,slug,content',
                      'daily_features': 'day,arxiv_id,svg,related'}
            tables = {row[0] for row in db.execute("SELECT name FROM sqlite_master WHERE type='table'")}
            old = [t for t in legacy if t in tables]
            rename = ''.join(f'ALTER TABLE {t} RENAME TO {t}_v1;' for t in old)
            with db:
                db.executescript('BEGIN IMMEDIATE;'+rename+schema)
                for table in old:
                    cols = legacy[table]
                    db.execute(f'INSERT INTO {table}({cols}) SELECT {cols} FROM {table}_v1')
                for table in reversed(old):
                    db.execute(f'DROP TABLE {table}_v1')
                if db.execute('PRAGMA foreign_key_check').fetchone():
                    raise ValueError('移行後の参照整合性エラー')
        elif version == 0 or not db.execute(
                "SELECT 1 FROM sqlite_master WHERE type='table' AND name='daily_drafts'").fetchone():
            db.executescript(schema)
        # Preserve the original overview and any queued publications from older versions.
        if 'extra_svgs' not in {r[1] for r in db.execute('PRAGMA table_info(daily_features)')}:
            db.execute("ALTER TABLE daily_features ADD COLUMN extra_svgs TEXT NOT NULL DEFAULT '[]'")
        if 'automatic' not in {r[1] for r in db.execute('PRAGMA table_info(runs)')}:
            db.execute("ALTER TABLE runs ADD COLUMN automatic INTEGER CHECK(automatic IN (0,1))")
        return db
    except Exception:
        db.close()
        raise


def identify(value, title=''):
    raw = value.strip()
    doi = re.sub(r'^(?:doi:\s*|https?://(?:dx\.)?doi\.org/)', '', raw, flags=re.I)
    if re.fullmatch(r'10\.\d{4,9}/\S+', doi):
        return {'doi': doi.lower()}
    code = re.sub(r'^(?:arxiv:\s*|https?://arxiv\.org/abs/)|v\d+$', '', raw, flags=re.I)
    if code in VERIFIED and title.startswith(VERIFIED[code][1]):
        code = VERIFIED[code][0]
    if ARXIV.fullmatch(code):
        return {'arxiv_id': code}
    if re.fullmatch(r'nature_s[\d-]+|ISBN:[\dX-]+', raw):
        return {'external_id': raw}
    return {}


def save_paper(db, ids, title, category=None):
    if not ids:
        return None
    if ids.get('external_id') and ids.get('doi'):
        db.execute('UPDATE papers SET doi=? WHERE external_id=? AND doi IS NULL',
                   (ids['doi'], ids['external_id']))
    db.execute('''INSERT INTO papers(arxiv_id,doi,external_id,title,category)
                  VALUES(?,?,?,?,?) ON CONFLICT DO NOTHING''',
               (ids.get('arxiv_id'), ids.get('doi'), ids.get('external_id'), title, category))
    rows = db.execute('''SELECT id FROM papers WHERE arxiv_id=? OR doi=? OR external_id=?''',
                      (ids.get('arxiv_id'), ids.get('doi'), ids.get('external_id'))).fetchall()
    if len(rows) != 1:
        raise ValueError(f'識別子の競合を確認してください {ids}')
    return rows[0]['id']


def parse_row(values, simple):
    r = [v.strip() for v in values]
    if simple:
        if len(r) < 6:
            raise ValueError('日次CSVの列数不足')
        # A few article titles contain commas that were not quoted.
        key, title = r[0], ','.join(r[1:-4])
        first, category, day, topic = r[-4:]
        role = 'digest'
    else:
        if len(r) < 4:
            raise ValueError('トピックCSVの列数不足')
        day, topic, key, title = r[:4]
        first = None
        pos = next((i for i in range(5, len(r)) if r[i] in ('anchor', 'related')), None)
        role = r[pos] if pos is not None else (r[5] if len(r) >= 7 else None)
        if pos == 6:
            title += ',' + r[4]
        category = r[5] if pos == 6 else (r[4] if len(r) > 4 and pos != 7 else None)
    try:
        date = datetime.strptime(day.replace('/', '-'), '%Y-%m-%d').date().isoformat()
    except ValueError:
        date = None
    ids = identify(key, title)
    notes = []
    if title in DOIS and not ids.get('doi'):
        ids['doi'] = DOIS[title]
        notes.append('Crossrefの題名と照合したDOI')
    if not ids:
        notes.append('識別子未確定')
    elif key in VERIFIED:
        notes.append('記事本文のIDで末尾の0を復元')
    if not role or not date:
        notes.append('役割または日付が不明')
    return ids, (date, topic, role, first, category, key, title,
                 json.dumps(values, ensure_ascii=False), ' / '.join(notes) or None)


def import_csv(db, path, root, refresh=False):
    raw = path.read_bytes()
    sha = hashlib.sha256(raw).hexdigest()
    name = path.relative_to(root).as_posix()
    reader = csv.reader(io.StringIO(raw.decode('utf-8-sig'), newline=''))
    header = next(reader)
    if header[0] not in ('date', 'arXiv ID'):
        raise ValueError(f'未知の列名 {name} {header}')
    records = [(i, parse_row(row, header[0] == 'arXiv ID'))
               for i, row in enumerate(reader, 2) if any(s.strip() for s in row)]
    old = db.execute('SELECT sha256,record_count FROM sources WHERE path=?', (name,)).fetchone()
    if old and old['sha256'] == sha and not refresh:
        return 0
    if old and len(records) < old['record_count']:
        raise ValueError(f'既存CSVより行数が減っています。移行中止 {name}')
    db.execute('''INSERT INTO sources(path,sha256,headers_json,record_count) VALUES(?,?,?,?)
                  ON CONFLICT(path) DO UPDATE SET sha256=excluded.sha256,
                  headers_json=excluded.headers_json, record_count=excluded.record_count,
                  imported_at=CURRENT_TIMESTAMP''',
               (name, sha, json.dumps(header, ensure_ascii=False), len(records)))
    db.execute('DELETE FROM mentions WHERE source=?', (name,))
    for i, (ids, fields) in records:
        paper = save_paper(db, ids, fields[6], fields[4])
        db.execute('INSERT INTO mentions VALUES(?,?,?,?,?,?,?,?,?,?,?,?)',
                   (name, i, paper, *fields))
    return len(records)


ARTICLE_PATH = re.compile(r'src/(?:topic|focus)/.+\.md$')
PAPER_ID = re.compile(
    r'(?:arxiv\.org/(?:abs|pdf|html)/|arxiv(?:\s*ID)?[\s：:*]*|(?:注目論文|主論文)[：: *]+)'
    r'([a-z-]+(?:\.[a-z]{2})?/\d{7}|\d{4}\.\d{4,5})(?:v\d+)?(?!\d)', re.I)
PAPER_DOI = re.compile(r'(?:doi\.org/|\bdoi\s*[:：]\s*)(10\.\d{4,9}/[-._;()/:a-z0-9+]+)', re.I)


def record_references(db, name, text):
    """Keep cited papers in the deduplication history, including unknown IDs."""
    refs = set()
    for line in text.splitlines():
        for match in PAPER_ID.finditer(line):
            code = match[1]
            label = re.search(r'\[([^\]]+)\]\(https?://(?:www\.)?arxiv\.org/(?:abs|pdf|html)/$', line[:match.start()])
            title = label[1] if label else 'arXiv:' + code
            refs.add(save_paper(db, {'arxiv_id':code}, title))
        for doi in PAPER_DOI.findall(line):
            doi = doi.rstrip('.,;*').lower()
            while doi.endswith(')') and doi.count(')') > doi.count('('):
                doi = doi[:-1]
            if doi.startswith('10.48550/arxiv.'):
                code = doi.split('arxiv.',1)[1]
                if ARXIV.fullmatch(code):
                    refs.add(save_paper(db, {'arxiv_id':code}, 'arXiv:' + code))
                    continue
            refs.add(save_paper(db, {'doi':doi}, 'doi:' + doi))
    db.executemany('INSERT OR IGNORE INTO article_papers VALUES (?,?)',[(name,pid) for pid in refs])


def sync_published(db, root, revision='refs/remotes/origin/main'):
    """Reconcile only the published tree. Edits and manual pages don't use daily slots."""
    if not (root/'.git').exists():
        return 0

    def git(*args, data=None):
        return subprocess.check_output(['git','--no-optional-locks',*args],cwd=root,input=data)

    sha = git('rev-parse','--verify',revision+'^{commit}').decode().strip()
    db.execute('''CREATE TABLE IF NOT EXISTS article_sources (
        path TEXT PRIMARY KEY REFERENCES articles(path) ON DELETE CASCADE,
        blob TEXT NOT NULL)''')
    known = dict(db.execute('SELECT path,blob FROM article_sources'))
    pending = {}
    for entry in git('ls-tree','-r','-z',sha,'--','src').decode().split('\0'):
        if not entry:
            continue
        metadata, name = entry.split('\t',1)
        mode,kind,blob = metadata.split()
        if Path(name).name.startswith(('CLAUDE','README','AGENTS')) or '/figures/' in name:
            continue
        if (kind=='blob' and mode.startswith('100') and ARTICLE_PATH.fullmatch(name)
                and known.get(name)!=blob):
            pending[name]=blob
    if not pending:
        return 0
    request = ''.join(blob+'\n' for blob in pending.values())
    blobs = io.BytesIO(git('cat-file','--batch', data=request.encode()))
    with db:
        for name,blob in pending.items():
            digest,kind,size = blobs.readline().split()
            if digest.decode()!=blob or kind!=b'blob':
                raise ValueError('Gitの原稿を取得できません '+name)
            text = blobs.read(int(size)).decode('utf-8-sig')
            blobs.read(1)
            heading = re.search(r'^#\s+(.+)$',text,re.M)
            title = heading[1].strip() if heading else Path(name).stem
            stamp = re.search(r'20\d\d-\d\d-\d\d',name) or re.search(r'20\d\d-\d\d-\d\d',text[:1000])
            date = stamp[0] if stamp else ''
            current = db.execute('SELECT status FROM articles WHERE path=?',(name,)).fetchone()
            if current and current[0]=='committed':
                continue  # finalize() owns a pending push and its retry.
            if not current:
                db.execute("""INSERT INTO articles(path,title,article_date,git_sha,status)
                              VALUES(?,?,?,?,'pushed')""",(name,title,date,sha))
            elif name in known:
                db.execute("""UPDATE articles SET title=?, article_date=coalesce(nullif(?,''),article_date),
                              git_sha=?,status='pushed' WHERE path=?""",(title,date,sha,name))
            record_references(db,name,text)
            db.execute('INSERT OR REPLACE INTO article_sources(path,blob) VALUES(?,?)',(name,blob))
    return len(pending)


def index_articles(db, root):
    """Match links in the committed site to catalog entries, excluding local drafts."""
    if not (root / '.git').exists():
        return

    def git(*args, data=None):
        return subprocess.check_output(['git', '--no-optional-locks', *args], cwd=root, input=data)

    home = git('show', 'HEAD:src/index.md').decode('utf-8')
    paths = {}
    for title, slug in re.findall(r'^\s*[-*] \[([^\n]+?)\]\(([^)#]+)\)', home, re.M):
        if re.fullmatch(r'/?[\w./-]+', slug) and '..' not in slug:
            path = 'src/' + slug.lstrip('/').removesuffix('.md') + '.md'
            if ARTICLE_PATH.fullmatch(path):
                paths[path] = title
    if not paths:
        return
    # Read the committed Markdown in one Git operation, without fetching OneDrive assets.
    request = ''.join('HEAD:'+name+'\n' for name in paths)
    blobs = io.BytesIO(git('cat-file', '--batch', data=request.encode()))
    for name, title in paths.items():
        header = blobs.readline().split()
        if len(header)!=3 or header[1]!=b'blob':
            raise ValueError('Gitにない記事 ' + name)
        text = blobs.read(int(header[-1])).decode('utf-8-sig')
        blobs.read(1)
        stamp = re.search(r'20\d\d-\d\d-\d\d', name) or re.search(r'20\d\d-\d\d-\d\d', text[:300])
        db.execute("""INSERT OR IGNORE INTO articles(path,title,article_date,status)
                      VALUES(?,?,?,'existing')""",(name,title,stamp[0] if stamp else ''))
        refs = set(re.findall(r'(?:arxiv\.org/(?:abs|pdf)/|arxiv(?:\s*ID)?[：:]\s*(?:\*\*)?\s*)'
                              r'([a-z-]+(?:\.[a-z]{2})?/\d{7}|\d{4}\.\d{4,5})', text, re.I))
        dois = re.findall(r'doi\.org/(10\.\d{4,9}/[^\s<>\]]+)', text, re.I)
        for code in refs:
            db.execute('''INSERT OR IGNORE INTO article_papers
                          SELECT ?,id FROM papers WHERE arxiv_id=?''', (name,code))
        for doi in dois:
            db.execute('''INSERT OR IGNORE INTO article_papers
                          SELECT ?,id FROM papers WHERE doi=?''', (name,doi.rstrip('.,)').lower()))


def migrate(db, root=ROOT, refresh=False):
    paths = sorted((root/'src').rglob('reported_papers.csv'))
    if not paths:
        raise FileNotFoundError('移行するCSVがありません')
    with db:
        changed = sum(import_csv(db, p, root, refresh) for p in paths)
        index_articles(db, root)
        for row in db.execute('''SELECT s.path, s.record_count, count(m.row_no) AS actual
                                 FROM sources s LEFT JOIN mentions m ON s.path=m.source
                                 GROUP BY s.path HAVING actual<>s.record_count'''):
            raise ValueError(f'移行件数不一致 {row["path"]}')
        if db.execute('PRAGMA foreign_key_check').fetchall():
            raise ValueError('参照整合性エラー')
        if db.execute('PRAGMA integrity_check').fetchone()[0] != 'ok':
            raise ValueError('データベース検証失敗')
    print('読み込み対象行数（変更ファイルのみ）', changed)
    for table in ('sources','mentions','papers','needs_review','articles','article_papers'):
        print(table, db.execute(f'SELECT count(*) FROM {table}').fetchone()[0])


if __name__ == '__main__':
    with closing(connect()) as connection:
        migrate(connection)

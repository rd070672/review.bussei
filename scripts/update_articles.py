"""Publish site changes, or limit the update to existing articles in one month."""
import argparse
import os
from contextlib import closing
import catalog
import hashlib
from pathlib import Path, PurePosixPath
import re
import subprocess
import sys
import tempfile

import publish


def month_arg(value):
    if not re.fullmatch(r'[0-9]{2}(0[1-9]|1[0-2])', value):
        raise argparse.ArgumentTypeError('年月は YYMM 形式で指定してください（例 2612）')
    return value


SITE_FILES = (publish.SIDEBAR, '.vitepress/digest.mjs', '.vitepress/home-articles.mjs', '.vitepress/math-cache.mjs',
              '.vitepress/markdown-display.mjs',
              '.vitepress/fields.mjs', '.vitepress/article-fields.json', '.vitepress/journals.json',
              '.vitepress/theme/connections.json', '.vitepress/theme/english/labels.json',
              '.vitepress/arxiv-dates.json', '.vitepress/related.mjs', '.vitepress/related-picks.json',
              '.github/update-arxiv-dates.py', '.github/workflows/deploy.yml',
              '.vitepress/ranking.mjs', '.vitepress/update-ranking.mjs', 'src/public/ranking.json',
              'src/fields/[field].paths.mjs', 'src/articles.data.mjs',
              'src/public/robots.txt', 'package.json', 'package-lock.json', 'README.md')
SITE_ROOTS = ('src', '.vitepress/theme', *SITE_FILES)
ASSETS = {'.png', '.jpg', '.jpeg', '.gif', '.svg', '.webp', '.avif', '.ico', '.pdf',
          '.woff', '.woff2', '.mp4', '.webm'}
THEME = {'.vue', '.css', '.scss', '.ts', '.js', '.mjs'}


def site_file(name):
    if os.environ.get('BUSSEI_JA_ONLY') == '1' and name.startswith('.vitepress/theme/english/'):
        return False
    if name in SITE_FILES:
        return True
    path = PurePosixPath(name)
    if any(part.startswith('.') for part in path.parts[1:]):
        return False
    if name.startswith('.vitepress/theme/'):
        return path.suffix.lower() in THEME | ASSETS
    if name.startswith(('src/review/', 'src/survey/', 'src/summary/')):
        return False
    if not name.startswith('src/'):
        return False
    if path.name in {'ARTICLE_GUIDE.md', 'index_old.md', 'AGENTS.md'} or path.name.startswith('CLAUDE'):
        return False
    return path.suffix.lower() in ASSETS | {'.md', '.vue', '.css', '.html'}


def file_bytes(name):
    page = publish.ROOT/name
    if page.is_symlink() or not page.is_file():
        raise ValueError('通常のファイルではありません '+name)
    return page.read_bytes()


def blob_id(name, raw, *, write=False):
    # Passing bytes through stdin avoids mapping files on the OneDrive volume.
    # --path preserves Git's per-file clean filters and line-ending rules.
    return publish.git('-c','core.safecrlf=false','hash-object',*(['-w'] if write else []),
                       '--path='+name,'--stdin',data=raw)


def tracked_changes(scope, site):
    # diff-files --raw only checks file metadata. In this checkout even hundreds
    # of unchanged images can have different timestamps from Git's index.
    raw = publish.git('diff-files','--raw','--no-abbrev','--no-renames',
                      '--diff-filter=AM' if site else '--diff-filter=M','-z','--',*scope)
    if not raw:
        return
    entries = raw.removesuffix('\0').split('\0')
    for i in range(0, len(entries), 2):
        meta, name = entries[i:i+2]
        if site and not site_file(name):
            continue
        old_mode, mode, old_id, _, status = meta.split()
        if status == 'A' or old_mode[1:] != mode:
            yield name
            continue
        data = file_bytes(name)
        # Most raw blobs match, including large binary assets. Only run Git's
        # filters for remaining candidates, e.g. CRLF checkouts of LF text.
        digest = hashlib.new('sha1' if len(old_id) == 40 else 'sha256')
        digest.update(f'blob {len(data)}\0'.encode('ascii'))
        digest.update(data)
        if digest.hexdigest() != old_id and blob_id(name,data) != old_id:
            yield name


def changes(month, *revisions):
    site = month is None
    scope = SITE_ROOTS if site else (f':(glob)src/topic/{month}/20??-??*.md',)
    if revisions:
        # Commit-to-commit comparisons do not need to read the working tree.
        raw = publish.git('diff','--no-renames','--name-only',
                          '--diff-filter=AM' if site else '--diff-filter=M','-z',*revisions,'--',*scope)
        return sorted(p for p in raw.split('\0') if p and (not site or site_file(p)))
    paths = set(tracked_changes(scope,site))
    if site:
        new = publish.git('ls-files','--others','--exclude-standard','-z','--',*scope)
        paths.update(p for p in new.split('\0') if p and site_file(p))
    return sorted(paths)


def verify_scope(month, parent, sha):
    edited = changes(month,parent,sha)
    all_paths = publish.git('diff','--name-only','--no-renames','-z',parent,sha)
    if not edited or set(edited)!=set(all_paths.rstrip('\0').split('\0')):
        raise RuntimeError('対象外の変更が含まれるため送信を中止します。')
    return edited


def prepare_update(month, base, paths):
    # Validate the candidate tree with a separate index. A failed object read
    # or scope check must not leave an incomplete update staged for the user.
    git = publish.git
    entries = []
    for name in paths:
        data = file_bytes(name)
        if not data or (name.endswith('.md') and not data.decode('utf-8-sig').strip()):
            raise ValueError('ファイルの内容を確認してください '+name)
        blob = blob_id(name,data,write=True)
        mode = '100755' if (publish.ROOT/name).stat().st_mode & 0o111 else '100644'
        entries.append(f'{mode} {blob}\t{name}\0')
    records = ''.join(entries).encode('utf8')
    with tempfile.TemporaryDirectory(prefix='bussei-index-') as tmp:
        index = Path(tmp)/'index'
        git('read-tree',base,index_file=index)
        git('update-index','-z','--index-info',data=records,index_file=index)
        tree = git('write-tree',index_file=index)
        if set(verify_scope(month,base,tree)) != set(paths):
            raise RuntimeError('更新対象が変わったため送信を中止しました。')
    return tree, records


def sync_articles(revision):
    # Each checkout owns its own catalog, including temporary repositories in tests.
    with closing(catalog.connect(publish.ROOT/catalog.DATABASE_PATH)) as db:
        catalog.sync_published(db, publish.ROOT, revision)


def update(month=None, *, check=False):
    if month is not None:
        month_arg(month)
    git = publish.git
    message = f'Update existing arXiv articles for {month}' if month else 'Update Bussei.jp site'
    base = git('rev-parse','HEAD')
    paths = changes(month)
    if git('diff','--cached','--name-only'):
        raise RuntimeError('ステージ済みの変更があります。内容を確認してから再実行してください。')
    if paths:
        label = f'20{month[:2]}年{month[2:]}月' if month else 'サイト全体'
        print(f'{label}の更新対象 {len(paths)}件',flush=True)
        for path in paths:
            print('  '+path, flush=True)
            page = publish.ROOT/path
            if (page.is_symlink() or not page.is_file() or not page.stat().st_size
                    or (page.suffix.lower() == '.md' and not page.read_text('utf-8-sig').strip())):
                raise ValueError('ファイルの内容を確認してください '+path)
    if check:
        if paths:
            prepare_update(month,base,paths)
            print('一時インデックスで送信前の差分照合に成功しました。',flush=True)
        print('確認のみ。コミットや送信は行いません。' if paths else '更新対象はありません。')
        return
    previous = git('log','-1','--format=%s') == message
    if not paths and not previous:
        print('更新対象はありません。')
        return
    head,remote = publish.preflight()
    if base != head:
        raise RuntimeError('編集中にブランチが更新されました。もう一度実行してください。')
    if head != remote:
        # A failed push leaves a clean worktree. Only retry our own single scoped commit.
        if not previous or git('show','-s','--format=%P',head)!=remote:
            raise RuntimeError('ローカルのmainとGitHubが一致していません。送信を中止します。')
        verify_scope(month,remote,head)
        print('前回の未送信コミットを再送します。',flush=True)
        if paths:
            print('追加の編集は再送後にもう一度実行してください。',flush=True)
        sha = head
    elif paths:
        if paths != changes(month):
            raise RuntimeError('更新対象が変わりました。もう一度実行してください。')
        tree, records = prepare_update(month,base,paths)
        sha = git('commit-tree',tree,'-p',base,'-m',message)
        if git('show','-s','--format=%P',sha)!=base or set(verify_scope(month,base,sha))!=set(paths):
            raise RuntimeError('コミットの内容が更新対象と一致しないため送信を中止します。')
        if git('rev-parse','HEAD') != base or git('diff','--cached','--name-only'):
            raise RuntimeError('作業中にGitの状態が変化しました。')
        git('update-index','-z','--index-info',data=records)
        git('update-ref','-m','commit: '+message,'refs/heads/main',sha,base)
    else:
        sync_articles(head)
        print('更新対象はありません。')
        return
    publish.push(sha)
    try:
        sync_articles(sha)
    except Exception as exc:
        raise RuntimeError(f'GitHub送信済み。SQLite同期は次回の起動時に再試行します。{exc}') from exc
    print('GitHubへ送信しました。',sha[:10])


def main():
    parser = argparse.ArgumentParser(description='サイトのページ・画像・テーマ・設定の追加と修正をGitHubに送信（削除は除外）')
    parser.add_argument('month',nargs='?',type=month_arg,
                        help='YYMMを指定すると、その月の既存記事の修正だけを送信')
    parser.add_argument('--check',action='store_true',help='対象ファイルの確認のみ')
    args = parser.parse_args()
    update(args.month,check=args.check)


if __name__ == '__main__':
    try:
        main()
    except (ValueError, RuntimeError, OSError, subprocess.SubprocessError) as exc:
        print('更新を中止しました。',exc,file=sys.stderr)
        if isinstance(exc, subprocess.CalledProcessError) and exc.returncode == 128:
            print('OneDrive上では、.git 内のファイルがオンライン専用になっていないかも確認してください。',file=sys.stderr)
        sys.exit(1)

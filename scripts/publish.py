"""Publish a topic page and its two navigation links."""
from datetime import date
import base64
import json
import os
import re
import subprocess

from catalog import ROOT
import diagrams
import paper_rights

ORIGIN = 'https://rd070672@github.com/rd070672/review.bussei.git'
HOME = 'src/index.md'
SIDEBAR = '.vitepress/config.mts'


def git(*args, data=None, index_file=None):
    env = dict(os.environ, GIT_TERMINAL_PROMPT='0', GCM_INTERACTIVE='never')
    if index_file is not None:
        env['GIT_INDEX_FILE'] = str(index_file)
    result = subprocess.run(['git','--no-optional-locks','-c','credential.interactive=false',*args],
                            input=data, cwd=ROOT, env=env, check=True,
                            stdout=subprocess.PIPE, timeout=120)
    return result.stdout.decode('utf8').strip()


def preflight():
    if (git('branch','--show-current') != 'main'
            or git('remote','get-url','--push','origin') != ORIGIN
            or git('remote','get-url','origin') != ORIGIN
            or git('config','user.name') != 'rd070672'
            or git('config','user.email') != '53816929+rd070672@users.noreply.github.com'):
        raise RuntimeError('公開先またはGitの利用者が設定と一致しません')
    if git('diff','--cached','--name-only'):
        raise RuntimeError('ステージ済みの編集があるため中止します')
    for marker in ('index.lock','MERGE_HEAD','CHERRY_PICK_HEAD','rebase-merge','rebase-apply'):
        if (ROOT/'.git'/marker).exists():
            raise RuntimeError('別のGit処理が進行中です')
    return git('rev-parse','HEAD'), git('ls-remote','--exit-code','origin','refs/heads/main').split()[0]


def topic_path(day, slug):
    if not re.fullmatch(r'[A-Za-z0-9]+(?:-[A-Za-z0-9]+)*', slug) or len(slug)>90:
        raise ValueError('記事のファイル名が不正です')
    month = date.fromisoformat(day).strftime('%y%m')
    return f'src/topic/{month}/{day}_{slug}.md'


def navigation(day, path, label):
    stamp = date.fromisoformat(day)
    month = ('January February March April May June July August September October November December'
             .split()[stamp.month-1] + f', {stamp.year}')
    slug = path[4:-3]
    if not label or re.search(r'[\x00-\x1f\[\]{}<>$*_\x60\\!~#|&]', label):
        raise ValueError('記事タイトルに使用できない記号があります')
    heading = f'### {stamp.year}年{stamp.month}月{stamp.day}日更新'
    month_group = "      { text: '"+month+"', collapsed: false, items: ["
    date_group = "        { text: '"+day+"', collapsed: false, items: ["
    link = '          { text: '+json.dumps(label,ensure_ascii=False)+", link: '/"+slug+"' },"
    result = {}
    for name in (HOME, SIDEBAR):
        source = (ROOT/name).read_bytes().decode('utf-8')
        nl = '\r\n' if '\r\n' in source else '\n'
        if name == HOME:
            marker = heading
            line = f'- [{label}]({slug})'
            if heading+nl not in source:
                marker = '## トピック記事'
                line = '\n'+heading+'\n'+line
        else:
            marker = date_group
            line = link
            if marker+nl not in source:
                marker = month_group
                line = date_group+'\n'+line+'\n        ]},'
                if marker+nl not in source:
                    marker = '    sidebar: ['
                    line = '\n'+month_group+'\n'+line+'\n      ]},'
        target = marker + nl
        if source.count(target)!=1 or slug in source:
            raise ValueError('ナビゲーションの形式または既存リンクを確認してください ' + name)
        result[name] = source.replace(target, target+line.replace('\n',nl)+nl).encode()
    return result


def commit(day, path, content, label, feature=None, *, automatic=False, notify_once=False):
    if path != topic_path(day, path.split('_',1)[-1].removesuffix('.md')):
        raise ValueError('日付と記事のパスが一致しません')
    base, remote = preflight()
    if base != remote:
        raise RuntimeError('main と GitHub が一致していません')
    if (ROOT/path).exists() or git('ls-tree',base,'--',path):
        raise FileExistsError(path)
    for name in (HOME,SIDEBAR):
        if git('hash-object','--',name) != git('rev-parse',base+':'+name):
            raise RuntimeError('手元に未公開の編集があります ' + name)
    files = navigation(day,path,label)
    files[path] = content.encode('utf-8')
    new_files = [path]
    if feature is not None:
        code = feature['arxiv_id']
        if not re.fullmatch(r'\d{4}\.\d{4,5}',code):
            raise ValueError('図の保存先を確認してください')
        svgs = [feature['svg'], *json.loads(feature['extra_svgs'])]
        # A previously validated, queued legacy article may have only overview.svg.
        if len(svgs) > len(diagrams.FILES):
            raise ValueError('図の枚数を確認してください')
        names = [f'figures/{code}/' + ('original-fig1.png' if data.startswith(paper_rights.PNG) else file)
                 for file,data in zip(diagrams.FILES,svgs)]
        if re.findall(r'!\[[^\n]*?\]\((figures/[^)]+)\)',content) != names:
            raise ValueError('本文の図と保存する画像が一致しません')
        for name,svg in zip(names,svgs):
            asset = path.rsplit('/',1)[0]+'/'+name
            if (ROOT/asset).exists() or git('ls-tree',base,'--',asset):
                raise FileExistsError(asset)
            if svg.startswith(paper_rights.PNG):
                raw = base64.b64decode(svg[len(paper_rights.PNG):],validate=True)
                if not raw.startswith(b'\x89PNG\r\n\x1a\n') or '原図を改変せず転載' not in content:
                    raise ValueError('原図または出典を確認してください')
                files[asset] = raw
            else:
                files[asset] = svg.encode('utf-8')
            new_files.append(asset)
    # Use Git's stored blobs so unrelated OneDrive placeholders stay untouched.
    entries = []
    for name, raw in files.items():
        blob = git('hash-object','-w','--stdin',data=raw if name.endswith('.png') else raw.replace(b'\r\n',b'\n'))
        entries.append(f'100644 {blob}\t{name}\n')
    if git('diff','--cached','--name-only') or git('rev-parse','HEAD')!=base:
        raise RuntimeError('作業中にGitの状態が変化しました')
    for new in new_files:
        page = ROOT/new
        page.parent.mkdir(parents=True, exist_ok=True)
        with page.open('xb') as out:
            out.write(files[new])
    for name in (HOME,SIDEBAR):
        if git('hash-object','--',name) != git('rev-parse',base+':'+name):
            raise RuntimeError('作業中に編集がありました ' + name)
        (ROOT/name).write_bytes(files[name])
    git('update-index','--index-info', data=''.join(entries).encode())
    tree = git('write-tree')
    if set(git('diff','--name-only',base,tree).splitlines()) != set(files):
        raise RuntimeError('公開対象外の差分があります')
    # Keep the subject stable for delivery_counts, even for an opted-in manual post.
    prefix = 'Auto-publish arXiv topic ' if automatic else 'Publish arXiv topic '
    message = prefix + path.split('/')[-1][:-3]
    trailer = ['-m', 'Notify-Slack: once'] if notify_once and not automatic else []
    sha = git('commit-tree',tree,'-p',base,'-m',message,*trailer)
    git('update-ref','-m','commit: '+message,'refs/heads/main',sha,base)
    return sha


def push(sha):
    head, remote = preflight()
    if head != sha:
        raise RuntimeError('公開待ちのコミットと現在のmainが異なります')
    if remote != sha:
        if remote != git('rev-parse',sha+'^'):
            raise RuntimeError('リモートに新しい変更があります')
        git('-c','push.followTags=false','push','origin',sha+':refs/heads/main')

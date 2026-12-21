"""Build one Slack message from the published Review home page. No network I/O."""
from datetime import datetime, timedelta, timezone
from html import escape
import json
from pathlib import Path
import re
import sys
from urllib.parse import quote


JST = timezone(timedelta(hours=9))
HEADING = re.compile(r'### (\d{4})年(\d{1,2})月(\d{1,2})日更新')
ENTRY = re.compile(r'- \[(.+)\]\(/?((?:topic|focus)/[\w/-]+)(?:\.md)?\)')


def articles(source, day):
    """Match the dated section, including older slugs listed under today's date."""
    selected = False
    entries = {}
    for line in source.splitlines():
        line = line.strip()
        if line.startswith('#'):
            match = HEADING.fullmatch(line)
            selected = bool(match and tuple(map(int,match.groups())) == (day.year,day.month,day.day))
        elif selected and line:
            entry = ENTRY.fullmatch(line)
            if not entry:
                raise ValueError('記事一覧の書式を確認してください。')
            title, slug = entry.groups()
            entries.setdefault(slug, title.strip())
    # New posts are prepended to the home page. Number them in publication order.
    return list(reversed(entries.items()))


def payload(source, timestamp, added):
    # Use the publishing commit's time even if deployment finishes after midnight.
    day = datetime.fromisoformat(timestamp.replace('Z','+00:00')).astimezone(JST).date()
    entries = articles(source,day)
    paths = {f'src/{slug}.md' for slug,_ in entries}
    if not paths.intersection(added):
        raise ValueError('今回追加した記事が当日の一覧にありません。誤通知を防ぐため送信を中止します。')
    blocks = [f'新しいレビュー記事を公開しました。\n日時：{day.isoformat()}']
    for i,(slug,title) in enumerate(entries,1):
        url = 'https://review.bussei.jp/' + quote(slug)
        blocks.append(f'論文-{i}\nタイトル：{escape(title,quote=False)}\nリンク：{url}')
    return {'text':'\n\n'.join(blocks),'unfurl_links':False,'unfurl_media':False}


if __name__ == '__main__':
    home = Path('src/index.md').read_text(encoding='utf-8-sig')
    result = payload(home,sys.argv[1],sys.stdin.read().splitlines())
    print(json.dumps(result,ensure_ascii=False))

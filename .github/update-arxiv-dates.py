"""Refresh the submission dates of the main papers before the Pages build."""
from datetime import date
import json
from pathlib import Path
import re
from time import sleep
from urllib.request import Request, urlopen
import xml.etree.ElementTree as ET

ROOT = Path(__file__).resolve().parents[1]
DATES = ROOT / '.vitepress/arxiv-dates.json'
ATOM = '{http://www.w3.org/2005/Atom}'
DOI = re.compile(r'^(?:[-*] )?(?:\*\*)?DOI(?!（掲載誌）).*?10\.48550/arXiv\.(\d{4}\.\d{4,5})', re.I | re.M)


def article_ids():
    for group in ('topic', 'focus'):
        for path in (ROOT / 'src' / group).rglob('*.md'):
            if path.name.startswith('CLAUDE') or 'figures' in path.parts:
                continue
            header = path.read_text('utf-8').split('\n## ', 1)[0]
            match = DOI.search(header)
            if match:
                yield match[1]


def latest_dates(ids):
    # Unversioned IDs select the latest version. Atom published is always v1.
    url = 'https://export.arxiv.org/api/query?id_list=' + ','.join(ids) + '&max_results=50'
    req = Request(url, headers={'User-Agent': 'bussei.jp/1.0 (+https://github.com/rd070672/review.bussei)'})
    with urlopen(req, timeout=20) as response:
        entries = ET.parse(response).getroot().findall(ATOM + 'entry')
    result = {}
    for entry in entries:
        code = entry.findtext(ATOM + 'id', '').split('/')[-1].split('v')[0]
        if code in ids:
            stamp = entry.findtext(ATOM + 'updated', '')
            result[code] = date.fromisoformat(stamp[:10]).isoformat()
    return result


def main():
    dates = json.loads(DATES.read_text('utf-8'))
    ids = sorted(set(article_ids()))
    for offset in range(0, len(ids), 50):
        if offset:
            sleep(3.2)
        try:
            fresh = latest_dates(ids[offset:offset+50])
        except (OSError, ET.ParseError, ValueError) as error:
            print(f'arXiv unavailable, retaining saved dates ({error})')
            break
        for code, day in fresh.items():
            dates[code] = max(dates.get(code, ''), day)
    print(f'arXiv dates available for {len(dates.keys() & set(ids))}/{len(ids)} papers')
    DATES.write_text(json.dumps(dates, indent=2, sort_keys=True) + '\n', encoding='utf-8')


if __name__ == '__main__':
    main()

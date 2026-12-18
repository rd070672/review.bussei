"""Versioned arXiv rights and figures. Never infer permission from a DOI or open access."""
import base64
from html.parser import HTMLParser
from io import BytesIO
import re
from urllib.parse import quote

ARXIV = 'https://arxiv.org/'
DISTRIBUTION = ARXIV + 'licenses/nonexclusive-distrib/1.0/'
ZERO = 'https://creativecommons.org/publicdomain/zero/1.0/'
PNG = 'data:image/png;base64,'


def license_name(url):
    if url == DISTRIBUTION:
        return 'arXiv 非独占的配信許諾'
    if url == ZERO:
        return 'CC0 1.0'
    match = re.fullmatch(r'https://creativecommons\.org/licenses/(by(?:-nc)?(?:-nd|-sa)?)/([1-4]\.\d)/', url)
    if match:
        return 'CC ' + match[1].upper() + ' ' + match[2]
    return None


def reusable(url):
    return license_name(url) in {'CC BY 4.0', 'CC BY-SA 4.0', 'CC BY-ND 4.0', 'CC0 1.0'}


def doi_link(doi):
    if not re.fullmatch(r'10\.\d{4,9}/[-._;()/:A-Za-z0-9+]+', doi):
        raise ValueError('DOIの形式を確認してください ' + doi)
    return f'[{doi}](https://doi.org/{quote(doi, safe="/-._+")})'


def metadata(code, source, journal_doi=None):
    if not re.fullmatch(r'\d{4}\.\d{4,5}', code):
        raise ValueError('arXiv IDを確認してください')
    version = source.get('version', code)
    if not re.fullmatch(re.escape(code) + r'(?:v\d+)?', version):
        raise ValueError('arXivの版が一致しません')
    url = source.get('license', '')
    name = license_name(url)
    label = f'[{name}]({url})' if name else '未確認（原図の転載なし）'
    text = '- DOI：' + doi_link('10.48550/arXiv.' + code)
    doi = source.get('doi') or journal_doi
    if doi and not doi.lower().startswith('10.48550/'):
        text += '\n- DOI（掲載誌）：' + doi_link(doi)
    return text + '\n- ライセンス：' + label


class Abstract(HTMLParser):
    def __init__(self):
        super().__init__()
        self.meta = {}
        self.rights = []
        self.versions = []

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag == 'meta' and a.get('name', '').startswith('citation_'):
            self.meta.setdefault(a['name'][9:], []).append(a.get('content', '').strip())
        if tag == 'a' and ('has_license' in a.get('class', '').split()
                           or a.get('title') == 'Rights to this article'):
            link = a.get('href', '').replace('http://', 'https://').rstrip('/') + '/'
            self.rights.append(link)

    def handle_data(self, data):
        match = re.fullmatch(r'\[v(\d+)\]', data.strip())
        if self.lasttag == 'strong' and match:
            self.versions.append(int(match[1]))


def read_abstract(raw, code):
    page = Abstract()
    page.feed(raw.decode('utf8'))
    ids = page.meta.get('arxiv_id', [])
    if len(ids) != 1 or not re.fullmatch(re.escape(code) + r'(?:v\d+)?', ids[0]) or not page.versions:
        raise ValueError('arXivの主論文と版を照合できません')
    url = page.rights[0] if len(page.rights) == 1 else ''
    return dict(version=code+'v'+str(max(page.versions)), license=url,
                doi=next(iter(page.meta.get('doi', [])), None), authors=page.meta.get('author', []))


def attribution(source, literal):
    url = source['license']
    version = source['version']
    authors = '、'.join(source['authors'])
    return (f"{literal(authors)}、[主論文の対象版]({ARXIV}abs/{version}) "
            f"[Fig. 1, p. {source['page']}]({ARXIV}pdf/{version}#page={source['page']})、"
            f"[{license_name(url)}]({url})。原図を改変せず転載。PDFから図全体を白背景のPNGとして書き出した。")


# Restrict unattended capture to a single self-contained image above its caption.
# Multi-panel collections, overlays, borrowed artwork and uncertain boundaries
# need manual review. Render the PDF page area, never an individual panel.
EXCLUSION = re.compile(
    r'copyright|©|adapted|reprinted|reproduced|permission|courtesy|licensed|'
    r'third.party|all rights reserved|taken from|(?:image|figure|fig\.?|panel|source)\s*(?:\d+\s*)?(?:from|:)\s*(?:ref|\[)|'
    r'via Wikimedia|created (?:with|in) BioRender|used (?:under|with)', re.I)


def capture(raw, source):
    if not reusable(source['license']) or not source.get('authors'):
        return None
    import pypdfium2 as pdf
    from pypdfium2 import raw as api
    doc = pdf.PdfDocument(raw)
    try:
        for index in range(min(12, len(doc))):
            page = doc[index]
            w,h = page.get_size()
            if page.get_rotation() or max(w,h) > 1200:
                continue
            text = page.get_textpage()
            body = text.get_text_bounded()
            if not re.search(r'(?im)^[ \t]*fig(?:ure|\.)\s*1\b[.:| ]', body):
                continue
            if EXCLUSION.search(body):
                return None
            objects = list(page.get_objects(max_depth=1))
            figures = [o for o in objects if o.type in (api.FPDF_PAGEOBJ_IMAGE, api.FPDF_PAGEOBJ_FORM)]
            if len(figures) != 1:
                return None
            left,bottom,right,top = figures[0].get_bounds()
            if not (0 < left < right < w and 0 < bottom < top < h
                    and right-left > w*.55 and top-bottom > 80):
                return None
            # Reject overlapping PDF objects, including separately typeset labels.
            for obj in objects:
                if obj is figures[0]:
                    continue
                x,y,r,t = obj.get_bounds()
                if x < right and r > left and y < top and t > bottom:
                    return None
            below = text.get_text_bounded(0, 0, w, bottom)
            caption = ' '.join(below.split())
            if not re.match(r'(?i)fig(?:ure|\.)\s*1\b[.:| ]',caption) or len(caption)<45:
                return None
            if not re.match(r'(?i)\s*fig(?:ure|\.)\s*1\b',text.get_text_bounded(0,max(0,bottom-36),w,bottom)):
                return None
            image = page.render(scale=3, crop=(left,bottom,w-right,h-top),
                                fill_color=(255,255,255,255))
            out = BytesIO()
            image.to_pil().convert('RGB').save(out,'PNG')
            return dict(page=index+1,caption=caption[:1000],
                        image=PNG + base64.b64encode(out.getvalue()).decode('ascii'))
    finally:
        doc.close()
    return None

"""Render declarative scientific illustrations. Only this module writes SVG markup."""
from html import escape
from math import hypot, pi, sin
import re
import unicodedata

FILES = ('overview.svg', 'innovation.svg', 'figure3.svg', 'figure4.svg')
FIELDS = [f'figure{i}' for i in range(1,5)]
COLORS = dict(blue='#2466bd', teal='#008578', orange='#d65d17', red='#bf3552',
              purple='#7252be', gray='#65768c', navy='#183854')

RULES = """figure1〜figure4は各1枚の作図指示を表す文字列。図1と図2は必須。不要なfigure3やfigure4は空文字。欠番は作らない。
図1は研究全体のイラストでsection1、図2は新規性の具体的な図解でsection4に置く。図3・4は必要に応じてsection5〜7に順に置く。各章で「図1では…」のように半角の図番号で参照し、見る場所とそこから分かることを本文中で説明する。原論文の図番号とは混同しない。
各figureの1行目は図から読み取れる関係を述べる日本語の一文（26字以内、図番号なし）。自作図の上端中央に自動表示するのでlabelで再掲しない。2行目は図を読み解くキャプション（1行、10〜240字）。図番号は自動で付く。自作図は図の説明の句点で終え、末尾に主論文リンクや模式図であることを繰り返す括弧書きを付けない。転載図の出典と許諾条件は自動で付く。以降は1行1命令、半角空白で区切る。SVG、コード、Markdownは書かない。
描画域は幅960、高さ440。左上が(0,0)、右下が(960,440)。座標・長さは整数。余白をとり、図形全体を領域内に収める。色は blue teal orange red purple gray navy から選ぶ。使える命令は以下のみ。
atom 色 x y 半径       球。原子、粒子、サイトなど
layer 色 x y 幅 高さ    左上を指定した立体的な薄膜や試料。右と上に12ずつ張り出す
cloud 色 x y 横半径 縦半径    軌道や分布を表す半透明の楕円
ring 色 x y 半径        注目部分の円
line 色 x1 y1 x2 y2    結合や補助線。破線はdash、方向やスピンはarrow、光の波はwaveで同じ書式
curve 色 x1 y1 cx1 cy1 cx2 cy2 x2 y2    2制御点の滑らかな曲線
outline 色 x1 y1 x2 y2 x3 y3 ...    3〜20頂点を結ぶ閉じた輪郭。結晶面、粒界で囲まれた領域、装置の断面など。頂点を外周順に並べる
label x y 短い日本語   文字中心の座標。1文字約19px、14文字以内、原則8文字以下。中心を上下端から16px以上離し、文字と線・他のラベルを重ねない
例（部分）「atom teal 250 240」「arrow orange 250 235 250 130」「label 250 90 局所磁気モーメント」。かぎ括弧は書かない。
論文に即して、対象の内部構造、条件の違い、観測量の変化を一つの構図で対応付ける。対照との並置、局所拡大、基準線や方向矢印、根拠のある値と単位などを組み合わせる。短いラベルは対象の近くに置き、図だけでも比較できるようにする。
1枚に図形4個以上（atom、layer、cloud、curve、wave、outlineのいずれかを含む）、ラベルは5〜10個を目安に2〜14個、計100命令以内。背景から手前の順に描く。同じ構図の使い回し、文字枠だけの工程図、実測を装った曲線は禁止。数値の根拠がない軸目盛りは描かない。
"""

# The model supplies coordinates and a palette key, never CSS or XML.
ARITY = dict(atom=3, layer=4, cloud=4, ring=3, line=4, dash=4, arrow=4, wave=4, curve=8)


def plain(text, limit):
    if not 1 <= len(text) <= limit or any(unicodedata.category(c).startswith('C') for c in text):
        raise ValueError(f'文字は1〜{limit}文字の1行にしてください')
    return escape(text)


def point(x, y):
    if not (0 <= x <= 960 and 0 <= y <= 440):
        raise ValueError('図が描画域からはみ出しています')


def shape(kind, color, values):
    if kind == 'outline':
        if not 6 <= len(values) <= 40 or len(values)%2:
            raise ValueError('輪郭には3〜20組の座標が必要です')
    elif kind not in ARITY or len(values) != ARITY[kind]:
        raise ValueError('命令名または引数の数を確認してください')
    if color not in COLORS:
        raise ValueError('命令名、色または引数の数を確認してください')
    if not all(v.isascii() and v.isdecimal() and len(v) <= 3 for v in values):
        raise ValueError('座標と長さは0〜960の整数にしてください')
    x,y,*args = map(int,values)
    point(x,y)
    ink = COLORS[color]
    if kind in ('atom','ring','cloud'):
        rx,ry = args[0],args[-1]
        if min(rx,ry) < 2:
            raise ValueError('半径は2以上です')
        point(x-rx,y-ry)
        point(x+rx,y+ry)
        if kind == 'atom':
            return f'<circle cx="{x}" cy="{y}" r="{rx}" fill="url(#ball-{color})" stroke="{ink}"/>'
        if kind == 'ring':
            return f'<circle cx="{x}" cy="{y}" r="{rx}" fill="none" stroke="{ink}" stroke-width="4"/>'
        return (f'<ellipse cx="{x}" cy="{y}" rx="{rx}" ry="{ry}" fill="{ink}" '
                f'fill-opacity=".19" stroke="{ink}" stroke-width="2"/>')
    if kind == 'layer':
        w,h = args
        if min(w,h) < 4:
            raise ValueError('層の幅と高さは4以上です')
        point(x+w+12,y-12)
        point(x+w,y+h)
        return (f'<g fill="{ink}" stroke="{ink}" stroke-width="1.5">'
                f'<rect x="{x}" y="{y}" width="{w}" height="{h}" fill-opacity=".30"/>'
                f'<path d="M{x} {y}l12 -12h{w}l-12 12Z" fill-opacity=".15"/>'
                f'<path d="M{x+w} {y}l12 -12v{h}l-12 12Z" fill-opacity=".60"/></g>')
    for i in range(0,len(args),2):
        point(*args[i:i+2])
    u,v=args[-2:]
    if kind=='outline':
        points = ' '.join(values)
        return (f'<polygon points="{points}" fill="{ink}" fill-opacity=".15" '
                f'stroke="{ink}" stroke-width="3"/>')
    if kind=='curve':
        d = f'M{x} {y} C'+' '.join(values[2:])
    elif kind=='wave':
        length = hypot(u-x,v-y)
        if length < 30:
            raise ValueError('波の長さは30以上です')
        points=[]
        for i in range(81):
            a = 9*sin(i*pi/10)/length
            px = x+(u-x)*i/80-(v-y)*a
            py = y+(v-y)*i/80+(u-x)*a
            point(px,py)
            points.append(f'{px:.1f},{py:.1f}')
        d='M'+' '.join(points)
    else:
        d=f'M{x} {y} L{u} {v}'
    extra = {'dash':'stroke-dasharray="9 9"', 'arrow':f'marker-end="url(#tip-{color})"'}.get(kind,'')
    width = 3 if kind in ('line','dash') else 5
    return f'<path d="{d}" stroke="{ink}" stroke-width="{width}" fill="none" {extra}/>'


def illustration(spec, number, *, drawings=None):
    rows = [s.strip() for s in spec.splitlines() if s.strip()]
    if not 8 <= len(rows) <= 102:
        raise ValueError('タイトル、説明、4個以上の図形と2個以上のラベルが必要です（100命令以内）')
    title,caption = rows[:2]
    plain(title,26)
    plain(caption,240)
    if not any('\u3041' <= ch <= '\u9fff' for ch in title) or re.match(r'図\s*\d',title):
        raise ValueError('図のタイトルは図番号を付けずに日本語の一文で記してください')
    if len(caption)<10 or any(c in title+caption for c in '<>[]') or '://' in title+caption:
        raise ValueError('題名・説明にタグやリンクは使わず、説明は10字以上にしてください')
    art, labels, positions, kinds = [], [], [], set()
    for n,row in enumerate(rows[2:],3):
        try:
            if row.startswith('label '):
                _,x,y,text = row.split(maxsplit=3)
                x,y=int(x),int(y)
                point(x,y)
                label = plain(text,14)
                half = sum(10 if unicodedata.east_asian_width(c) in 'WFA' else 6 for c in text)
                if half>468 or not (16<=y<=424):
                    raise ValueError('ラベルが画面外です')
                x=max(half+12,min(x,948-half))
                if any(abs(x-u)<half+other+5 and abs(y-v)<25 for u,v,other in positions):
                    raise ValueError('ラベル同士の間隔を広げてください')
                positions.append((x,y,half))
                labels.append(f'<text x="{x}" y="{y+7}">{label}</text>')
            else:
                kind,color,*values=row.split()
                kinds.add(kind)
                art.append(shape(kind,color,values))
        except ValueError as exc:
            raise ValueError(f'作図指示の{n}行目　{exc}') from exc
    if len(set(art))<4 or not kinds.intersection(('atom','layer','cloud','curve','wave','outline')):
        raise ValueError('文字や矢印だけでなく、対象の形が分かる4個以上の異なる図形を描いてください')
    if not 2<=len(labels)<=14:
        raise ValueError('ラベルは2〜14個です')
    if drawings is not None:
        # Compare geometry, ignoring the title, caption, labels and command order.
        signature = frozenset(art)
        if signature in drawings:
            raise ValueError('別の図と同じ構図です。違いが分かる別の視点で描いてください')
        drawings.add(signature)
    defs = ''.join(
        f'<radialGradient id="ball-{c}" cx=".32" cy=".26" r=".78">'
        f'<stop stop-color="#fff"/><stop offset=".55" stop-color="{ink}"/>'
        f'<stop offset="1" stop-color="{ink}"/></radialGradient>'
        f'<marker id="tip-{c}" markerWidth="4" markerHeight="4" refX="4" refY="2" orient="auto">'
        f'<path d="M0 0L4 2L0 4Z" fill="{ink}"/></marker>'
        for c,ink in COLORS.items() if any(f'-{c})' in tag for tag in art))
    svg = (f'<svg xmlns="http://www.w3.org/2000/svg" width="960" height="520" viewBox="0 0 960 520" '
           f'role="img" aria-labelledby="title desc"><title id="title">{escape(title)}</title>'
           f'<desc id="desc">{escape(caption)}</desc><defs>{defs}</defs>'
           '<rect width="960" height="520" rx="18" fill="#f5f8fc"/>'
           '<g font-family="Yu Gothic, Hiragino Sans, Meiryo, sans-serif" font-weight="700" fill="#183854">'
           f'<text x="480" y="43" text-anchor="middle" font-size="20">{escape(title)}</text>'
           '<path d="M32 64H928" stroke="#ccd9e8" stroke-width="2"/>'
           '<g transform="translate(0 76)" stroke-linecap="round" stroke-linejoin="round">'
           + ''.join(art) + '<g text-anchor="middle" font-size="19.2" paint-order="stroke" stroke="#f5f8fc" '
           'stroke-width="3">' + ''.join(labels) + '</g></g></g></svg>\n')
    return title, caption, svg

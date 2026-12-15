"""Jewish (Targumic, Talmudic) Aramaic and Rabbinic Hebrew: Jastrow's dictionary.

Source: Marcus Jastrow, A Dictionary of the Targumim, the Talmud Babli and
Yerushalmi, and the Midrashic Literature (1903; public domain), as digitized
by Sefaria (lexicon_entry collection of the Sefaria database export).

Targum word forms: every distinct word of the Targumim on the site (tg, tgpj)
is matched at build time against Jastrow's headwords by stripping proclitics
(ו ד ב ל מ כ) and common endings, with Aramaic entries ("ch.") preferred.
The resulting candidates are approximate; the page says so.
"""
import collections
import glob
import html
import json
import os
import re

from .common import LangWriter, esc

HEB_ORDER = list('אבגדהוזחטיכלמנסעפצקרשת')
FINALS = str.maketrans('ךםןףץ', 'כמנפצ')


def cons(s):
    """consonantal key: Hebrew letters only, final forms normalised"""
    s = re.sub(r'[^א-ת]', '', s)
    return s.translate(FINALS)


def clean_hw(h):
    h = re.sub(r'\s*[IVX]+\b', '', h)
    h = re.sub(r'\s*[²³⁴⁵⁶⁷⁸⁹¹⁰]+', '', h)
    return h.replace('*', '').strip()


A_RX = re.compile(r'<a\b[^>]*data-ref="([^"]*)"[^>]*>(.*?)</a>', re.S)


def fix_html(h):
    """Sefaria markup -> site markup. Jastrow cross refs become in-app links."""
    def rep(m):
        ref, txt = html.unescape(m.group(1)), m.group(2)
        txt = re.sub(r'<a\b[^>]*>|</a>', '', txt)
        if ref.startswith('Jastrow, '):
            hw = re.sub(r'\s+\d+$', '', ref[len('Jastrow, '):])
            return f'<a class="xr" data-lx="tmr" data-hw="{esc(clean_hw(hw))}">{txt}</a>'
        return f'<span class="bb" title="{esc(ref)}">{txt}</span>'
    h = A_RX.sub(rep, h)
    h = re.sub(r'<span dir="rtl">', '<span class="h">', h)
    h = re.sub(r'<(?!/?(i|b|span|a|sup|sub|br)\b)[^>]+>', '', h)
    h = re.sub(r'\s+', ' ', h)
    return h.strip()


def senses_html(senses, depth=0):
    out = ''
    for s in senses or []:
        part = ''
        if s.get('num'):
            part += f'<b class="sn">{esc(s["num"])}</b> '
        g = s.get('grammar') or {}
        if g.get('verbal_stem'):
            part += f'<i class="stem">{esc(g["verbal_stem"])}</i> '
        if g.get('binyan_form'):
            part += '<span class="h">' + ', '.join(esc(x) for x in g['binyan_form']) + '</span> '
        if s.get('definition'):
            part += fix_html(s['definition'])
        if s.get('senses'):
            part += senses_html(s['senses'], depth + 1)
        out += f'<div class="s l{min(depth + 1, 3)}">{part}</div>' if (depth or s.get('num') or g) else part + ' '
    return out


SKIP_I = re.compile(r'^(pi|pa|af|hif|hof|nif|ithpa|ithpe|ithpol|hithpa|nithpa|pe|pu|ithpalp|pilp|pol|nithpol|hithpol|'
                    r'pl|sing|fem|masc|f|m|ib|a|cmp|v|s|sq|esp|et|al|l\.\s*c|q\.\s*v|var|corr|interch|denom|adj|adv|'
                    r'part|inf|imper|fut|prep|conj|n\.\s*pr|ch|h|b\.\s*h|Targ|Talm|Yalk)\.?$', re.I)


def first_gloss(entry):
    txt = ' '.join(s.get('definition', '') for s in _walk(entry.get('content', {}).get('senses') or []))
    for m in re.finditer(r'<i>([^<]{2,90})</i>', txt):
        g = html.unescape(m.group(1)).strip(' .,;:')
        if len(g) < 3 or SKIP_I.match(g) or re.search(r'[\u0590-\u05ff]', g):
            continue
        return g
    m = re.match(r'\s*[,(]?\s*v\. <a[^>]*>([^<]+)</a>', txt)
    if m:
        return 'see ' + m.group(1)
    return ''


def _walk(senses):
    for s in senses:
        yield s
        yield from _walk(s.get('senses') or [])


PREFIXES = ['', 'ו', 'ד', 'ב', 'ל', 'מ', 'כ', 'וד', 'וב', 'ול', 'ומ', 'וכ', 'דב', 'דל', 'דמ', 'דכ', 'ודב', 'ודל',
            'ודמ', 'ה', 'וה', 'מד', 'כד', 'וכד', 'למ', 'ולמ', 'בד']
SUFFIXES = ['', 'א', 'יא', 'תא', 'ין', 'ון', 'ן', 'ה', 'יה', 'הא', 'הי', 'הון', 'יהון', 'כון', 'יכון', 'נא', 'נן',
            'ני', 'ך', 'יך', 'כ', 'י', 'ת', 'תי', 'ית', 'תון', 'תן', 'ו', 'ואה', 'יתא', 'ותא', 'ות', 'ייא', 'אה', 'נה',
            'ינון', 'יכי', 'נון', 'הין', 'הן']
VERB_PRE = ['', 'י', 'ת', 'א', 'נ', 'את', 'אית', 'ית', 'תת', 'יתת', 'מת', 'אתת', 'ל', 'מ']


def candidates(w, keys):
    """Jastrow headword keys this consonantal form may belong to, best first."""
    out = []
    seen = set()

    def add(k, cost):
        if k in keys and k not in seen:
            seen.add(k)
            out.append((cost, k))
    add(w, 0)
    for p in PREFIXES:
        if not w.startswith(p):
            continue
        r = w[len(p):]
        if len(r) < 2:
            continue
        for s in SUFFIXES:
            if s and not r.endswith(s):
                continue
            b = r[:len(r) - len(s)] if s else r
            if len(b) < 2:
                continue
            cost = len(p) * 1.2 + len(s)
            add(b, cost)
            add(b + 'א', cost + 0.5)        # emphatic headword
            add(b.replace('ו', ''), cost + 1)  # plene/defective
            add(b.replace('י', ''), cost + 1)
            if len(b) >= 3 and b[-1] in 'אהיות':          # III-weak verbs: הות -> הוא / הוי
                add(b[:-1] + 'א', cost + 1.2)
                add(b[:-1] + 'י', cost + 1.3)
            for vp in VERB_PRE[1:]:
                if b.startswith(vp) and len(b) - len(vp) >= 2:
                    add(b[len(vp):], cost + len(vp) * 0.8 + 0.5)
    out.sort()
    return [k for _, k in out[:6]]


def build(site_data, dl, out_root):
    import bson
    path = os.path.join(dl, 'sefaria/dump/sefaria/lexicon_entry.bson')
    J = [x for x in bson.decode_file_iter(open(path, 'rb')) if x.get('parent_lexicon') == 'Jastrow Dictionary']
    J.sort(key=lambda x: x.get('rid', ''))
    W = LangWriter(out_root, 'tmr', {
        'name': 'Jewish Aramaic (Targum, Talmud) · Jastrow', 'script': 'hebrew', 'dir': 'rtl', 'font': 'he',
        'sources': [
            {'name': 'Jastrow, A Dictionary of the Targumim, the Talmud Babli and Yerushalmi, and the Midrashic Literature (1903)',
             'by': 'Sefaria (digitization)', 'url': 'https://www.sefaria.org/Jastrow', 'license': 'Public domain'},
            {'name': 'Word forms: Targumim on this site (Sefaria)', 'by': 'Sefaria', 'url': 'https://www.sefaria.org',
             'license': 'see the Targum texts'},
        ],
        'columns': ['headword', 'gloss', ''],
        'note': 'Targum words are matched to Jastrow by stripping prefixes and endings: the suggestions are approximate.',
    })
    keys = collections.defaultdict(list)
    for x in J:
        hw = clean_hw(x['headword'])
        ch = 'Aram.' if (x.get('language_code') or '').strip().startswith('ch') else ''
        body = ''
        if x.get('language_code'):
            body += f'<span class="gr">{esc(x["language_code"].strip())}</span> '
        if x.get('language_reference'):
            body += fix_html(x['language_reference']) + ' '
        alts = [a.get('word') if isinstance(a, dict) else a for a in x.get('alt_headwords') or []]
        alts = [a for a in alts if a]
        if alts:
            body += '<span class="h">' + ', '.join(esc(a) for a in alts) + '</span> '
        if x.get('plural_form'):
            body += '<span class="gr">pl.</span> <span class="h">' + ', '.join(esc(p) for p in x['plural_form']) + '</span> '
        body += senses_html(x.get('content', {}).get('senses'))
        body = f'<div class="ent">{body.strip()}</div>'
        hws = [p for p in re.split(r'[,\s]+', hw) if cons(p)]
        c = cons(hws[0]) if hws else ''
        alts = hws[1:] + alts
        letter = c[:1] if c else '?'
        i = W.add(hw, first_gloss(x), body, letter, (x.get('rid', ''),), extra=[ch])
        if c:
            keys[c].append((0 if ch else 1, i))
        for a in alts:
            ca = cons(a)
            if ca and ca != c:
                keys[ca].append((2, i))
    for k in keys:
        keys[k].sort()
    # Targum word forms
    words = collections.Counter()
    for corp in ('tg', 'tgpj'):
        for fp in glob.glob(os.path.join(site_data, corp, '*.json')):
            if fp.endswith('index.json'):
                continue
            d = json.load(open(fp, encoding='utf8'))
            for t in d['v'].values():
                for w in t.split():
                    c = cons(w)
                    if c:
                        words[c] += 1
    forms = {}
    hit = 0
    for w, n in words.items():
        cand = candidates(w, keys)
        if cand:
            ids = []
            for k in cand:
                for _, i in keys[k][:3]:
                    if i not in ids:
                        ids.append(i)
            forms[w] = ids[:8]
            hit += n
    # headword keys too, so typed headwords resolve without the Targum
    for k, v in keys.items():
        forms.setdefault(k, [i for _, i in v[:8]])
    meta = W.write(HEB_ORDER, forms=forms, form_key=lambda f: f[0])
    print('tmr', meta['n'], 'entries;', f'{len(words)} Targum forms, {100 * hit / sum(words.values()):.1f}% of tokens with candidates')

"""Greek lexicon for the Septuagint vocabulary.

ids = LXX lemma indexes (site/data/lxx/lemmas.json), so a clicked LXX word
opens its entry directly. Each entry combines:
  Dodson (public domain)             short gloss, by Strong's number / lemma
  Abbott-Smith, Manual Greek Lexicon of the NT (public domain, TEI by the
        translatable-exegetical-tools project)
  Liddell-Scott-Jones (Perseus Digital Library, CC BY-SA 4.0)
Attested paradigm: every form of the lemma in the LXX with its parsing.
"""
import csv
import glob
import json
import os
import re
import unicodedata

from .common import LangWriter, esc, nfc, strip_marks, squeeze
from .tei import beta, entry_html, iter_entries

GREEK_ORDER = list('ΑΒΓΔΕΖΗΘΙΚΛΜΝΞΟΠΡΣΤΥΦΧΨΩ')


def gkey(s):
    """accent/breathing-insensitive lowercase key"""
    s = strip_marks(nfc(s)).lower().replace('ς', 'σ')
    return re.sub(r'[^α-ω]', '', s)


def drop_enclitic_accent(s):
    """ἐποίησά (accent thrown back from an enclitic) -> ἐποίησα"""
    d = unicodedata.normalize('NFD', s)
    acc = [i for i, c in enumerate(d) if c in '\u0301\u0300\u0342']
    if len(acc) >= 2 and d[acc[-1]] == '\u0301':
        d = d[:acc[-1]] + d[acc[-1] + 1:]
    return nfc(d)


def letter_of(s):
    k = gkey(s)
    return k[0].upper() if k else '?'


PRON = {'μου': 'ἐγώ', 'μοι': 'ἐγώ', 'με': 'ἐγώ', 'ἐμοῦ': 'ἐγώ', 'ἐμοί': 'ἐγώ', 'ἐμέ': 'ἐγώ', 'ἡμεῖς': 'ἐγώ',
        'ἡμῶν': 'ἐγώ', 'ἡμῖν': 'ἐγώ', 'ἡμᾶς': 'ἐγώ', 'σου': 'σύ', 'σοι': 'σύ', 'σε': 'σύ', 'ὑμεῖς': 'σύ',
        'ὑμῶν': 'σύ', 'ὑμῖν': 'σύ', 'ὑμᾶς': 'σύ'}


def variants(l):
    """Other spellings under which LSJ may list an LXX lemma."""
    k = gkey(l)
    out = []
    p = PRON.get(strip_marks(nfc(l)).lower()) or PRON.get(nfc(l))
    if p:
        out.append(gkey(p))
    for a, b in (('ομαι', 'ω'), ('ουμαι', 'εω'), ('ημι', 'ημι')):
        if k.endswith(a):
            out.append(k[:-len(a)] + b)
    if 'γιν' in k:
        out.append(k.replace('γιν', 'γιγν'))
    if 'ττ' in k:
        out.append(k.replace('ττ', 'σσ'))
    if k.endswith('ως'):
        out += [k[:-2] + 'ος', k[:-2] + 'ης', k[:-2] + 'υς']
    if k.endswith('ον'):
        out.append(k[:-2] + 'ος')
    if k.endswith('υω'):
        out.append(k[:-2] + 'υμι')
    if k.endswith('ματα') or k.endswith('οντα'):
        out.append(k[:-1] + 'ς')
    return [x for x in out if x != k]


def build(site_data, dl, out_root):
    lem = json.load(open(os.path.join(site_data, 'lxx/lemmas.json'), encoding='utf8'))
    by_key = {}
    for i, (l, g, s) in enumerate(lem):
        by_key.setdefault(nfc(l), []).append(i)

    # --- Dodson (by Strong's number and by lemma)
    dod_s, dod_l = {}, {}
    p = os.path.join(dl, 'biblicalhumanities_Dodson-Greek-Lexicon/dodson.csv')
    with open(p, encoding='utf8') as f:
        rd = csv.reader(f, delimiter='\t')
        next(rd)
        for row in rd:
            if len(row) < 5:
                continue
            sn, _, word, brief, full = row[:5]
            w = beta(word.split(',')[0].strip())
            rec = (nfc(w), brief.strip(), full.strip())
            dod_s['G' + str(int(sn))] = rec
            dod_l.setdefault(gkey(w), rec)

    # --- Abbott-Smith (by Strong's number and lemma)
    as_s, as_l = {}, {}
    p = os.path.join(dl, 'translatable-exegetical-tools_Abbott-Smith/abbott-smith.tei.xml')
    for el in iter_entries(p, 'entry'):
        n = el.get('n') or ''
        lemma, _, sn = n.partition('|')
        h = entry_html(el)
        if sn:
            as_s[sn.strip()] = h
        as_l.setdefault(gkey(lemma), h)

    # --- LSJ (by exact lemma, then by accentless key)
    want_exact = set(by_key)
    want_key = {gkey(l) for l in by_key} | {v for l in by_key for v in variants(l)}
    lsj_x, lsj_k = {}, {}
    for path in sorted(glob.glob(os.path.join(dl, 'PerseusDL_lexica/CTS_XML_TEI/perseus/pdllex/grc/lsj/*.xml')),
                       key=lambda x: int(re.search(r'eng(\d+)', x).group(1))):
        for el in iter_entries(path):
            key = el.get('key') or ''
            u = nfc(beta(re.sub(r'\d+$', '', key)))
            k = gkey(u)
            if u not in want_exact and k not in want_key:
                continue
            h = entry_html(el, greek_beta=True)
            if u in want_exact:
                lsj_x.setdefault(u, []).append(h)
            lsj_k.setdefault(k, []).append(h)

    # --- attested forms from the LXX text
    para = {}
    forms = {}
    for fp in glob.glob(os.path.join(site_data, 'lxx/*.json')):
        bn = os.path.basename(fp)
        if bn in ('index.json', 'lemmas.json', 'search.json'):
            continue
        d = json.load(open(fp, encoding='utf8'))
        for words in d['v'].values():
            for w in words:
                surf = re.sub(r'[^\ẁ-ͯἀ-῿Ͱ-Ͽ]', '', nfc(w[0]))
                if not surf:
                    continue
                li, m = w[1], w[2] or ''
                pk = para.setdefault(li, {})
                pk[(surf, m)] = pk.get((surf, m), 0) + 1
                fk = gkey(surf)
                if fk:
                    s = forms.setdefault(fk, set()); s.add(li)
    para_out = {li: sorted([[f, m, n] for (f, m), n in d.items()], key=lambda x: (x[1], -x[2]))
                for li, d in para.items()}
    forms_out = {k: sorted(v) for k, v in forms.items()}

    W = LangWriter(out_root, 'grc', {
        'name': 'Greek (Septuagint)', 'script': 'greek', 'dir': 'ltr', 'font': 'gr',
        'sources': [
            {'name': 'Liddell–Scott–Jones Greek-English Lexicon', 'by': 'Perseus Digital Library',
             'url': 'https://github.com/PerseusDL/lexica', 'license': 'CC BY-SA 4.0'},
            {'name': 'Abbott-Smith, A Manual Greek Lexicon of the New Testament (1922)',
             'by': 'translatable-exegetical-tools', 'url': 'https://github.com/translatable-exegetical-tools/Abbott-Smith',
             'license': 'Public domain'},
            {'name': "Dodson, Greek Lexicon", 'by': 'biblicalhumanities',
             'url': 'https://github.com/biblicalhumanities/Dodson-Greek-Lexicon', 'license': 'Public domain'},
            {'name': 'Attested forms and glosses: LXX Rahlfs 1935 with morphology', 'by': 'CenterBLC',
             'url': 'https://github.com/CenterBLC/LXX', 'license': 'CC BY-NC 4.0'},
        ],
        'columns': ['lemma', 'gloss', 'Strong'],
    })
    stats = {'dod': 0, 'as': 0, 'lsj': 0}
    for i, (l, g, s) in enumerate(lem):
        k = gkey(l)
        parts = []
        dd = dod_s.get(s) if s else None
        if not dd or gkey(dd[0]) != k:
            dd = dod_l.get(k) or dd
        if dd:
            stats['dod'] += 1
            parts.append(f'<section class="src"><h4>Dodson</h4><div>{esc(dd[2] or dd[1])}</div></section>')
        a = as_s.get(s) if s else None
        if a is None:
            a = as_l.get(k)
        if a:
            stats['as'] += 1
            parts.append(f'<section class="src"><h4>Abbott-Smith</h4>{a}</section>')
        ls = lsj_x.get(nfc(l)) or lsj_k.get(k)
        if not ls:
            for v in variants(l):
                ls = lsj_k.get(v)
                if ls:
                    break
        if ls:
            stats['lsj'] += 1
            parts.append('<section class="src"><h4>Liddell–Scott–Jones</h4>' + ''.join(f'<div class="ent">{h}</div>' for h in ls[:3]) + '</section>')
        body = ''.join(parts)
        W.add(l, g, body, letter_of(l), (gkey(l), l), extra=[s])
    meta = W.write(GREEK_ORDER, forms=forms_out, para=para_out, form_key=lambda f: f[0])
    print('grc', meta['n'], 'entries', stats, len(forms_out), 'forms')

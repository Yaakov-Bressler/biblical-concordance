"""Latin lexicon for the Clementine Vulgate.

Whitaker's Words (DICTLINE/INFLECTS/UNIQUES/ADDONS, free for any use) provides
stems, inflection tables and short English meanings; the analyser below is a
small Python re-implementation of the Words lookup (stem + ending + enclitic).
Every distinct Vulgate word form is analysed at build time, so a click on a
Vulgate word resolves to dictionary entries with a full parsing. Entries for
the lemmas found in the Vulgate get the full Lewis & Short article (Perseus
Digital Library, CC BY-SA 4.0). The page generates full paradigms from the
stems + inflects.json (see lexica.js).
"""
import collections
import glob
import json
import os
import re

from .common import LangWriter, dump, esc, strip_marks
from .tei import entry_html, iter_entries

LATIN_ORDER = list('ABCDEFGHIKLMNOPQRSTUXYZ')
FREQ = {c: i for i, c in enumerate('ABCDEFGHIJKLMNOPQRSTUVWXYZ')}


def norm(s):
    """Matching key: lowercase, j->i, v->u, ae/oe ligatures, diaeresis, macrons."""
    s = s.replace('æ', 'ae').replace('Æ', 'Ae').replace('œ', 'oe').replace('Œ', 'Oe')
    s = strip_marks(s).lower()
    return s.replace('j', 'i').replace('v', 'u')


# ---------------------------------------------------------------- parse Words data
POS_FIELDS = {  # dictionary-line fields after POS
    'N': ['which', 'var', 'gender', 'kind'], 'PRON': ['which', 'var', 'kind'], 'PACK': ['which', 'var', 'kind'],
    'ADJ': ['which', 'var', 'comp'], 'NUM': ['which', 'var', 'kind', 'value'], 'V': ['which', 'var', 'kind'],
    'ADV': ['comp'], 'PREP': ['case'], 'CONJ': [], 'INTERJ': [],
}
INFL_FIELDS = {
    'N': ['which', 'var', 'case', 'num', 'gender'], 'PRON': ['which', 'var', 'case', 'num', 'gender'],
    'ADJ': ['which', 'var', 'case', 'num', 'gender', 'comp'],
    'NUM': ['which', 'var', 'case', 'num', 'gender', 'kind'],
    'V': ['which', 'var', 'tense', 'voice', 'mood', 'person', 'num'],
    'VPAR': ['which', 'var', 'case', 'num', 'gender', 'tense', 'voice', 'ppl'],
    'SUPINE': ['which', 'var', 'case', 'num', 'gender'],
    'ADV': ['comp'], 'PREP': ['case'], 'CONJ': [], 'INTERJ': [],
}


def read_dictline(path):
    entries = []
    for ln in open(path, encoding='latin-1'):
        ln = ln.rstrip('\n')
        if len(ln) < 80:
            continue
        stems = [ln[i * 19:(i + 1) * 19].strip() for i in range(4)]
        rest = ln[76:]
        m = re.match(r'(\S+)\s+(.*?)\s*([A-Z] [A-Z] [A-Z] [A-Z] [A-Z]) (.*)$', rest)
        if not m:
            continue
        pos, codes, flags, mean = m.groups()
        toks = codes.split()
        e = {'pos': pos, 'stems': stems, 'flags': flags.split(), 'mean': mean.strip()}
        for k, v in zip(POS_FIELDS.get(pos, []), toks):
            e[k] = v
        for k in ('which', 'var'):
            if k in e:
                e[k] = int(e[k]) if e[k].isdigit() else 0
        if e['mean'].startswith('|') and entries:
            prev = entries[-1]
            if prev['stems'] == stems and prev['pos'] == pos:
                prev['mean'] += ' ' + e['mean'].lstrip('|')
                continue
        entries.append(e)
    return entries


def read_inflects(path):
    infl = []
    for ln in open(path, encoding='latin-1'):
        ln = ln.split('--')[0].strip()
        if not ln:
            continue
        t = ln.split()
        pos = t[0]
        if pos not in INFL_FIELDS:
            continue
        names = INFL_FIELDS[pos]
        body = t[1:]
        rec = {'pos': pos}
        for k, v in zip(names, body):
            rec[k] = v
        tail = body[len(names):]
        # tail: stemkey len [ending] age freq
        if len(tail) >= 5:
            rec['key'], ln_, rec['end'], rec['age'], rec['freq'] = int(tail[0]), int(tail[1]), tail[2], tail[3], tail[4]
        elif len(tail) == 4:
            rec['key'], ln_, rec['age'], rec['freq'] = int(tail[0]), int(tail[1]), tail[2], tail[3]
            rec['end'] = ''
        else:
            continue
        for k in ('which', 'var'):
            if k in rec:
                rec[k] = int(rec[k])
        infl.append(rec)
    return infl


def read_uniques(path):
    lines = [l.rstrip('\n') for l in open(path, encoding='latin-1') if l.strip()]
    res = []
    for i in range(0, len(lines) - 2, 3):
        form, ana, mean = lines[i].strip(), lines[i + 1].split(), lines[i + 2].strip()
        res.append((form, ana, mean))
    return res


# ---------------------------------------------------------------- analyser
DPOS = {'VPAR': 'V', 'SUPINE': 'V'}
ENCLITICS = ['que', 'ne', 've', 'cum', 'met', 'pte', 'ce']
PACK_TACKONS = ['cumque', 'cunque', 'dam', 'nam', 'piam', 'que', 'vis', 'libet', 'lubet', 'quam', 'cum']


class Analyser:
    def __init__(self, entries, infl):
        self.E = entries
        self.by_stem = collections.defaultdict(list)   # (dpos, stemkey, stem) -> entry idx
        for i, e in enumerate(entries):
            for k, s in enumerate(e['stems']):
                if s and s != 'zzz':
                    self.by_stem[(e['pos'], k + 1, norm(s))].append(i)
                    if k == 2 and e['pos'] == 'V' and norm(s).endswith('iu'):   # perfect syncope: abiv- -> abi-
                        self.by_stem[(e['pos'], 3, norm(s)[:-1])].append(i)
            if e['pos'] == 'V' and e.get('which') == 5 and e['stems'][1] == '':
                self.by_stem[('V', 2, '')].append(i)
        self.by_end = collections.defaultdict(list)
        for r in infl:
            self.by_end[norm(r['end'])].append(r)
        self.maxend = max(len(k) for k in self.by_end)

    @staticmethod
    def compatible(r, e):
        if r['pos'] in ('ADV', 'PREP', 'CONJ', 'INTERJ'):
            if r['pos'] == 'ADV':
                return r.get('comp') in ('X', e.get('comp'), 'POS') or e.get('comp') == 'X'
            return True
        if r['which'] != e.get('which') and r['which'] != 0:
            return False
        if r['var'] != 0 and r['var'] != e.get('var'):
            return False
        if r['pos'] == 'N':
            g, eg = r.get('gender'), e.get('gender')
            if g == 'C' and eg not in ('M', 'F', 'C'):
                return False
            if g not in ('X', 'C') and g != eg:
                return False
        if r['pos'] == 'NUM' and e.get('kind') not in (r.get('kind'), 'X') and r.get('kind') != 'X':
            return False
        return True

    def analyse_core(self, w, pos_filter=None):
        res = []
        for n in range(0, min(self.maxend, len(w)) + 1):
            end, stem = w[len(w) - n:] if n else '', w[:len(w) - n]
            for r in self.by_end.get(end, ()):
                dpos = DPOS.get(r['pos'], r['pos'])
                if pos_filter and dpos not in pos_filter:
                    continue
                if dpos == 'PRON' and pos_filter is None:
                    pass
                for i in self.by_stem.get((dpos, r['key'], stem), ()):
                    if self.compatible(r, self.E[i]):
                        res.append((i, r))
                if dpos == 'PRON':
                    for i in self.by_stem.get(('PACK', r['key'], stem), ()) if pos_filter == {'PACK'} else ():
                        if self.compatible(r, self.E[i]):
                            res.append((i, r))
        return res

    def analyse(self, word):
        w = norm(word)
        res = [(i, r, '') for i, r in self.analyse_core(w)]
        if not res:
            for t in PACK_TACKONS:
                if w.endswith(t) and len(w) > len(t) + 1:
                    for i, r in self.analyse_core(w[:-len(t)], {'PRON'}):
                        pass
                    for (i, r) in self._pack(w[:-len(t)]):
                        res.append((i, r, '-' + t))
        if not res:
            for t in ENCLITICS:
                if w.endswith(t) and len(w) > len(t) + 1:
                    res += [(i, r, '-' + t) for i, r in self.analyse_core(w[:-len(t)])]
                    if res:
                        break
        return res

    def _pack(self, w):
        out = []
        for n in range(0, min(self.maxend, len(w)) + 1):
            end, stem = w[len(w) - n:] if n else '', w[:len(w) - n]
            for r in self.by_end.get(end, ()):
                if r['pos'] != 'PRON':
                    continue
                for i in self.by_stem.get(('PACK', r['key'], stem), ()):
                    if self.compatible(r, self.E[i]):
                        out.append((i, r))
        return out


ABBR = {'NOM': 'nom', 'GEN': 'gen', 'DAT': 'dat', 'ACC': 'acc', 'ABL': 'abl', 'VOC': 'voc', 'LOC': 'loc',
        'S': 'sg', 'P': 'pl', 'M': 'm', 'F': 'f', 'N': 'n', 'C': 'c', 'X': '',
        'PRES': 'pres', 'IMPF': 'impf', 'FUT': 'fut', 'PERF': 'perf', 'PLUP': 'plpf', 'FUTP': 'futp',
        'ACTIVE': 'act', 'PASSIVE': 'pass', 'IND': 'ind', 'SUB': 'subj', 'IMP': 'impv', 'INF': 'inf',
        'POS': '', 'COMP': 'comp', 'SUPER': 'superl', 'PPL': 'ptc', 'CARD': 'card', 'ORD': 'ord',
        'DIST': 'distr', 'ADVERB': 'num.adv'}


def parse_str(r):
    p = r['pos']
    f = []
    if p == 'V':
        f = [r['tense'], r['voice'], r['mood']]
        if r['mood'] not in ('INF',):
            f += [r['person'] + r['num'].lower()]
    elif p == 'VPAR':
        f = [r['tense'], r['voice'], 'PPL', r['case'], r['num'], r['gender']]
    elif p == 'SUPINE':
        f = ['supine', r['case']]
    elif p in ('N', 'PRON'):
        f = [r['case'], r['num']]
    elif p in ('ADJ', 'NUM'):
        f = [r['case'], r['num'], r['gender']] + ([r['comp']] if p == 'ADJ' else []) + ([r['kind']] if p == 'NUM' else [])
    elif p == 'ADV':
        f = [r.get('comp', '')]
    out = []
    for x in f:
        x = ABBR.get(x, x.lower() if x.isupper() and len(x) > 1 else x)
        if x and x != '0':
            out.append(x)
    return ' '.join(out)


# ---------------------------------------------------------------- dictionary forms
def principal_parts(e, by_cls):
    """Dictionary form as Words prints it, using the inflection table."""
    s = e['stems']
    pos = e['pos']

    def first(pos_, pred, key=None):
        for r in by_cls.get((pos_, e.get('which', 0)), []) + by_cls.get((pos_, 0), []):
            if r['var'] not in (0, e.get('var')) or not pred(r):
                continue
            if key and r['key'] != key:
                continue
            st = s[r['key'] - 1]
            if st and st != 'zzz':
                return st + r['end']
        return None

    try:
        if pos == 'N':
            if e['which'] == 9:
                return s[0]
            nom = first('N', lambda r: r['case'] == 'NOM' and r['num'] == 'S' and r['gender'] in ('X', 'C', e['gender']) and r['freq'] == 'A' or (r['case'] == 'NOM' and r['num'] == 'S' and r['gender'] in ('X', 'C', e['gender'])))
            gen = first('N', lambda r: r['case'] == 'GEN' and r['num'] == 'S' and r['gender'] in ('X', 'C', e['gender']))
            g = {'M': 'm.', 'F': 'f.', 'N': 'n.', 'C': 'c.'}.get(e['gender'], '')
            return ', '.join(x for x in (nom, gen) if x) + (' ' + g if g else '')
        if pos == 'ADJ':
            parts = []
            for gd in ('M', 'F', 'N'):
                x = first('ADJ', lambda r, gd=gd: r['case'] == 'NOM' and r['num'] == 'S' and r['comp'] in ('POS', 'X') and r['gender'] in (gd, 'X', 'C'), 1)
                if x and x not in parts:
                    parts.append(x)
            if len(parts) == 1:
                gx = first('ADJ', lambda r: r['case'] == 'GEN' and r['num'] == 'S' and r['comp'] in ('POS', 'X'))
                if gx:
                    parts.append(gx + ' (gen.)')
            return ', '.join(parts) or s[0]
        if pos == 'V':
            if e['which'] in (5,) and e['var'] == 1:
                return f"{s[0]}um, {s[1]}esse, {s[2]}i, {s[3]}urus".replace('zzzum', '').replace('zzz', '-')
            p1 = first('V', lambda r: r['tense'] == 'PRES' and r['mood'] == 'IND' and r['person'] == '1' and r['num'] == 'S' and r['voice'] == ('PASSIVE' if e.get('kind') == 'DEP' else 'ACTIVE'))
            inf = first('V', lambda r: r['tense'] == 'PRES' and r['mood'] == 'INF' and r['voice'] == ('PASSIVE' if e.get('kind') == 'DEP' else 'ACTIVE'))
            if e.get('kind') == 'DEP':
                pf = s[3] + 'us sum' if s[3] and s[3] != 'zzz' else None
            else:
                pf = s[2] + 'i' if s[2] and s[2] != 'zzz' else None
            sup = s[3] + 'us' if s[3] and s[3] != 'zzz' and e.get('kind') != 'DEP' else None
            return ', '.join(x for x in (p1, inf, pf, sup) if x) or s[0]
        if pos == 'PRON' or pos == 'PACK':
            return s[0] if s[0] != 'zzz' else s[1]
        if pos == 'NUM':
            return s[0] or s[1]
        return s[0]
    except (KeyError, IndexError):
        return s[0]


POS_NAME = {'N': 'noun', 'V': 'verb', 'ADJ': 'adjective', 'ADV': 'adverb', 'PRON': 'pronoun', 'PACK': 'pronoun',
            'PREP': 'preposition', 'CONJ': 'conjunction', 'INTERJ': 'interjection', 'NUM': 'numeral'}


def headword(pp):
    return pp.split(',')[0].strip()


# ---------------------------------------------------------------- Lewis & Short
def ls_pos(html_):
    t = html_[:400]
    if re.search(r'v\. (a|n|dep|freq|inch|impers)\b', t):
        return 'V'
    if re.search(r'\badj\b', t):
        return 'ADJ'
    if re.search(r'\badv\b', t):
        return 'ADV'
    if re.search(r'\b(prep|praep)\b', t):
        return 'PREP'
    if re.search(r'\bconj\b', t):
        return 'CONJ'
    if re.search(r'\bpron\b', t):
        return 'PRON'
    if re.search(r'<span class="gr">\s*(m|f|n|comm)\.', t):
        return 'N'
    return None


def build(site_data, dl, out_root):
    W_ = os.path.join(dl, 'mk270_whitakers-words')
    entries = read_dictline(os.path.join(W_, 'DICTLINE.GEN'))
    infl = read_inflects(os.path.join(W_, 'INFLECTS.LAT'))
    uniq = read_uniques(os.path.join(W_, 'UNIQUES.LAT'))
    # Words handles 'esse' in code; add it as data (stem 2 is empty for sum, 'ab' for absum ...)
    entries.append({'pos': 'V', 'stems': ['s', '', 'fu', 'fut'], 'flags': ['X', 'X', 'X', 'A', 'O'],
                    'mean': 'be; exist; (also used to form verb perfect passive tenses) with NOM PERF PPL',
                    'which': 5, 'var': 1, 'kind': 'TO_BEING'})
    ESSE = {('PRES', 'IND'): 'sum es est sumus estis sunt', ('IMPF', 'IND'): 'eram eras erat eramus eratis erant',
            ('FUT', 'IND'): 'ero eris erit erimus eritis erunt', ('PRES', 'SUB'): 'sim sis sit simus sitis sint'}
    have = {(r['tense'], r['mood']) for r in infl if r['pos'] == 'V' and r['which'] == 5 and r['var'] == 1}
    for (t, m), forms_ in ESSE.items():
        if (t, m) in have:
            continue
        for k, f in enumerate(forms_.split()):
            infl.append({'pos': 'V', 'which': 5, 'var': 1, 'tense': t, 'voice': 'ACTIVE', 'mood': m,
                         'person': str(k % 3 + 1), 'num': 'S' if k < 3 else 'P', 'key': 2, 'end': f, 'age': 'X', 'freq': 'A'})
    if ('PRES', 'INF') not in have:
        infl.append({'pos': 'V', 'which': 5, 'var': 1, 'tense': 'PRES', 'voice': 'ACTIVE', 'mood': 'INF',
                     'person': '0', 'num': 'X', 'key': 2, 'end': 'esse', 'age': 'X', 'freq': 'A'})
    A = Analyser(entries, infl)
    by_cls = collections.defaultdict(list)
    for r in infl:
        by_cls[(r['pos'], r.get('which', 0))].append(r)

    # Vulgate forms
    counts = collections.Counter()
    for fp in glob.glob(os.path.join(site_data, 'vul/*.json')):
        if fp.endswith('index.json'):
            continue
        d = json.load(open(fp, encoding='utf8'))
        for t in d['v'].values():
            for w in re.findall(r'[^\W\d_]+', t):
                counts[w] += 1
    keys = collections.Counter()
    for w, n in counts.items():
        keys[norm(w)] += n
    uniq_by = collections.defaultdict(list)
    for form, ana, mean in uniq:
        uniq_by[norm(form)].append((ana, mean))

    used = collections.Counter()      # entry idx -> Vulgate frequency
    form_ana = {}
    unknown = collections.Counter()
    for k, n in keys.items():
        res = A.analyse(k)
        if not res and k in uniq_by:
            form_ana[k] = [['u', ' '.join(a), m] for a, m in uniq_by[k]]
            continue
        if not res:
            unknown[k] = n
            continue
        # rank: entry frequency flag, inflection freq; dedupe (entry, parse)
        seen, lst = set(), []
        for i, r, tack in sorted(res, key=lambda x: (FREQ.get(entries[x[0]]['flags'][3], 9), FREQ.get(x[1]['freq'], 9))):
            p = parse_str(r) + (f' + {tack}' if tack else '')
            if (i, p) in seen:
                continue
            seen.add((i, p))
            lst.append((i, p))
        # drop rare analyses when a frequent one exists
        best = min(FREQ.get(entries[i]['flags'][3], 9) for i, _ in lst)
        lst = [x for x in lst if FREQ.get(entries[x[0]]['flags'][3], 9) <= max(best + 2, 2)][:8]
        for i, _ in lst:
            used[i] += n
        form_ana[k] = lst
    tot = sum(keys.values())
    unk = sum(unknown.values())
    print(f'lat: {len(keys)} distinct forms, {len(keys) - len(unknown)} analysed; tokens unanalysed {unk}/{tot} '
          f'({100 * unk / tot:.1f}%); top unknown {unknown.most_common(25)}')

    # group used dictline entries into lemmas (same dictionary form + POS)
    lemma_of, lemmas = {}, []
    lkey = {}
    for i in sorted(used, key=lambda i: -used[i]):
        e = entries[i]
        pp = principal_parts(e, by_cls)
        k = (norm(pp), e['pos'] if e['pos'] != 'PACK' else 'PRON')
        if k not in lkey:
            lkey[k] = len(lemmas)
            lemmas.append({'pp': pp, 'pos': e['pos'], 'members': [], 'n': 0})
        L = lemmas[lkey[k]]
        L['members'].append(i)
        L['n'] += used[i]
        lemma_of[i] = lkey[k]

    # Lewis & Short for those headwords
    want = {norm(headword(L['pp'])) for L in lemmas}
    ls = collections.defaultdict(list)
    lsdir = os.path.join(dl, 'PerseusDL_lexica/CTS_XML_TEI/perseus/pdllex/lat/ls')
    files = sorted(glob.glob(os.path.join(lsdir, '*.xml')))
    for path in files[-1:]:   # eng2 is the corrected edition; eng1 duplicates it
        for el in iter_entries(path):
            key = norm(re.sub(r'\d+$', '', el.get('key') or ''))
            if key in want:
                ls[key].append(entry_html(el))
    print('lat: L&S entries matched', sum(1 for k in want if k in ls), 'of', len(want))

    W = LangWriter(out_root, 'lat', {
        'name': 'Latin (Vulgate)', 'script': 'latin', 'dir': 'ltr', 'font': 'la',
        'sources': [
            {'name': "Whitaker's Words (stems, inflections, meanings)", 'by': 'William Whitaker',
             'url': 'https://github.com/mk270/whitakers-words', 'license': 'Free for any use (Whitaker)'},
            {'name': 'Lewis & Short, A Latin Dictionary (1879)', 'by': 'Perseus Digital Library',
             'url': 'https://github.com/PerseusDL/lexica', 'license': 'CC BY-SA 4.0'},
            {'name': 'Word forms: Clementine Vulgate', 'by': 'seven1m/open-bibles',
             'url': 'https://github.com/seven1m/open-bibles', 'license': 'Public domain'},
        ],
        'columns': ['lemma', 'meaning', 'part of speech'],
    })
    para = {}
    ids = {}
    order = sorted(range(len(lemmas)), key=lambda j: (norm(lemmas[j]['pp']), j))
    # ids in frequency order (lemmas list is frequency ordered) -> common words share chunks
    for j, L in enumerate(lemmas):
        mem = [entries[i] for i in L['members']]
        means = []
        for e in mem:
            if e['mean'] not in means:
                means.append(e['mean'])
        hw = headword(L['pp'])
        lsh = ls.get(norm(hw), [])
        if len(lsh) > 1:
            want_pos = 'PRON' if L['pos'] == 'PACK' else L['pos']
            m = [h for h in lsh if ls_pos(h) == want_pos]
            lsh = m or lsh[:2]
        body = (f'<div class="pp"><b>{esc(L["pp"])}</b> <span class="gr">{POS_NAME.get(L["pos"], L["pos"])}</span> '
                f'<span class="muted">· {L["n"]}× in the Vulgate</span></div>'
                f'<section class="src"><h4>Whitaker\'s Words</h4>' + ''.join(f'<div>{esc(m)}</div>' for m in means) + '</section>')
        if lsh:
            body += '<section class="src"><h4>Lewis &amp; Short</h4>' + ''.join(f'<div class="ent">{h}</div>' for h in lsh[:3]) + '</section>'
        gloss = re.split(r'[;]', means[0])[0][:70] if means else ''
        letter = norm(hw)[:1].upper() or '?'
        letter = {'J': 'I', 'V': 'U', 'W': 'U'}.get(letter, letter)
        i = W.add(hw, gloss, body, letter, (norm(hw), j), extra=[POS_NAME.get(L['pos'], L['pos'])])
        ids[j] = i
        e0 = mem[0]
        para[i] = {'pos': e0['pos'], 'which': e0.get('which', 0), 'var': e0.get('var', 0),
                   'g': e0.get('gender') or e0.get('comp') or e0.get('kind') or '', 'kind': e0.get('kind', ''),
                   'stems': e0['stems']}
    forms = {}
    for k, lst in form_ana.items():
        if lst and lst[0] and lst[0][0] == 'u':
            forms[k] = [[-1, a, m] for _, a, m in lst]
            continue
        grouped = {}
        for i, p in lst:
            ps = grouped.setdefault(ids[lemma_of[i]], [])
            if p not in ps:
                ps.append(p)
        forms[k] = [[lid, ' | '.join(ps)] for lid, ps in grouped.items()]
    # attested forms per lemma (to mark them in generated paradigms)
    att = collections.defaultdict(dict)
    for k, lst in forms.items():
        for x in lst:
            if x[0] >= 0:
                att[x[0]][k] = keys[k]
    for i, d in att.items():
        para[i]['att'] = d
    meta = W.write(LATIN_ORDER, forms=forms, para=para, form_key=lambda f: f[0])
    # the inflection table for the paradigm generator
    inf_out = [[r['pos'], r.get('which', 0), r.get('var', 0),
                ' '.join(str(r.get(k, '')) for k in INFL_FIELDS[r['pos']][2:]), r['key'], r['end'], r['freq']]
               for r in infl if r['pos'] in ('N', 'ADJ', 'V', 'VPAR', 'SUPINE', 'PRON', 'NUM')]
    dump(os.path.join(out_root, 'lat', 'inflects.json'), inf_out)
    print('lat', meta['n'], 'lemmas')

"""Syriac lexicon for the Peshitta.

Entries come from two sources, merged on the consonantal lexeme:
  ETCBC Syriac corpus (CC BY-NC 4.0): lexemes with English glosses and full
      morphology for Peshitta Gen-Judg, Kgs, Jer, Ezek, Dan, Ps 1-30 and more;
      gives the attested paradigms and most word-form analyses.
  SEDRA III (George A. Kiraz, Syriac Computing Institute; free for personal and
      academic, non-profit use, with acknowledgement): lexemes, roots, English
      meanings and the word forms of the Peshitta NT. As the SEDRA terms ask:
      "This work makes use of the Syriac Electronic Data Retrieval Archive
      (SEDRA) by George A. Kiraz, distributed by the Syriac Computing Institute."
"""
import collections
import os
import re

from .common import LangWriter, esc
from .tfread import read_tf

SYR_ORDER = list('ܐܒܓܕܗܘܙܚܛܝܟܠܡܢܣܥܦܨܩܪܫܬ')
ETCBC = dict(zip('>BGDHWZXVJKLMNS<PYQRCFT', 'ܐܒܓܕܗܘܙܚܛܝܟܠܡܢܣܥܦܨܩܪܫܫܬ'))
SEDRA = dict(zip('ABGDHOZKY;CLMNSEI/XRWT', 'ܐܒܓܕܗܘܙܚܛܝܟܠܡܢܣܥܦܨܩܪܫܬ'))
SEDRA_V = {'a': 'ܰ', 'o': 'ܳ', 'e': 'ܶ', 'i': 'ܺ', 'u': 'ܽ', '*': '̈',
           "'": '݁', ',': '݂'}
CATS = ['verb', 'participle adjective', 'denominative', 'substantive', 'noun', 'pronoun', 'proper noun', 'numeral',
        'adjective', 'particle', 'idiom', 'adverb', 'adjective of place', 'adverb']
STEMS = {1: 'Peal', 2: 'Ethpeel', 3: 'Pael', 4: 'Ethpaal', 5: 'Aphel', 6: 'Ettaphal', 7: 'Shaphel', 8: 'Eshtaphal',
         9: 'Saphel', 10: 'Estaphal'}


def cons(s):
    """consonantal key of a Syriac string (drops vowels, dots, seyame, punctuation)"""
    return re.sub(r'[^ܐ-ܯ]', '', s).replace('ܕ', 'ܕ').replace('ܖ', 'ܛ')


def etcbc_syr(lex):
    return ''.join(ETCBC.get(c, '') for c in lex)


def sedra_syr(s, vowels=False):
    out = ''
    for c in s:
        if c in SEDRA:
            out += SEDRA[c]
        elif vowels and c in SEDRA_V:
            out += SEDRA_V[c]
    return out


def csv_fields(line):
    return [f.strip('"') for f in re.findall(r'"[^"]*"|[^,]+', line.strip())]


def build(site_data, dl, out_root):
    sd = os.path.join(dl, 'ETCBC_linksyr/data/sedra')
    roots = {}
    for ln in open(os.path.join(sd, 'ROOTS.TXT'), encoding='latin-1'):
        f = csv_fields(ln)
        roots[f[0]] = sedra_syr(f[1])
    sedra_lex = {}
    for ln in open(os.path.join(sd, 'LEXEMES.TXT'), encoding='latin-1'):
        f = csv_fields(ln)
        attr = int(f[4]) if len(f) > 4 and f[4].isdigit() else 0
        morph = int(f[3]) if f[3].isdigit() else 0
        sedra_lex[f[0]] = {'root': roots.get(f[1], ''), 'c': sedra_syr(f[2]), 'cat': CATS[(attr >> 2) & 15] if ((attr >> 2) & 15) < len(CATS) else '',
                           'stem': STEMS.get((morph >> 28) & 15, ''), 'mean': [], 'voc': None, 'n': 0}
    for ln in open(os.path.join(sd, 'ENGLISH.TXT'), encoding='latin-1'):
        f = csv_fields(ln)
        if len(f) >= 5 and f[1] in sedra_lex:
            m = ' '.join(x for x in (f[3], f[2], f[4]) if x)
            if f[5:6] and f[5]:
                m += f' ({f[5]})'
            if m not in sedra_lex[f[1]]['mean']:
                sedra_lex[f[1]]['mean'].append(m)
    sedra_forms = collections.defaultdict(set)
    for ln in open(os.path.join(sd, 'WORDS.TXT'), encoding='latin-1'):
        f = csv_fields(ln)
        if len(f) < 4 or f[1] not in sedra_lex:
            continue
        c = sedra_syr(f[2])
        sedra_forms[c].add(f[1])
        L = sedra_lex[f[1]]
        L['n'] += 1
        if c == L['c'] and not L['voc']:
            L['voc'] = sedra_syr(f[3], vowels=True)

    # ETCBC corpus
    d = os.path.join(dl, 'ETCBC_syriac/tf/0.92/')
    F = {k: read_tf(d + k + '.tf') for k in 'lex gloss g_cons_utf8 sp vs vt ps nu gn st trailer'.split()}
    nw = max(F['g_cons_utf8'])
    ecount = collections.Counter()
    egloss, esp = {}, {}
    for w in range(1, nw + 1):
        lx = F['lex'].get(w)
        if not lx:
            continue
        ecount[lx] += 1
        egloss.setdefault(lx, F['gloss'].get(w, ''))
        esp.setdefault(lx, F['sp'].get(w, ''))

    # merge: one entry per ETCBC lexeme; SEDRA lexemes attach by consonants (+/- final alaph)
    sedra_by_c = collections.defaultdict(list)
    for k, L in sedra_lex.items():
        sedra_by_c[L['c']].append(k)
    entries = []          # dicts
    by_etcbc, by_sedra = {}, {}
    for lx, n in ecount.most_common():
        c = etcbc_syr(lx.rstrip('='))
        sp = esp[lx]
        cand = (sedra_by_c.get(c[:-1] + 'ܐ', []) if sp == 'verb' and c.endswith('ܝ') else []) + sedra_by_c.get(c + 'ܐ', []) + sedra_by_c.get(c, []) + sedra_by_c.get(c + 'ܬܐ', [])
        cand = [k for k in cand if k not in by_sedra]
        if sp == 'verb':
            cand = [k for k in cand if sedra_lex[k]['cat'] == 'verb'] or []
        elif cand:
            cand = [k for k in cand if sedra_lex[k]['cat'] != 'verb'] or []
        sk = cand[0] if cand and '=' not in lx else None
        e = {'etcbc': lx, 'c': c, 'gloss': egloss[lx], 'sp': sp, 'n': n, 'sedra': sk}
        by_etcbc[lx] = len(entries)
        if sk:
            by_sedra[sk] = len(entries)
        entries.append(e)
    for k, L in sedra_lex.items():
        if k in by_sedra:
            continue
        by_sedra[k] = len(entries)
        entries.append({'etcbc': None, 'c': L['c'], 'gloss': '', 'sp': L['cat'], 'n': 0, 'sedra': k})

    W = LangWriter(out_root, 'syc', {
        'name': 'Syriac (Peshitta)', 'script': 'syriac', 'dir': 'rtl', 'font': 'sy',
        'sources': [
            {'name': 'ETCBC Syriac Corpus (lexemes, glosses, morphology)', 'by': 'ETCBC / CACCHT (M. Naaijer et al.)',
             'url': 'https://github.com/ETCBC/syriac', 'license': 'CC BY-NC 4.0'},
            {'name': 'SEDRA III: Syriac Electronic Data Retrieval Archive', 'by': 'George A. Kiraz, Syriac Computing Institute (via ETCBC/linksyr)',
             'url': 'https://github.com/ETCBC/linksyr', 'license': 'Free for personal and academic non-profit use, with acknowledgement'},
        ],
        'columns': ['lexeme', 'gloss', 'part of speech'],
        'note': 'This work makes use of the Syriac Electronic Data Retrieval Archive (SEDRA) by George A. Kiraz, distributed by the Syriac Computing Institute.',
    })
    ids = {}
    order = sorted(range(len(entries)), key=lambda j: (-entries[j]['n'], j))
    for j in order:
        e = entries[j]
        L = sedra_lex.get(e['sedra']) if e['sedra'] else None
        hw = (L['voc'] if L and L['voc'] else (L['c'] if L else e['c']))
        means = L['mean'] if L else []
        gloss = e['gloss'] or '; '.join(means[:3])
        body = f'<div class="pp"><b class="sy">{esc(hw)}</b>'
        if L and L['voc'] and L['c'] != e['c'] and e['etcbc']:
            body += f' <span class="sy muted">{esc(e["c"])}</span>'
        body += f' <span class="gm">{esc(e["sp"] or (L["cat"] if L else ""))}</span>'
        if L and L['stem']:
            body += f' <span class="gm">{esc(L["stem"])}</span>'
        if L and L['root']:
            body += f' · root <a class="xr sy" data-lx="syc" data-root="{esc(L["root"])}">{esc(L["root"])}</a>'
        if e['n']:
            body += f' <span class="muted">· {e["n"]}× in the ETCBC Peshitta books</span>'
        body += '</div>'
        if e['gloss']:
            body += f'<section class="src"><h4>ETCBC gloss</h4><div>{esc(e["gloss"])}</div></section>'
        if means:
            body += '<section class="src"><h4>SEDRA</h4><div>' + '; '.join(esc(m) for m in means) + '</div></section>'
        letter = cons(hw)[:1] or '?'
        ids[j] = W.add(hw, gloss[:80], body, letter, (cons(hw), j), extra=[e['sp'] or (L['cat'] if L else ''), L['root'] if L else ''])

    # word forms: ETCBC graphic words (prefix + stem + suffix nodes until a space)
    def parse(w):
        p = [F[k].get(w) for k in ('vs', 'vt', 'ps', 'nu', 'gn', 'st')]
        p = [x for x in p if x and x != 'unknown']
        return ' '.join({'third': '3', 'second': '2', 'first': '1'}.get(x, x) for x in p)
    forms = collections.defaultdict(list)
    para = collections.defaultdict(collections.Counter)
    grp = []
    for w in range(1, nw + 1):
        if not F['lex'].get(w):
            continue
        grp.append(w)
        if F['trailer'].get(w) == ' ' or w == nw:
            surface = cons(''.join(F['g_cons_utf8'].get(x, '') for x in grp))
            ana = []
            for x in grp:
                i = ids[by_etcbc[F['lex'][x]]]
                ana.append([i, parse(x)])
                if F['sp'].get(x) in ('verb', 'subs', 'adjv'):
                    para[i][(cons(F['g_cons_utf8'].get(x, '')), parse(x))] += 1
            if surface and ana not in forms[surface]:
                forms[surface].append(ana)
            grp = []
    for c, ks in sedra_forms.items():
        if c not in forms:
            forms[c] = [[[ids[by_sedra[k]], '']] for k in sorted(ks) if k in by_sedra]
    forms = {k: v[:6] for k, v in forms.items()}
    para_out = {i: sorted([[f, p, n] for (f, p), n in c.items()], key=lambda x: (x[1], -x[2])) for i, c in para.items()}
    meta = W.write(SYR_ORDER, forms=forms, para=para_out, form_key=lambda f: f[0])
    print('syc', meta['n'], 'entries,', len(forms), 'forms')

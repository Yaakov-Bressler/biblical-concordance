#!/usr/bin/env python3
"""Build the ancient-version / translation corpora for the concordance site.

Writes site/data/<id>/index.json + one <Book>.json per book for:
  lxx    LXX Rahlfs 1935 (CenterBLC Text-Fabric, morphology)        kind=morph
  syr    Peshitta (ETCBC Text-Fabric)                                kind=text
  vul    Clementine Vulgate (open-bibles USFX)                       kind=text
  web    World English Bible (open-bibles USFX, incl. NT)            kind=text
  dra    Douay-Rheims (open-bibles USFX)                             kind=text
  jps    JPS 1917 (Sefaria)                                          kind=text
  tg     Targum (Onkelos / Jonathan / Writings / Chronicles; Sefaria) kind=text
  tgpj   Targum Pseudo-Jonathan on the Torah (Sefaria)               kind=text
  tgen   English translations of `tg` (Sefaria, PD/CC0/CC-BY only)  kind=text
  tgpjen English translation of `tgpj` (Etheridge 1862)             kind=text

All books with an MT counterpart are keyed in MT (Hebrew) versification; see
build/DATA_FORMAT.md. Source files are only read as data.

Usage (all arguments have defaults matching the project layout):
  python build/build_versions.py [--only lxx,syr,...] [--lxx DIR] [--syr DIR]
      [--vul FILE] [--web FILE] [--dra FILE] [--sefaria DIR] [--versemap FILE]
      [--wlc DIR] [--out DIR]
"""
import argparse
import collections
import glob
import html
import json
import os
import re
import sys

from lxml import etree

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import books as B  # noqa: E402

REPO_ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
HOME = os.environ.get("CONCORDANCE_SRC_BASE", os.path.dirname(REPO_))  # dir holding src/ and dl/
REPO = os.path.dirname(HERE)

ALL = ["lxx", "syr", "vul", "web", "dra", "jps", "tg", "tgpj", "tgen", "tgpjen"]

# --------------------------------------------------------------------------- utils


def ckey(c, v):
    return f"{c}:{v}"


def split_key(k):
    c, v = k.split(":")
    return int(c), int(v)


def ws(s):
    return " ".join(s.split())


class Book:
    def __init__(self, bid, name, mt=None, **extra):
        self.id = bid
        self.name = name
        self.mt = mt
        self.v = {}
        self.orig = {}
        self.extra = extra
        self.collisions = []

    def add(self, key, text, orig=None):
        if text is None:
            return
        if isinstance(text, str):
            text = ws(text)
            if not text:
                return
        elif not text:
            return
        if key in self.v:
            # two source verses landed on one key: join them (and note it)
            self.collisions.append(key)
            if isinstance(text, str):
                self.v[key] = self.v[key] + " " + text
            else:
                self.v[key] = self.v[key] + text
            if orig:
                prev = self.orig.get(key, key)
                self.orig[key] = prev + "+" + orig
            return
        self.v[key] = text
        if orig and orig != key:
            self.orig[key] = orig


class Corpus:
    def __init__(self, cid, **meta):
        self.id = cid
        self.meta = meta
        self.books = collections.OrderedDict()

    def book(self, bid, name=None, mt=None, **extra):
        if bid not in self.books:
            self.books[bid] = Book(bid, name or B.ENG.get(bid, bid), mt, **extra)
        return self.books[bid]

    def write(self, outdir):
        d = os.path.join(outdir, self.id)
        os.makedirs(d, exist_ok=True)
        for f in glob.glob(os.path.join(d, "*.json")):
            if os.path.basename(f) not in ("lemmas.json",):
                os.remove(f)
        mt_order = {b: i for i, b in enumerate(B.OSIS)}
        bl = [b for b in self.books.values() if b.v]
        first = [b for b in bl if b.id in mt_order]
        first.sort(key=lambda b: mt_order[b.id])
        rest = [b for b in bl if b.id not in mt_order]
        entries = []
        for b in first + rest:
            keys = sorted(b.v, key=split_key)
            data = {"b": b.id, "v": {k: b.v[k] for k in keys}}
            data["orig"] = {k: b.orig[k] for k in keys if k in b.orig}
            with open(os.path.join(d, b.id + ".json"), "w", encoding="utf-8") as fh:
                json.dump(data, fh, ensure_ascii=False, separators=(",", ":"))
            e = {"id": b.id, "name": b.name, "mt": b.mt, "verses": len(keys)}
            e.update(b.extra)
            entries.append(e)
            if b.collisions:
                print(f"  [{self.id}] {b.id}: {len(b.collisions)} keys merged from >1 source verse: "
                      f"{b.collisions[:8]}")
        man = {"id": self.id}
        man.update({k: v for k, v in self.meta.items() if k not in ("license", "source", "attribution", "notes")})
        man["books"] = entries
        for k in ("license", "source", "attribution", "notes"):
            if k in self.meta:
                man[k] = self.meta[k]
        with open(os.path.join(d, "index.json"), "w", encoding="utf-8") as fh:
            json.dump(man, fh, ensure_ascii=False, separators=(",", ":"))
        nv = sum(e["verses"] for e in entries)
        print(f"[{self.id}] wrote {len(entries)} books, {nv} verses")
        return man


# --------------------------------------------------------------------------- versification


def lxx_ps_to_mt(c, v):
    """LXX/Vulgate psalm numbering -> MT (chapter, verse). None for Ps 151."""
    if c <= 8:
        return c, v
    if c == 9:
        return (9, v) if v <= 21 else (10, v - 21)
    if 10 <= c <= 112:
        return c + 1, v
    if c == 113:
        return (114, v) if v <= 8 else (115, v - 8)
    if c == 114:
        return 116, v
    if c == 115:
        return 116, v + 9
    if 116 <= c <= 145:
        return c + 1, v
    if c == 146:
        return 147, v
    if c == 147:
        return 147, v + 11
    if 148 <= c <= 150:
        return c, v
    return None


class VerseMap:
    """KJV (English) -> WLC (MT) verse map from morphhb VerseMap.xml."""

    def __init__(self, path):
        self.k2m = collections.defaultdict(dict)   # book -> {(c,v): (c,v)}
        self.kch = collections.defaultdict(set)    # book -> kjv chapters having entries
        ns = "{http://www.APTBibleTools.com/namespace}"
        root = etree.parse(path).getroot()
        for bk in root.iter(ns + "book"):
            b = bk.get("osisID")
            for ve in bk.iter(ns + "verse"):
                w, k, typ = ve.get("wlc"), ve.get("kjv"), ve.get("type")
                kb, kc, kv = k.split(".")
                wb, wc, wv = w.split(".")
                if typ != "full":
                    # partial: only a whole KJV verse that is part of an MT verse moves;
                    # a KJV half-verse ("!a"/"!b") keeps its own primary mapping.
                    if "!" in kv:
                        continue
                    wv = wv.split("!")[0]
                self.k2m[b][(int(kc), int(kv))] = (int(wc), int(wv))
                self.kch[b].add(int(kc))

    def map(self, b, c, v):
        return self.k2m.get(b, {}).get((c, v), (c, v))


def load_wlc_counts(wlcdir):
    d = collections.defaultdict(lambda: collections.defaultdict(int))
    keys = collections.defaultdict(set)
    for f in glob.glob(os.path.join(wlcdir, "*.xml")):
        if os.path.basename(f) == "VerseMap.xml":
            continue
        with open(f, encoding="utf-8") as fh:
            for m in re.finditer(r'<verse osisID="([^.]+)\.(\d+)\.(\d+)"', fh.read()):
                b, c, v = m[1], int(m[2]), int(m[3])
                d[b][c] = max(d[b][c], v)
                keys[b].add(ckey(c, v))
    return d, keys


# --------------------------------------------------------------------------- USFX

USFX_SKIP = {"f", "x", "h", "toc", "id", "ide", "vp", "fig", "rem", "b", "fe", "ef", "ex"}


def parse_usfx(path):
    """Return ({book: [(c, v, text)]}, {(book, c): psalm_title_text})."""
    sys.setrecursionlimit(20000)
    parser = etree.XMLParser(huge_tree=True, resolve_entities=False, no_network=True)
    root = etree.parse(path, parser).getroot()
    out = collections.OrderedDict()
    titles = {}
    st = {"book": None, "c": None, "v": None, "buf": None, "d": None}

    def flush():
        if st["v"] is not None and st["book"] is not None:
            out[st["book"]].append((st["c"], st["v"], ws("".join(st["buf"]))))
        st["v"] = None

    def emit(t):
        if st["d"] is not None:
            st["d"].append(t)
        elif st["v"] is not None:
            st["buf"].append(t)

    def walk(el, skip):
        tag = el.tag if isinstance(el.tag, str) else ""
        if tag == "book":
            flush()
            st["book"] = el.get("id")
            out.setdefault(st["book"], [])
            st["c"] = None
        elif tag == "c":
            flush()
            st["c"] = el.get("id")
        elif tag == "v":
            flush()
            st["v"] = el.get("id")
            st["buf"] = []
        elif tag == "ve":
            flush()
        s = skip or tag in USFX_SKIP
        isd = tag == "d" and not s
        if isd:
            flush()
            st["d"] = []
        if el.text and not s:
            emit(el.text)
        for ch in el:
            walk(ch, s)
            if ch.tail and not s:
                emit(ch.tail)
        if isd:
            titles[(st["book"], st["c"])] = ws("".join(st["d"]))
            st["d"] = None

    walk(root, False)
    flush()
    return out, titles


def parse_num(x):
    m = re.match(r"\d+", x or "")
    return int(m.group(0)) if m else None


# --------------------------------------------------------------------------- LXX

LXX_EXTRA_NAMES = {
    "JudgB": "Judges (B text)", "JoshA": "Joshua (A text, 15:21–19:45)",
    "PrAzar": "Prayer of Azariah & Song of the Three (Dan OG 3:24–90)",
    "Ps151": "Psalm 151",
}


def build_lxx(a, ctx):
    from tf.fabric import Fabric
    api = Fabric(locations=a.lxx, silent="deep").load(
        "word lex_utf8 morphology gloss strongs book chapter verse", silent="deep")
    F, L = api.F, api.L
    vm = ctx["versemap"]
    corp = Corpus(
        "lxx", name="Septuagint (Rahlfs 1935)", lang="grc", dir="ltr", script="greek", kind="morph",
        license="CC BY-NC 4.0",
        source="https://github.com/CenterBLC/LXX (Text-Fabric 1935); DOI 10.5281/zenodo.5807147",
        attribution=("LXX Rahlfs 1935 with morphology, Text-Fabric dataset by the Center of Biblical "
                     "Languages and Computing (CenterBLC: Adrian Negrea, Oliver Glanz), DOI "
                     "10.5281/zenodo.5807147, based on Eliran Wong's LXX-Rahlfs-1935, which derives "
                     "from the CCAT (University of Pennsylvania) / TLG-based electronic LXX. "
                     "Licence CC BY-NC 4.0; non-commercial use only."),
        notes=("Keys are MT versification where a mapping is known: Psalms converted from LXX "
               "numbering (LXX Ps 151 = book Ps151); 2 Esdras 1–10 = Ezra, 11–23 = Nehemiah "
               "(orig gives 2 Esdras chapter); 3 Kingdoms 20/21 swapped to MT 1Kgs 21/20; Daniel "
               "(OG) 3:91–97 = MT 3:24–30, OG 3:24–90 (Prayer of Azariah/Song) moved to book "
               "PrAzar, OG ch. 4 (English-style numbering) mapped to MT 3:31–4:34. Lettered "
               "sub-verses (e.g. 3Kgdms 2:35a–o, 12:24a–z, Esther additions A–F at 1:1, 4:17, "
               "8:12, 10:3) are merged into their base verse. No mapping applied (source "
               "numbering kept, so keys do not line up with MT content): Jeremiah 25–51 (LXX "
               "chapter order), Exodus 35–40, Proverbs 24–31, Lamentations prologue (0:1), "
               "Daniel 5:0. Judges: A text stored as Judg, B text as JudgB; Joshua: B text as "
               "Josh, A text of 15:21–19:45 as JoshA. Theodotion Daniel (DanTh) keeps its own "
               "numbering (3:24–90 = additions, 4:1–3 = MT 3:31–33)."))
    lemmas = {}
    lemma_gloss = collections.defaultdict(collections.Counter)
    lemma_str = collections.defaultdict(collections.Counter)

    def lemma_index(lex, gloss, strongs):
        if lex not in lemmas:
            lemmas[lex] = len(lemmas)
        if gloss:
            lemma_gloss[lex][gloss] += 1
        if strongs:
            lemma_str[lex][strongs] += 1
        return lemmas[lex]

    seen = collections.defaultdict(set)
    judg_alt = False
    for vnode in F.otype.s("verse"):
        ws_ = L.d(vnode, "word")
        if not ws_:
            continue
        w0 = ws_[0]
        code, c, v = F.book.v(w0), F.chapter.v(w0), F.verse.v(w0)
        words = []
        for w in ws_:
            lex = F.lex_utf8.v(w) or F.word.v(w)
            words.append([F.word.v(w), lemma_index(lex, F.gloss.v(w), F.strongs.v(w)), F.morphology.v(w) or ""])
        src = ckey(c, v)
        k = (c, v)
        dup = k in seen[code]
        seen[code].add(k)
        if code == "Judg":
            if dup and k == (1, 1):
                judg_alt = True
            # CCAT order: Judges B text first, then A text
            if judg_alt:
                corp.book("Judg", B.ENG["Judg"], "Judg").add(src, words)
            else:
                corp.book("JudgB", LXX_EXTRA_NAMES["JudgB"], "Judg").add(src, words)
            continue
        if code == "Josh" and dup:
            corp.book("JoshA", LXX_EXTRA_NAMES["JoshA"], "Josh").add(src, words)
            continue
        if code == "2Esdr":
            if c <= 10:
                corp.book("Ezra", B.ENG["Ezra"], "Ezra").add(src, words, "2Esdr " + src)
            else:
                corp.book("Neh", B.ENG["Neh"], "Neh").add(ckey(c - 10, v), words, "2Esdr " + src)
            continue
        if code == "Ps":
            r = lxx_ps_to_mt(c, v)
            if r is None:
                corp.book("Ps151", LXX_EXTRA_NAMES["Ps151"], None).add(ckey(1, v), words, src)
            else:
                corp.book("Ps", B.ENG["Ps"], "Ps").add(ckey(*r), words, src)
            continue
        if code == "1Kgs" and c in (20, 21):
            corp.book("1Kgs", B.ENG["1Kgs"], "1Kgs").add(ckey(41 - c, v), words, src)
            continue
        if code == "Dan":
            bk = corp.book("Dan", "Daniel (OG)", "Dan")
            if c == 3 and 24 <= v <= 90:
                corp.book("PrAzar", LXX_EXTRA_NAMES["PrAzar"], None).add(ckey(1, v - 23), words, "Dan " + src)
            elif c == 3 and v > 90:
                bk.add(ckey(3, v - 67), words, src)
            elif c == 4:
                bk.add(ckey(*vm.map("Dan", c, v)), words, src)
            else:
                bk.add(src, words)
            continue
        if code == "DanTh":
            corp.book("DanTh", B.LXX_NAMES["DanTh"], "Dan").add(src, words)
            continue
        mt = B.LXX.get(code)
        if mt:
            corp.book(mt, B.ENG[mt], mt).add(src, words)
        else:
            corp.book(code, B.LXX_NAMES.get(code, code), None).add(src, words)
    # lemma table
    table = [None] * len(lemmas)
    for lex, i in lemmas.items():
        g = lemma_gloss[lex].most_common(1)
        s = lemma_str[lex].most_common(1)
        table[i] = [lex, g[0][0] if g else "", s[0][0] if s else ""]
    corp.write(a.out)
    with open(os.path.join(a.out, "lxx", "lemmas.json"), "w", encoding="utf-8") as fh:
        json.dump(table, fh, ensure_ascii=False, separators=(",", ":"))
    print(f"[lxx] {len(table)} lemmas")
    return corp


# --------------------------------------------------------------------------- Peshitta


def build_syr(a, ctx):
    from tf.fabric import Fabric
    api = Fabric(locations=a.syr, silent="deep").load("book book@en chapter verse word trailer", silent="deep")
    F, L, Fs = api.F, api.L, api.Fs
    ben = Fs("book@en")
    corp = Corpus(
        "syr", name="Peshitta", lang="syc", dir="rtl", script="syriac", kind="text",
        license="CC BY-NC 4.0", source="https://github.com/ETCBC/peshitta (Text-Fabric 0.2)",
        attribution=("Peshitta Old Testament, Text-Fabric dataset by the Eep Talstra Centre for Bible "
                     "and Computer (ETCBC) and LinkSyr (H. Vlaardingerbroek, C. Sikkel, D. Roorda), "
                     "text from SEDRA (Beth Mardutho), based on the Leiden Peshitta. CC BY-NC 4.0."),
        notes=("Source uses Hebrew (MT) versification; keys kept as in the source. Daniel 3:34–90 "
               "are the Greek additions (Prayer of Azariah/Song), with no MT counterpart. Psalm "
               "superscriptions differ from MT and are mostly absent (MT title verses may be empty). "
               "Chronicles has a few chapter-length differences from MT (2Chr 10–11, 1Chr 2, 25)."))
    for bnode in F.otype.s("book"):
        code = F.book.v(bnode)
        mt = B.SYR.get(code)
        name = B.ENG[mt] if mt else (ben.v(bnode) or code).replace("_", " ")
        bk = corp.book(mt or code, name, mt)
        for vnode in L.d(bnode, "verse"):
            cnode = L.u(vnode, "chapter")[0]
            c, v = F.chapter.v(cnode), F.verse.v(vnode)
            txt = "".join((F.word.v(w) or "") + (F.trailer.v(w) or "") for w in L.d(vnode, "word"))
            bk.add(ckey(c, v), txt)
    corp.write(a.out)
    return corp


# --------------------------------------------------------------------------- English-numbered USFX (WEB)


def build_web(a, ctx):
    corp = web_corpus(a, ctx)
    corp.write(a.out)
    return corp


def web_corpus(a, ctx):
    if "web_corpus" in ctx:
        return ctx["web_corpus"]
    vm = ctx["versemap"]
    data, titles = parse_usfx(a.web)
    corp = Corpus(
        "web", name="World English Bible", lang="en", dir="ltr", script="latin", kind="text",
        license="Public Domain", source="https://github.com/seven1m/open-bibles (eng-web.usfx.xml); https://ebible.org/web/",
        attribution="World English Bible (WEB), public domain, by Michael Paul Johnson and volunteers (eBible.org).",
        notes=("OT converted from English (KJV) versification to MT with the morphhb VerseMap "
               "(orig = WEB's own reference). Psalm superscriptions (not numbered in WEB) are placed "
               "in MT verse 1 (prepended when MT verse 1 also holds the start of the psalm; orig "
               "'c:0' marks a title-only verse). Partial-verse differences (1Kgs 18:33/34, 20:2/3, "
               "22:21/22, 22:43/44, Isa 63:19/64:1, Ps 13:5/6) are approximated at whole-verse "
               "level. Deuterocanon and NT keep their own numbering (NT included for "
               "cross-reference targets)."))
    for code, verses in data.items():
        bid = B.USFX.get(code)
        if not bid:
            continue
        mt = bid if bid in B.ENG else None
        bk = corp.book(bid, B.ENG.get(bid) or USFX_NAMES.get(code, bid), mt)
        for c, v, txt in verses:
            ci, vi = parse_num(c), parse_num(v)
            if ci is None or vi is None:
                continue
            if mt:
                mc, mv = vm.map(bid, ci, vi)
                bk.add(ckey(mc, mv), txt, ckey(ci, vi))
            else:
                bk.add(ckey(ci, vi), txt)
        if bid == "Ps":
            add_psalm_titles(bk, titles, code)
    ctx["web_corpus"] = corp
    return corp


def add_psalm_titles(bk, titles, code):
    for (bc, c), t in titles.items():
        if bc != code or not t:
            continue
        ci = parse_num(c)
        k = ckey(ci, 1)
        if k in bk.v:
            bk.v[k] = t + " " + bk.v[k]     # MT v1 = title + first line
        else:
            bk.v[k] = t                       # title-only MT verse
            bk.orig[k] = ckey(ci, 0)


USFX_NAMES = {
    "TOB": "Tobit", "JDT": "Judith", "ESG": "Esther (Greek)", "WIS": "Wisdom", "SIR": "Sirach",
    "BAR": "Baruch", "LJE": "Letter of Jeremiah", "S3Y": "Song of the Three / Prayer of Azariah",
    "SUS": "Susanna", "BEL": "Bel and the Dragon", "1MA": "1 Maccabees", "2MA": "2 Maccabees",
    "1ES": "1 Esdras", "MAN": "Prayer of Manasseh", "PS2": "Psalm 151", "3MA": "3 Maccabees",
    "2ES": "2 Esdras", "4MA": "4 Maccabees", "MAT": "Matthew", "MRK": "Mark", "LUK": "Luke",
    "JHN": "John", "ACT": "Acts", "ROM": "Romans", "1CO": "1 Corinthians", "2CO": "2 Corinthians",
    "GAL": "Galatians", "EPH": "Ephesians", "PHP": "Philippians", "COL": "Colossians",
    "1TH": "1 Thessalonians", "2TH": "2 Thessalonians", "1TI": "1 Timothy", "2TI": "2 Timothy",
    "TIT": "Titus", "PHM": "Philemon", "HEB": "Hebrews", "JAS": "James", "1PE": "1 Peter",
    "2PE": "2 Peter", "1JN": "1 John", "2JN": "2 John", "3JN": "3 John", "JUD": "Jude",
    "REV": "Revelation",
}

# --------------------------------------------------------------------------- Vulgate-numbered USFX (vul, dra)

NT_CODES = {"MAT", "MRK", "LUK", "JHN", "ACT", "ROM", "1CO", "2CO", "GAL", "EPH", "PHP", "COL", "1TH",
            "2TH", "1TI", "2TI", "TIT", "PHM", "HEB", "JAS", "1PE", "2PE", "1JN", "2JN", "3JN", "JUD", "REV"}


def vulgate_chapter_plan(bid, counts, ctx):
    """Decide per source chapter whether Vulgate numbering follows KJV (-> VerseMap) or MT.

    Returns {chapter: ("kjv"|"mt", certain: bool)}."""
    vm, W, K = ctx["versemap"], ctx["wlc_counts"], ctx["kjv_counts"]
    plan = {}
    for c, s in counts.items():
        w, k = W[bid].get(c, 0), K.get(bid, {}).get(c, 0)
        has_map = c in vm.kch.get(bid, set())
        if not has_map:
            plan[c] = ("mt", True)        # KJV == MT here, nothing to convert
        elif s == k and s != w:
            plan[c] = ("kjv", True)
        elif s == w and s != k:
            plan[c] = ("mt", True)
        elif s == k == w:
            plan[c] = ("kjv", True)
        else:
            plan[c] = ("kjv" if abs(s - k) <= abs(s - w) else "mt", False)
    return plan


DAN_SPECIAL = "special"


def vulgate_targets(bid, verses, ctx):
    """Heuristic Vulgate-numbering -> MT key for one (non-Psalms) MT book.

    Returns (plan, [(src_c, src_v, target_book, target_key, text)])."""
    vm = ctx["versemap"]
    counts = collections.defaultdict(int)
    for c, v, _t in verses:
        ci, vi = parse_num(c), parse_num(v)
        if ci is not None and vi is not None:
            counts[ci] = max(counts[ci], vi)
    plan = vulgate_chapter_plan(bid, counts, ctx)
    out = []
    for c, v, txt in verses:
        ci, vi = parse_num(c), parse_num(v)
        if ci is None or vi is None:
            continue
        tb, tk = bid, None
        if bid == "Dan" and ci == 3 and 24 <= vi <= 90:
            tb, tk = "PrAzar", ckey(1, vi - 23)
        elif bid == "Dan" and ci == 3 and vi > 90:
            tk = ckey(3, vi - 67)
        elif bid == "Dan" and ci in (13, 14):
            tb, tk = ("Sus" if ci == 13 else "Bel"), ckey(1, vi)
        elif plan[ci][0] == "kjv":
            tk = ckey(*vm.map(bid, ci, vi))
        else:
            tk = ckey(ci, vi)
        out.append((ci, vi, tb, tk, txt))
    return plan, out


STOP = set("""the and of to in that he his him they them it is was for with a shall be i not unto all thou
thee thy which my me will from upon you your their there as by but this are were have had who on at so
or an us we our out up said no when then also because her she what into these those one""".split())


def _toks(s):
    return {w[:5] for w in re.findall(r"[a-z]+", s.lower()) if w not in STOP and len(w) > 2}


def _sim(x, y):
    if not x or not y:
        return 0.0
    return len(x & y) / min(len(x), len(y))


def align_to_web(bid, items, web_book, wlc_keys):
    """Refine heuristic targets for one book by monotone alignment of the English text
    (Douay-Rheims) against the WEB in MT numbering. A verse moves off its heuristic key only
    when the word overlap supports it; a verse whose heuristic key is not an MT verse may also
    stay unassigned (keeps its own key). items: [(c, v, key, text)]. Returns {(c,v): key}."""
    import bisect
    T = sorted(wlc_keys, key=split_key)
    if not T or not items:
        return {}
    Tn = [split_key(k) for k in T]
    tidx = {k: i for i, k in enumerate(T)}
    ttok = [_toks(web_book.v.get(k, "")) for k in T]
    seq = []
    for c, v, k, t in items:
        if k in tidx:
            seq.append((c, v, tidx[k], True, _toks(t)))
        else:
            h = min(bisect.bisect_left(Tn, split_key(k)), len(T) - 1)
            seq.append((c, v, h, False, _toks(t)))
    BAND, PRIOR, MERGE, SKIP = 6, 0.25, 0.35, 0.15
    NEG = -1e9
    prev = None   # j -> (score, prev_j, assigned)
    back = []
    for c, v, h, onkey, tk in seq:
        cur = {}
        lo, hi = max(0, h - BAND), min(len(T) - 1, h + BAND)
        for j in range(lo, hi + 1):
            sc = _sim(tk, ttok[j]) + (PRIOR if (onkey and j == h) else 0.0)
            if prev is None:
                cur[j] = (sc, None, True)
                continue
            bst, bj = NEG, None
            for j2, (s2, _, _a) in prev.items():
                if j2 < j and s2 > bst:
                    bst, bj = s2, j2
                elif j2 == j and s2 - MERGE > bst:
                    bst, bj = s2 - MERGE, j2
            if bj is not None:
                cur[j] = (bst + sc, bj, True)
        if not onkey and prev is not None:
            for j2, (s2, _, _a) in prev.items():
                if j2 not in cur or cur[j2][0] < s2 + SKIP:
                    cur[j2] = (s2 + SKIP, j2, False)
        if not cur:
            # band lies before every previous state (big jump back): restart the chain here
            pbest = max(prev, key=lambda x: prev[x][0])
            cur = {j: (prev[pbest][0] + _sim(tk, ttok[j]), pbest, True) for j in range(lo, hi + 1)}
        back.append(cur)
        prev = cur
    j = max(prev, key=lambda x: prev[x][0])
    res = {}
    for n in range(len(seq) - 1, -1, -1):
        c, v = seq[n][0], seq[n][1]
        _s, pj, assigned = back[n][j]
        if assigned:
            res[(c, v)] = T[j]
        j = pj
    return res


def dra_alignment(a, ctx):
    """Per MT book: {(c,v) in Vulgate numbering: MT key}, derived from Douay-Rheims vs WEB, plus
    DRA chapter verse counts (to check the Vulgate shares the division)."""
    if "dra_align" in ctx:
        return ctx["dra_align"]
    web = web_corpus(a, ctx)
    data, _ = parse_usfx(a.dra)
    res, counts, changed = {}, {}, collections.Counter()
    for code, verses in data.items():
        bid = B.USFX.get(code)
        if bid not in B.ENG or bid == "Ps":
            continue
        plan, targets = vulgate_targets(bid, verses, ctx)
        cnt = collections.defaultdict(int)
        for c, v, *_ in targets:
            cnt[c] = max(cnt[c], v)
        counts[bid] = cnt
        items = [(c, v, k, t) for c, v, tb, k, t in targets if tb == bid]
        al = align_to_web(bid, items, web.books[bid], ctx["wlc_keys"][bid])
        heur = {(c, v): k for c, v, k, _t in items}
        for cv, k in al.items():
            if heur.get(cv) != k:
                changed[(bid, cv[0])] += 1
        res[bid] = al
    ctx["dra_align"] = (res, counts, changed)
    return ctx["dra_align"]


def build_vulgate_like(a, ctx, cid, path, meta):
    data, _ = parse_usfx(path)
    align, dra_counts, changed = dra_alignment(a, ctx)
    corp = Corpus(cid, **meta)
    report, moved = [], collections.Counter()
    names = {"PrAzar": "Prayer of Azariah & Song of the Three (Dan 3:24–90)",
             "Sus": "Susanna (Dan 13)", "Bel": "Bel and the Dragon (Dan 14)"}
    for code, verses in data.items():
        if code in NT_CODES:
            continue
        bid = B.USFX.get(code)
        if not bid:
            continue
        mt = bid if bid in B.ENG else None
        if not mt:
            bk = corp.book(bid, USFX_NAMES.get(code, bid), None)
            for c, v, txt in verses:
                ci, vi = parse_num(c), parse_num(v)
                if ci is not None and vi is not None:
                    bk.add(ckey(ci, vi), txt)
            continue
        bk = corp.book(bid, B.ENG[bid], bid)
        if bid == "Ps":
            for c, v, txt in verses:
                ci, vi = parse_num(c), parse_num(v)
                r = lxx_ps_to_mt(ci, vi)
                if r is None:
                    corp.book("Ps151", "Psalm 151", None).add(ckey(1, vi), txt, ckey(ci, vi))
                else:
                    bk.add(ckey(*r), txt, ckey(ci, vi))
            continue
        plan, targets = vulgate_targets(bid, verses, ctx)
        for c, (how, certain) in sorted(plan.items()):
            if how == "kjv" and c in ctx["versemap"].kch.get(bid, set()):
                report.append(f"{bid} {c}" + ("" if certain else "?"))
        own = collections.defaultdict(int)
        for c, v, *_ in targets:
            own[c] = max(own[c], v)
        al = align.get(bid, {})
        dc = dra_counts.get(bid, {})
        for c, v, tb, k, txt in targets:
            if tb != bid:
                corp.book(tb, names[tb], None).add(k, txt, "Dan " + ckey(c, v))
                continue
            if (c, v) in al and own[c] == dc.get(c):
                if al[(c, v)] != k:
                    moved[(bid, c)] += 1
                k = al[(c, v)]
            bk.add(k, txt, ckey(c, v))
    ctx.setdefault("vul_plan", {})[cid] = report
    ctx.setdefault("vul_moved", {})[cid] = moved
    corp.write(a.out)
    return corp


VUL_NOTES_COMMON = (
    "Psalms converted from Vulgate (LXX) numbering to MT (Vulgate titles are counted as verses, as "
    "in MT); verse numbers inside a psalm are kept, so a few psalms whose verse division differs "
    "(e.g. MT Ps 11, 44, 56, 73) can be off by one. Outside Psalms the Vulgate follows neither MT "
    "nor KJV consistently. Step 1: each chapter's verse count was compared with MT and KJV; where "
    "it matches KJV the KJV->MT VerseMap is applied (e.g. Gen 31–32, Exod 8, 22, Lev 6, Num 16–17, "
    "Deut 12–13, 22–23, 29, 1Kgs 4–5, 1Chr 6, Neh 4, 7, 9–10, Isa 9, 64, Jer 9, Ezek 20–21, Dan 5–6, "
    "Joel 2–3, Zech 1–2, Mal 4), where it matches MT the source number is kept (e.g. Num 29–30, "
    "1Kgs 22, Hos 13–14, Jonah 1–2, Dan 4). Step 2: the Douay-Rheims (same numbering) was aligned "
    "verse by verse against the WEB (in MT numbering) by word overlap, and verses were moved off "
    "the step-1 key only where the text clearly supports it; the same moves are applied to the "
    "Vulgate where its chapter has the same verse count as the Douay-Rheims. This re-aligned "
    "internal division differences in e.g. Gen 50, Exod 38–40, Num 13, 15, 20, 27, Josh 4–5, 21, "
    "Jer 37, Amos 6, Mic 5, Hag 1–2, Job 16, 39–41, Song 1, 5–6, Eccl 7, Neh 7, 12. Where one "
    "source verse covers two MT verses, or two source verses one MT verse, texts are joined under "
    "one key (orig shows e.g. '20:42+20:43'). Remaining uncertainty: isolated verses in chapters "
    "with different internal division (e.g. Lev 15, 22, Judg 19, Ezek 46, 1Chr 11, 25, 2Chr 28) "
    "may be off by one. Daniel 3:24–90 (Prayer of Azariah/Song) moved to book PrAzar, "
    "Dan 3:91–100 = MT 3:24–33, Dan 13 = Sus, Dan 14 = Bel. Esther 10:4–16:24 (Greek additions) "
    "kept under their Vulgate numbers (no MT counterpart).")


def build_vul(a, ctx):
    meta = dict(name="Vulgate (Clementine)", lang="la", dir="ltr", script="latin", kind="text",
                license="Public Domain", source="https://github.com/seven1m/open-bibles (lat-clementine.usfx.xml)",
                attribution="Biblia Sacra juxta Vulgatam Clementinam (1592), public domain electronic text via open-bibles / eBible.org.",
                notes=VUL_NOTES_COMMON)
    return build_vulgate_like(a, ctx, "vul", a.vul, meta)


def build_dra(a, ctx):
    meta = dict(name="Douay-Rheims (Challoner)", lang="en", dir="ltr", script="latin", kind="text",
                license="Public Domain", source="https://github.com/seven1m/open-bibles (eng-dra.usfx.xml)",
                attribution="Douay-Rheims Bible, Challoner revision (1752), public domain, via open-bibles / eBible.org.",
                notes="Douay-Rheims follows Vulgate numbering (book ids normalised to OSIS: its "
                      "1–4 Kings = 1Sam, 2Sam, 1Kgs, 2Kgs; 1–2 Paralipomenon = 1Chr, 2Chr; 1–2 Esdras = "
                      "Ezra, Neh). Same conversion as the Vulgate corpus: " + VUL_NOTES_COMMON)
    return build_vulgate_like(a, ctx, "dra", a.dra, meta)


# --------------------------------------------------------------------------- Sefaria


def strip_footnotes(s):
    # remove <sup ...>..</sup> and <i class="footnote">...</i> (nested <i> aware)
    s = re.sub(r"<sup[^>]*>.*?</sup>", "", s, flags=re.S)
    out = []
    i = 0
    pat = re.compile(r'<i\b[^>]*class="footnote"[^>]*>')
    while True:
        m = pat.search(s, i)
        if not m:
            out.append(s[i:])
            break
        out.append(s[i:m.start()])
        depth = 1
        j = m.end()
        tagre = re.compile(r"<(/?)i\b[^>]*>")
        while depth and j < len(s):
            t = tagre.search(s, j)
            if not t:
                j = len(s)
                break
            depth += -1 if t.group(1) else 1
            j = t.end()
        i = j
    return "".join(out)


def clean_html(s, english=False):
    if not s:
        return ""
    s = strip_footnotes(s)
    if english:
        # JPS repeats the penultimate verse in small type at book ends (liturgical custom)
        s = re.sub(r"<br\s*/?>\s*<small>\s*\[.*?\]\s*</small>", "", s, flags=re.S)
    s = re.sub(r"<br\s*/?>", " ", s)
    s = re.sub(r"<[^>]+>", "", s)
    s = html.unescape(s)
    if english:
        # transliterated Aramaic in angle brackets (Etheridge/CAL style) and stray tags
        s = re.sub(r"<\s*/?\s*[^<>\s]{0,30}\s*>", "", s)
        s = re.sub(r"^\s*Chapter\s*\d+\s+line\s*\d+\s*", "", s)
        s = re.sub(r"[<>]+", " ", s)
    s = s.replace("‎", "").replace("‏", "")
    return ws(s)


def sefaria_index(sdir):
    with open(os.path.join(sdir, "manifest.json"), encoding="utf-8") as fh:
        man = json.load(fh)
    return man


def sefaria_text(sdir, fname):
    with open(os.path.join(sdir, fname), encoding="utf-8") as fh:
        d = json.load(fh)
    return d["text"]


def sefaria_to_mt(bid, c, v):
    """Sefaria (like most Jewish editions) numbers the Decalogue by the upper accentuation:
    Exod 20:13 and Deut 5:17 each hold the four short commandments that WLC/BHS number as
    four verses, so later verses are 3 lower than in WLC. Map them to WLC keys."""
    if bid == "Exod" and c == 20 and v >= 14:
        return c, v + 3
    if bid == "Deut" and c == 5 and v >= 18:
        return c, v + 3
    return c, v


def iter_sefaria(text):
    if not isinstance(text, list):
        return
    for ci, ch in enumerate(text, 1):
        if isinstance(ch, str):
            ch = [ch]
        if not isinstance(ch, list):
            continue
        for vi, v in enumerate(ch, 1):
            if isinstance(v, list):
                v = " ".join(x for x in v if isinstance(x, str))
            if isinstance(v, str) and v.strip():
                yield ci, vi, v


def has_latin(s):
    return re.search(r"[A-Za-z]{3}", s) is not None


SEF_DEC = ("Sefaria numbers the Decalogue by the upper accentuation (Exod 20:13 and Deut 5:17 each "
           "contain four commandments); these are stored under WLC 20:13 / 5:17 and the following "
           "verses shifted +3 to WLC numbering (orig gives the Sefaria number), so WLC Exod 20:14-16 "
           "and Deut 5:18-20 have no separate entry. Num 25:19 is included in 26:1 as in the source.")


def build_jps(a, ctx):
    man = sefaria_index(a.sefaria)
    corp = Corpus(
        "jps", name="JPS 1917", lang="en", dir="ltr", script="latin", kind="text",
        license="Public Domain", source="https://www.sefaria.org (The Holy Scriptures: A New Translation, JPS 1917)",
        attribution="The Holy Scriptures According to the Masoretic Text: A New Translation, Jewish Publication Society, 1917; public domain; text via Sefaria.",
        notes="Hebrew (MT) versification as in the source. Footnote markers removed; the small-type "
              "repetition of the penultimate verse at the end of Isaiah, Malachi, Lamentations and "
              "Ecclesiastes is omitted. " + SEF_DEC)
    for e in man:
        if e["language"] != "English" or "JPS 1917" not in e["versionTitle"]:
            continue
        bid = B.SEFARIA.get(e["title"])
        if not bid:
            continue
        bk = corp.book(bid, B.ENG[bid], bid)
        for c, v, t in iter_sefaria(sefaria_text(a.sefaria, e["file"])):
            bk.add(ckey(*sefaria_to_mt(bid, c, v)), clean_html(t, english=True), ckey(c, v))
    corp.write(a.out)
    return corp


TORAH = ["Gen", "Exod", "Lev", "Num", "Deut"]
SEF_TORAH_NAME = {"Gen": "Genesis", "Exod": "Exodus", "Lev": "Leviticus", "Num": "Numbers", "Deut": "Deuteronomy"}
OK_LICENSES = {"Public Domain", "CC0", "CC-BY"}


def tg_title(bid):
    """Sefaria title of the main Targum for an MT book."""
    sec = {b[0]: b[3] for b in B.BOOKS}[bid]
    sname = {v: k for k, v in B.SEFARIA.items()}[bid]
    if bid in TORAH:
        return "Onkelos " + sname
    if bid in ("1Chr", "2Chr"):
        return "Targum of " + sname
    if sec in ("Former Prophets", "Latter Prophets", "The Twelve"):
        return "Targum Jonathan on " + sname
    return "Aramaic Targum to " + sname


def sefaria_versions(man, title, lang):
    return [e for e in man if e["title"] == title and e["language"] == lang]


def lic_of(e):
    return e.get("license") or "None"


def build_tg(a, ctx):
    man = sefaria_index(a.sefaria)
    corp = Corpus(
        "tg", name="Targum", lang="arc", dir="rtl", script="hebrew", kind="text",
        license="Public Domain / CC BY-SA (per book)",
        source="https://www.sefaria.org",
        attribution=("Aramaic Targumim via Sefaria: Torah = Targum Onkelos vocalized according to the "
                     "Yemenite Taj (CC BY-SA); Prophets = Targum Jonathan (Mikraot Gedolot, public "
                     "domain); Writings = Aramaic Targum to the Writings (Mikraot Gedolot, public domain); "
                     "Chronicles = Targum of Chronicles (Wikisource, public domain). Per-book source and "
                     "licence in the books list."),
        notes=("Keys follow Sefaria's Hebrew (MT) versification. Supplementary/alternative targum "
               "passages printed in Mikraot Gedolot (marked ת\"א / תוספתא) are kept inside the verse. "
               "No Targum exists for Daniel, Ezra or Nehemiah. " + SEF_DEC))
    for bid in B.OSIS:
        title = tg_title(bid)
        cands = sefaria_versions(man, title, "Hebrew")
        if bid in TORAH:
            cands = [e for e in cands if e["versionTitle"].strip().startswith("Targum Onkelos, vocalized according to the Yemenite Taj")]
        elif bid in ("1Chr", "2Chr"):
            cands = [e for e in cands if "Wikisource" in e["versionTitle"]]
        else:
            cands = [e for e in cands if e["versionTitle"] == "Mikraot Gedolot"]
        if not cands:
            continue
        e = cands[0]
        bk = corp.book(bid, B.ENG[bid], bid, source=f"Sefaria: {title} — {e['versionTitle'].strip()}",
                       license=lic_of(e))
        for c, v, t in iter_sefaria(sefaria_text(a.sefaria, e["file"])):
            bk.add(ckey(*sefaria_to_mt(bid, c, v)), clean_html(t), ckey(c, v))
    corp.write(a.out)
    return corp


def build_tgpj(a, ctx):
    man = sefaria_index(a.sefaria)
    corp = Corpus(
        "tgpj", name="Targum Pseudo-Jonathan", lang="arc", dir="rtl", script="hebrew", kind="text",
        license="Public Domain", source="https://www.sefaria.org (Targum Jonathan on the Torah)",
        attribution="Targum Pseudo-Jonathan (\"Targum Jonathan ben Uzziel\") on the Torah, public domain text via Sefaria.",
        notes="Keys follow Sefaria's Hebrew (MT) versification. " + SEF_DEC)
    for bid in TORAH:
        title = "Targum Jonathan on " + SEF_TORAH_NAME[bid]
        cands = sefaria_versions(man, title, "Hebrew")
        if not cands:
            continue
        e = cands[0]
        bk = corp.book(bid, B.ENG[bid], bid, source=f"Sefaria: {title} — {e['versionTitle']}", license=lic_of(e))
        for c, v, t in iter_sefaria(sefaria_text(a.sefaria, e["file"])):
            bk.add(ckey(*sefaria_to_mt(bid, c, v)), clean_html(t), ckey(c, v))
    corp.write(a.out)
    return corp


def rank_english(e):
    vt = e["versionTitle"]
    if "Etheridge" in vt:
        return 0
    if vt == "Sefaria Community Translation":
        return 1
    if lic_of(e) == "Public Domain":
        return 2
    return 3  # CC-BY


def build_english_targum(a, ctx, cid, titles, meta):
    """titles: list of (bid, sefaria title). Primary version by preference; verses it lacks are
    filled from the next allowed versions (all PD/CC0/CC-BY), recorded per book."""
    man = sefaria_index(a.sefaria)
    corp = Corpus(cid, **meta)
    skipped = []
    for bid, title in titles:
        allv = sefaria_versions(man, title, "English")
        ok = [e for e in allv if lic_of(e) in OK_LICENSES and not e["versionTitle"].startswith("Yalkut")
              and "[fr]" not in e["versionTitle"]]
        for e in allv:
            if e not in ok:
                skipped.append(f"{bid}: {e['versionTitle'][:60]} ({lic_of(e)})")
        ok.sort(key=rank_english)
        if not ok:
            continue
        texts = []
        for e in ok:
            vv = {}
            for c, v, t in iter_sefaria(sefaria_text(a.sefaria, e["file"])):
                t2 = clean_html(t, english=True)
                if t2 and has_latin(t2):
                    vv[ckey(*sefaria_to_mt(bid, c, v))] = (t2, ckey(c, v))
            if vv:
                texts.append((e, vv))
        if not texts:
            continue
        used = []
        merged = {}
        for e, vv in texts:
            n = 0
            for k, t in vv.items():
                if k not in merged:
                    merged[k] = t
                    n += 1
            if n:
                used.append((e, n))
        src = "; ".join(f"Sefaria: {title} — {e['versionTitle'].strip()} ({n} verses)" for e, n in used)
        lic = "; ".join(dict.fromkeys(lic_of(e) for e, _ in used))
        bk = corp.book(bid, B.ENG[bid], bid, source=src, license=lic)
        for k in sorted(merged, key=split_key):
            bk.add(k, *merged[k])
    corp.write(a.out)
    ctx.setdefault("skipped", {})[cid] = skipped
    return corp


def build_tgen(a, ctx):
    titles = [(bid, tg_title(bid)) for bid in B.OSIS]
    meta = dict(name="Targum (English)", lang="en", dir="ltr", script="latin", kind="text",
                license="Public Domain / CC0 / CC BY (per book)", source="https://www.sefaria.org",
                attribution=("English translations of the Targumim in the `tg` corpus, via Sefaria. Only "
                             "public-domain, CC0 or CC BY versions are used (J. W. Etheridge 1862, Sefaria "
                             "Community Translation, London Chaldee Paraphrase of Isaiah 1871, C. D. Ginsburg "
                             "1861, ...); per-book source and licence in the books list."),
                notes=("Per book the preferred version is Etheridge, then the Sefaria Community Translation, "
                       "then other public-domain versions; where the preferred version is fragmentary, "
                       "missing verses are filled from the other permitted versions (listed with verse "
                       "counts in each book's source). Versions with NC, unknown or no licence (e.g. "
                       "Metsudah, van Staalduine-Sulman, Brady, Levey, Treat, Cook) are not used, so "
                       "several books are partial or absent. Torah = Onkelos translations only. " + SEF_DEC))
    return build_english_targum(a, ctx, "tgen", titles, meta)


def build_tgpjen(a, ctx):
    titles = [(bid, "Targum Jonathan on " + SEF_TORAH_NAME[bid]) for bid in TORAH]
    meta = dict(name="Targum Pseudo-Jonathan (English)", lang="en", dir="ltr", script="latin", kind="text",
                license="Public Domain", source="https://www.sefaria.org",
                attribution="J. W. Etheridge, The Targums of Onkelos and Jonathan ben Uzziel on the Pentateuch (London, 1862–65), public domain, via Sefaria.",
                notes="Aligned with `tgpj` (MT versification). Etheridge preferred; gaps filled from other "
                      "permitted versions as listed per book. " + SEF_DEC)
    return build_english_targum(a, ctx, "tgpjen", titles, meta)


# --------------------------------------------------------------------------- verification


def kjv_counts_from_web(a):
    """KJV chapter verse counts: WEB follows KJV numbering exactly in the OT."""
    data, _ = parse_usfx(a.web)
    K = collections.defaultdict(dict)
    for code, verses in data.items():
        bid = B.USFX.get(code)
        if bid not in B.ENG:
            continue
        for c, v, _t in verses:
            ci, vi = parse_num(c), parse_num(v)
            if ci and vi:
                K[bid][ci] = max(K[bid].get(ci, 0), vi)
    return K


def load_book(outdir, cid, bid):
    p = os.path.join(outdir, cid, bid + ".json")
    if not os.path.exists(p):
        return None
    with open(p, encoding="utf-8") as fh:
        return json.load(fh)


def verse_text(val):
    if isinstance(val, list):
        return " ".join(w[0] for w in val)
    return val


def verify(a, ctx, built):
    print("\n=== Summary ===")
    W = ctx["wlc_keys"]
    for cid in built:
        with open(os.path.join(a.out, cid, "index.json"), encoding="utf-8") as fh:
            man = json.load(fh)
        nb = len(man["books"])
        nv = sum(b["verses"] for b in man["books"])
        # how many keys of MT books exist in WLC
        inmt = tot = 0
        for b in man["books"]:
            if b["mt"] and b["id"] in B.ENG:
                d = load_book(a.out, cid, b["id"])
                for k in d["v"]:
                    tot += 1
                    inmt += k in W[b["id"]]
        pct = f"{100.0 * inmt / tot:.1f}%" if tot else "-"
        print(f"{cid:7s} books={nb:3d} verses={nv:6d}  MT-book keys present in WLC: {pct}")
    print("\n=== Spot checks ===")
    for ref in ["Gen 32:1", "Ps 23:1", "Joel 3:1", "Mal 3:19", "Ps 10:1"]:
        bid, k = ref.split()
        print(f"--- {ref}")
        for cid in built:
            d = load_book(a.out, cid, bid)
            if d and k in d["v"]:
                o = d.get("orig", {}).get(k)
                t = verse_text(d["v"][k])
                print(f"  {cid:7s}{'(' + o + ')' if o else '':14s} {t[:110]}")


# --------------------------------------------------------------------------- main


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--only", default=",".join(ALL))
    ap.add_argument("--lxx", default=os.path.join(HOME, "src/LXX/tf/1935"))
    ap.add_argument("--syr", default=os.path.join(HOME, "src/peshitta/tf/0.2"))
    ap.add_argument("--vul", default=os.path.join(HOME, "src/openbibles/lat-clementine.usfx.xml"))
    ap.add_argument("--web", default=os.path.join(HOME, "src/openbibles/eng-web.usfx.xml"))
    ap.add_argument("--dra", default=os.path.join(HOME, "src/openbibles/eng-dra.usfx.xml"))
    ap.add_argument("--sefaria", default=os.path.join(HOME, "dl/sefaria"))
    ap.add_argument("--versemap", default=os.path.join(HOME, "src/morphhb/wlc/VerseMap.xml"))
    ap.add_argument("--wlc", default=None, help="morphhb wlc dir (default: VerseMap's dir)")
    ap.add_argument("--out", default=os.path.join(REPO, "site/data"))
    ap.add_argument("--no-verify", action="store_true")
    a = ap.parse_args()
    a.wlc = a.wlc or os.path.dirname(a.versemap)
    only = [x for x in a.only.split(",") if x]
    ctx = {"versemap": VerseMap(a.versemap)}
    ctx["wlc_counts"], ctx["wlc_keys"] = load_wlc_counts(a.wlc)
    if {"vul", "dra"} & set(only):
        ctx["kjv_counts"] = kjv_counts_from_web(a)
    fns = {"lxx": build_lxx, "syr": build_syr, "vul": build_vul, "web": build_web, "dra": build_dra,
           "jps": build_jps, "tg": build_tg, "tgpj": build_tgpj, "tgen": build_tgen, "tgpjen": build_tgpjen}
    for cid in only:
        fns[cid](a, ctx)
    for cid, rep in ctx.get("vul_plan", {}).items():
        print(f"[{cid}] chapters converted via KJV map ('?' = count matched neither MT nor KJV): {' | '.join(rep)}")
    for cid, mv in ctx.get("vul_moved", {}).items():
        print(f"[{cid}] verses re-aligned by text comparison (book ch: n): "
              + ", ".join(f"{b} {c}: {n}" for (b, c), n in sorted(mv.items(), key=lambda x: (B.OSIS.index(x[0][0]), x[0][1]))))
    for cid, sk in ctx.get("skipped", {}).items():
        print(f"[{cid}] versions not used (licence): {sk}")
    if not a.no_verify:
        built = [c for c in ALL if os.path.exists(os.path.join(a.out, c, "index.json"))]
        verify(a, ctx, built)


if __name__ == "__main__":
    main()

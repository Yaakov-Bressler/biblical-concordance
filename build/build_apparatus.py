#!/usr/bin/env python3
"""Build textual-criticism / apparatus corpora for site/data.

Corpora written (see build/DATA_FORMAT.md):
  mam   Miqra according to the Masorah (OSIS MAPM.xml)
  sp    Samaritan Pentateuch (Text-Fabric, DT-UCPH/sp)
  dss   Biblical Dead Sea Scrolls (Text-Fabric, ETCBC/dss)
  xref  OpenBible.info cross references (converted to MT numbering)

Usage:
  build_apparatus.py [--only mam,sp,dss,xref]
      --mapm  src/morphhb/MAPM/MAPM.xml
      --sp    src/sp/tf/7.5.1
      --dss   src/dss/tf/2.0.10
      --xref  dl/xref/cross_references.txt
      --versemap src/morphhb/wlc/VerseMap.xml
      [--out site/data]
"""
import argparse
import json
import os
import re
import sys
from collections import OrderedDict, defaultdict

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import books  # noqa: E402

DEFAULT_OUT = os.path.join(os.path.dirname(HERE), "site", "data")
ORDER = {b: i for i, b in enumerate(books.OSIS)}


def dump(path, obj):
    with open(path, "w", encoding="utf-8") as f:
        json.dump(obj, f, ensure_ascii=False, separators=(",", ":"))


def vkey(k):
    c, v = k.split(":")
    return (int(c), int(v))


def write_manifest(outdir, meta, counts):
    m = OrderedDict(meta)
    m["books"] = [
        {"id": b, "name": books.ENG.get(b, b), "mt": b if b in ORDER else None, "verses": counts[b]}
        for b in sorted(counts, key=lambda b: ORDER.get(b, 999))
    ]
    # keep "books" before license fields as in the spec example
    order = ["id", "name", "lang", "dir", "script", "kind", "books", "license", "source", "attribution", "notes"]
    out = OrderedDict((k, m[k]) for k in order if k in m)
    for k in m:
        if k not in out:
            out[k] = m[k]
    dump(os.path.join(outdir, "index.json"), out)


WS = re.compile(r"[\s　 ]+")


def clean(s):
    return WS.sub(" ", s).strip()


# ---------------------------------------------------------------- MAM
def build_mam(path, out):
    from lxml import etree

    NS = "{http://www.bibletechnologies.net/2003/OSIS/namespace}"
    tree = etree.parse(path)
    root = tree.getroot()

    data = {}  # book -> {"v":{}, "notes":{}, "kq":{}}
    state = {"cur": None, "buf": [], "notes": [], "kq": [], "ketiv": None, "qere": None}

    def emit(s):
        if state["cur"] and s:
            state["buf"].append(s)

    def flush():
        cur = state["cur"]
        if not cur:
            return
        b, c, v = cur.split(".")
        d = data.setdefault(b, {"v": {}, "notes": {}, "kq": {}})
        k = f"{c}:{v}"
        d["v"][k] = re.sub(r"־\s*־", "־", clean("".join(state["buf"])))
        if state["notes"]:
            d["notes"][k] = state["notes"]
        if state["ketiv"] is not None:  # ketiv with no following qere
            state["kq"].append([state["ketiv"], ""])
        if state["qere"] is not None:
            state["kq"].append(["", state["qere"]])
        if state["kq"]:
            d["kq"][k] = state["kq"]
        state.update(cur=None, buf=[], notes=[], kq=[], ketiv=None, qere=None)

    def seg_text(el):
        """Text of a seg without nested notes (which are recorded as notes)."""
        parts = [el.text or ""]
        for ch in el:
            if isinstance(ch.tag, str) and ch.tag == NS + "note":
                if state["cur"]:
                    state["notes"].append([ch.get("type") or "note", clean("".join(ch.itertext()))])
            elif isinstance(ch.tag, str):
                parts.append(seg_text(ch))
            parts.append(ch.tail or "")
        return clean("".join(parts))

    def walk(el):
        tag = el.tag.replace(NS, "") if isinstance(el.tag, str) else None
        typ = el.get("type") if tag else None
        recurse = True
        if tag is None:  # comment / PI
            recurse = False
        elif tag == "verse":
            if el.get("sID"):
                flush()
                state["cur"] = el.get("osisID")
            elif el.get("eID"):
                flush()
            recurse = False
        elif tag in ("title", "header"):
            recurse = False
        elif tag == "note":
            if state["cur"]:
                state["notes"].append([typ or "note", clean("".join(el.itertext()))])
            recurse = False
        elif tag == "lb":
            emit(" ")
        elif tag == "seg":
            txt = seg_text(el)
            if typ == "x-ketiv":
                if state["qere"] is not None:  # MAM sometimes gives the qere first
                    state["kq"].append([txt, state["qere"]])
                    state["qere"] = None
                else:
                    if state["ketiv"] is not None:
                        state["kq"].append([state["ketiv"], ""])
                    state["ketiv"] = txt
                recurse = False
            elif typ == "x-qere":
                if state["ketiv"] is not None:
                    state["kq"].append([state["ketiv"], txt])
                    state["ketiv"] = None
                else:
                    if state["qere"] is not None:
                        state["kq"].append(["", state["qere"]])
                    state["qere"] = txt
                emit(txt)
                recurse = False
            elif typ == "x-ketiv-velo-qere":
                state["kq"].append([txt.strip("()"), ""])
                recurse = False
            elif typ == "x-qere-velo-ketiv":
                q = txt.strip("[]")
                state["kq"].append(["", q])
                emit(q)
                recurse = False
            elif typ == "x-good-ending":
                state["notes"].append(["x-good-ending", txt])
                recurse = False
            elif typ == "x-reversednun":
                state["notes"].append(["x-reversednun", txt])
                recurse = False
            elif typ == "x-space":
                emit(" ")
                recurse = False
            # x-big, x-small, x-suspended, x-paseq, x-implicit-maqaf: keep text
        if recurse:
            if el.text:
                emit(el.text)
            for ch in el:
                walk(ch)
                if ch.tail:
                    emit(ch.tail)

    body = root.find(f"{NS}osisText")
    for ch in body:
        walk(ch)
    flush()

    counts = {}
    os.makedirs(out, exist_ok=True)
    for b, d in data.items():
        obj = {"b": b, "v": d["v"]}
        if d["notes"]:
            obj["notes"] = d["notes"]
        if d["kq"]:
            obj["kq"] = d["kq"]
        dump(os.path.join(out, f"{b}.json"), obj)
        counts[b] = len(d["v"])
    write_manifest(out, {
        "id": "mam", "name": "Miqra according to the Masorah (MAM)", "lang": "he", "dir": "rtl",
        "script": "hebrew", "kind": "apparatus",
        "license": "CC BY-SA 4.0",
        "source": "https://github.com/openscriptures/morphhb (MAPM/MAPM.xml, generated by MAM-basics)",
        "attribution": "Miqra according to the Masorah, prepared by Seth (Avi) Kadish from materials developed at "
                       "Hebrew Wikisource, with technical assistance from Erel Segal-Halevi and Benjamin Denckla. "
                       "Attribution: Hebrew Wikisource, "
                       "https://en.wikisource.org/wiki/User:Dovi/Miqra_according_to_the_Masorah#beginning. "
                       "OSIS conversion by David Troidl and Ben Denckla.",
        "notes": "BHS verse numbering (as WLC). Text shows the qere; ketiv/qere pairs are in `kq` "
                 "([ketiv, qere]; empty ketiv = qere velo ketiv, empty qere = ketiv velo qere). `notes` holds the "
                 "edition's notes: x-scroll-difference, x-slh-word (large/small/hung letters), "
                 "x-silluq-before-meteg, variant (English numbering notes), plus x-good-ending and "
                 "x-reversednun moved out of the text. The source has no petucha/setuma markers.",
    }, counts)
    return counts


# ---------------------------------------------------------------- SP
def build_sp(path, out):
    from tf.fabric import Fabric

    TF = Fabric(locations=path, silent="deep")
    api = TF.load("g_cons_utf8 trailer book chapter verse var_ft_utf8 var_ft_type var_ft_span", silent="deep")
    F, L = api.F, api.L
    data = {}
    nvar = 0
    for vn in F.otype.s("verse"):
        bk = books.SP[F.book.v(L.u(vn, "book")[0])]
        ch = F.chapter.v(L.u(vn, "chapter")[0])
        k = f"{ch}:{F.verse.v(vn)}"
        ws = L.d(vn, "word")
        text = clean("".join((F.g_cons_utf8.v(w) or "") + (F.trailer.v(w) or "") for w in ws))
        d = data.setdefault(bk, {"v": {}, "var": {}})
        d["v"][k] = text
        vs = []
        for i, w in enumerate(ws):
            rd = F.var_ft_utf8.v(w)
            if rd is None and not F.var_ft_type.v(w):
                continue
            span = F.var_ft_span.v(w) or 1
            ours = clean("".join((F.g_cons_utf8.v(x) or "") + (F.trailer.v(x) or "") for x in ws[i:i + span]))
            typ = (F.var_ft_type.v(w) or "").replace("_", " ")
            vs.append(f"{ours} ] {rd if rd else '—'} (T&F{': ' + typ if typ else ''})")
        if vs:
            d["var"][k] = vs
            nvar += len(vs)
    counts = {}
    os.makedirs(out, exist_ok=True)
    for b, d in data.items():
        obj = {"b": b, "v": d["v"]}
        if d["var"]:
            obj["var"] = d["var"]
        dump(os.path.join(out, f"{b}.json"), obj)
        counts[b] = len(d["v"])
    write_manifest(out, {
        "id": "sp", "name": "Samaritan Pentateuch (CACCHT)", "lang": "he", "dir": "rtl", "script": "hebrew",
        "kind": "apparatus", "license": "CC BY-NC 4.0", "source": "https://github.com/DT-UCPH/sp",
        "attribution": "Christian Canu Højgaard, Martijn Naaijer, & Stefan Schorch (2023). Text-Fabric Dataset of "
                       "the Samaritan Pentateuch. Zenodo. https://doi.org/10.5281/zenodo.7734632 (data version 7.5.1). "
                       "See Naaijer, Højgaard, Schorch & Ehrensvärd (2024), Research Data Journal for the Humanities "
                       "and Social Sciences 9(1), https://doi.org/10.1163/24523666-bja10051. Text from the "
                       "Samaritanus project (Halle-Wittenberg, dir. Stefan Schorch): MS Dublin Chester Beatty 751 + "
                       "MS Garizim 1. Variants from M. Florentin & A. Tal, The Samaritan Pentateuch (Open Book "
                       "Publishers 2024, https://doi.org/10.11647/OBP.0415, CC BY-NC 4.0).",
        "notes": "Consonantal text in the dataset's own verse numbering (the Gen 30:36 additions are grouped under "
                 "30:36). `var` lists where the Tal & Florentin edition (MS Nablus 6) differs: "
                 "'our words ] T&F reading (T&F: type)'. "
                 f"{nvar} variant entries.",
    }, counts)
    return counts


# ---------------------------------------------------------------- DSS
def scroll_key(s):
    parts = re.findall(r"\d+|\D+", s)
    key = []
    for p in parts:
        key.append((0, int(p), "") if p.isdigit() else (1, 0, p.lower()))
    if not re.match(r"\d+Q", s):  # Mas…, Mur…, 5/6Hev… after the Qumran caves
        key.insert(0, (2, 0, ""))
    else:
        key.insert(0, (0, 0, ""))
    return key


def build_dss(path, out):
    from tf.fabric import Fabric

    TF = Fabric(locations=path, silent="deep")
    api = TF.load("glyph book chapter verse scroll rec type after", silent="deep")
    F, L = api.F, api.L

    # (book, ch, v) -> scroll -> list of (char, rec) with ' ' as word separators
    verses = defaultdict(lambda: defaultdict(list))
    first_seen = {}
    skipped_books = set()
    n = 0
    for w in F.otype.s("word"):
        bk = F.book.v(w)
        if not bk:
            continue
        mt = books.DSS.get(bk)
        if not mt:
            skipped_books.add(bk)
            continue
        if F.glyph.v(w) is None:  # punctuation only
            continue
        ch, vs = F.chapter.v(w), F.verse.v(w)
        if not ch or not vs:
            continue
        sc = F.scroll.v(L.u(w, "scroll")[0])
        key = (mt, ch, vs)
        if key not in first_seen:
            first_seen[key] = n
            n += 1
        seq = verses[key][sc]
        for s in L.d(w, "sign"):
            if F.type.v(s) == "cons":
                seq.append((F.glyph.v(s), bool(F.rec.v(s))))
        after = F.after.v(w)
        if after:
            seq.append((" ", None))

    def render(seq):
        outp, inrec = [], False
        for c, rec in seq:
            if rec is None:  # separator: close bracket only before the space if next isn't rec
                outp.append(" ")
                continue
            if rec and not inrec:
                outp.append("[")
                inrec = True
            elif not rec and inrec:
                outp.append("]")
                inrec = False
            outp.append(c)
        if inrec:
            outp.append("]")
        s = "".join(outp)
        s = re.sub(r"\] \[", " ", s)  # merge brackets across word gaps
        s = re.sub(r" +\]", "] ", s)
        s = re.sub(r"\[ +", " [", s)
        return clean(s).replace("[]", "")

    data = defaultdict(dict)
    nreadings = 0
    for key in sorted(verses, key=lambda k: (ORDER[k[0]], _num(k[1]), _num(k[2]), first_seen[k])):
        mt, ch, vs = key
        rows = []
        for sc in sorted(verses[key], key=scroll_key):
            seq = verses[key][sc]
            if not any(rec is False for _, rec in seq):  # entirely reconstructed
                continue
            rows.append([sc, render(seq)])
        if rows:
            data[mt][f"{ch}:{vs}"] = rows
            nreadings += len(rows)
    counts = {}
    os.makedirs(out, exist_ok=True)
    for b, v in data.items():
        dump(os.path.join(out, f"{b}.json"), {"b": b, "v": v})
        counts[b] = len(v)
    write_manifest(out, {
        "id": "dss", "name": "Biblical Dead Sea Scrolls (ETCBC/CACCHT)", "lang": "he", "dir": "rtl",
        "script": "hebrew", "kind": "apparatus", "license": "CC BY-NC 4.0", "source": "https://github.com/ETCBC/dss",
        "attribution": "ETCBC/CACCHT Dead Sea Scrolls dataset (Text-Fabric, data version 2.0.10) by Jarod Jacobs, "
                       "Martijn Naaijer and Dirk Roorda, based on the transcriptions of Martin Abegg. "
                       "Archived on Zenodo (https://zenodo.org/badge/latestdoi/168822533) and Software Heritage.",
        "notes": "One entry per scroll preserving any part of a verse, consonants only, words in scroll order. "
                 "Letters marked as reconstructed in the data are in [ ]; scrolls whose text for a verse is "
                 "entirely reconstructed are omitted. Chapter:verse as assigned in the data (MT numbering, also "
                 "for Psalms in 11Q5 etc.). Unidentified fragments (book given as a scroll/plate siglum) are "
                 f"skipped. {nreadings} scroll readings.",
    }, counts)
    return counts, sorted(skipped_books)


def _num(s):
    m = re.match(r"\d+", str(s))
    return (int(m.group()) if m else 0, str(s))


# ---------------------------------------------------------------- XREF
def load_versemap(path):
    from lxml import etree

    m = {}
    for el in etree.parse(path).getroot().iter("{*}verse"):
        kjv, wlc = el.get("kjv"), el.get("wlc")
        if "!" in kjv:  # KJV verse starts at the same number; only its second half moved
            continue
        m.setdefault(kjv, wlc.split("!")[0])
    return m


def build_xref(path, vmap_path, out):
    vmap = load_versemap(vmap_path)

    def conv(ref):
        b = ref.split(".")[0]
        if b in ORDER:
            return vmap.get(ref, ref)
        return ref

    def conv_target(t):
        return "-".join(conv(p) for p in t.split("-"))

    data = defaultdict(lambda: defaultdict(list))
    with open(path, encoding="utf-8") as f:
        next(f)
        for line in f:
            parts = line.rstrip("\n").split("\t")
            if len(parts) < 3:
                continue
            frm, to, votes = parts[0], parts[1], parts[2]
            try:
                votes = int(votes)
            except ValueError:
                continue
            if votes < 3:
                continue
            b = frm.split(".")[0]
            if b not in ORDER:
                continue
            frm = conv(frm)
            _, c, v = frm.split(".")
            data[b][f"{c}:{v}"].append([conv_target(to), votes])
    counts = {}
    total = 0
    os.makedirs(out, exist_ok=True)
    for b, vv in data.items():
        x = OrderedDict()
        for k in sorted(vv, key=vkey):
            lst = sorted(vv[k], key=lambda t: -t[1])
            seen, res = set(), []
            for t, n in lst:
                if t in seen:
                    continue
                seen.add(t)
                res.append([t, n])
                if len(res) == 25:
                    break
            x[k] = res
            total += len(res)
        dump(os.path.join(out, f"{b}.json"), {"b": b, "x": x})
        counts[b] = len(x)
    write_manifest(out, {
        "id": "xref", "name": "OpenBible.info Cross References", "lang": "en", "dir": "ltr", "script": "latin",
        "kind": "xref", "license": "CC BY 4.0", "source": "https://www.openbible.info/labs/cross-references/",
        "attribution": "Cross references from OpenBible.info (CC BY 4.0), derived in part from the Treasury of "
                       "Scripture Knowledge.",
        "notes": "Converted from KJV to MT (Hebrew) numbering for OT books, both source and target, using "
                 "morphhb wlc/VerseMap.xml (where the KJV verse only partly overlaps, the MT verse in which it "
                 "starts is used). NT targets unchanged. Only votes >= 3, at most 25 per verse, by votes desc. "
                 f"{total} links.",
    }, counts)
    return counts


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--mapm")
    ap.add_argument("--sp")
    ap.add_argument("--dss")
    ap.add_argument("--xref")
    ap.add_argument("--versemap")
    ap.add_argument("--out", default=DEFAULT_OUT)
    ap.add_argument("--only", default="mam,sp,dss,xref")
    a = ap.parse_args()
    only = set(a.only.split(","))
    if "mam" in only and a.mapm:
        c = build_mam(a.mapm, os.path.join(a.out, "mam"))
        print("mam", len(c), "books", sum(c.values()), "verses")
    if "sp" in only and a.sp:
        c = build_sp(a.sp, os.path.join(a.out, "sp"))
        print("sp", len(c), "books", sum(c.values()), "verses")
    if "dss" in only and a.dss:
        c, skipped = build_dss(a.dss, os.path.join(a.out, "dss"))
        print("dss", len(c), "books", sum(c.values()), "verses; skipped book values:", len(skipped))
    if "xref" in only and a.xref and a.versemap:
        c = build_xref(a.xref, a.versemap, os.path.join(a.out, "xref"))
        print("xref", len(c), "books", sum(c.values()), "verses")


if __name__ == "__main__":
    main()

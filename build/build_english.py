"""Build the additional English versions (public domain / CC0) into site/data/<id>/.

Sources
  * scrollmapper/bible_databases (MIT-licensed repository of public-domain texts), formats/csv/<NAME>.csv:
      KJV, ASV, YLT, Darby, BSB, Geneva1599, Webster, Rotherham, BBE, Wycliffe
  * Updated Brenton English Septuagint (Adam Boyd 2020, CC0) USFM, via
      curran-gehring/modern-brenton-septuagint data/source/usfm/*englxxup.usfm

All CSV texts use English (KJV) versification; they are converted to MT keys with the
morphhb VerseMap like the WEB. Brenton follows Rahlfs numbering and gets the same
mapping as the Greek LXX (Psalms, 2 Esdras, 3 Kingdoms 20/21, Daniel).

Usage: python build/build_english.py [--only kjv,asv,...] [--csv DIR] [--brenton DIR] [--out DIR]
"""
import argparse
import csv
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import books as B  # noqa: E402
import build_versions as V  # noqa: E402

REPO = os.path.dirname(HERE)
HOME = os.environ.get("CONCORDANCE_SRC_BASE", os.path.dirname(REPO))

SB = "https://github.com/scrollmapper/bible_databases"
VERSIFICATION = ("OT converted from English (KJV) versification to MT with the morphhb VerseMap "
                 "(orig = this version's own reference). Psalm titles are part of verse 1 in this "
                 "edition, so they appear with the first verse after the title.")

# id, csv name, display name, short, year, attribution
CSV_VERSIONS = [
    ("kjv", "KJV", "King James Version", "KJV", "1769",
     "King James Version (Authorized Version), 1769 Oxford edition. Public domain outside the UK."),
    ("asv", "ASV", "American Standard Version", "ASV", "1901",
     "American Standard Version (1901), public domain."),
    ("ylt", "YLT", "Young's Literal Translation", "YLT", "1898",
     "Robert Young, Young's Literal Translation (1862, rev. 1898), public domain."),
    ("darby", "Darby", "Darby Translation", "Darby", "1890",
     "John Nelson Darby, The Holy Scriptures: A New Translation (1890), public domain."),
    ("bsb", "BSB", "Berean Standard Bible", "BSB", "2023",
     "Berean Standard Bible, dedicated to the public domain by Bible Hub / Berean Bible (April 2023)."),
    ("rotherham", "Rotherham", "Rotherham's Emphasized Bible", "Rotherham", "1902",
     "Joseph Bryant Rotherham, The Emphasised Bible (1902), public domain."),
    ("geneva", "Geneva1599", "Geneva Bible", "Geneva", "1599",
     "Geneva Bible (1599 edition), public domain."),
    ("webster", "Webster", "Webster's Bible", "Webster", "1833",
     "Noah Webster's revision of the KJV (1833), public domain."),
    ("bbe", "BBE", "Bible in Basic English", "BBE", "1965",
     "S. H. Hooke, The Bible in Basic English (1949/1965); public domain in the United States."),
    ("wycliffe", "Wycliffe", "Wycliffe Bible (Middle English)", "Wycliffe", "c. 1395",
     "John Wycliffe and associates, Later Version (c. 1395), public domain."),
]
ALL = [v[0] for v in CSV_VERSIONS] + ["brenton"]


def name_to_id():
    m = {}
    for bid, nm in B.ENG.items():
        m[nm.lower()] = bid
    roman = {"i ": "1 ", "ii ": "2 ", "iii ": "3 "}
    m["song of solomon"] = "Song"
    return m, roman


def book_id(name, m, roman):
    n = name.strip().lower()
    for r, a in roman.items():
        if n.startswith(r):
            n = a + n[len(r):]
            break
    return m.get(n)


def build_csv(a, vm, vid, fname, name, short, year, attribution):
    m, roman = name_to_id()
    corp = V.Corpus(vid, name=f"{name} ({year})" if year else name, short=short, lang="en", dir="ltr",
                    script="latin", kind="text", license="Public Domain",
                    source=f"{SB} (formats/csv/{fname}.csv)", attribution=attribution, notes=VERSIFICATION)
    path = os.path.join(a.csv, fname + ".csv")
    n = 0
    with open(path, encoding="utf-8") as fh:
        for row in csv.DictReader(fh):
            bid = book_id(row["Book"], m, roman)
            if not bid:
                continue  # NT / Apocrypha: not needed here
            try:
                c, v = int(row["Chapter"]), int(row["Verse"])
            except ValueError:
                continue
            txt = V.ws(row["Text"] or "")
            if not txt:
                continue
            mc, mv = vm.map(bid, c, v)
            bk = corp.book(bid, B.ENG[bid], bid)
            bk.add(V.ckey(mc, mv), txt, V.ckey(c, v))
            n += 1
    corp.write(a.out)
    print(f"[{vid}] {n} verses")
    return corp


# ------------------------------------------------------------------ Brenton
USFM_EXTRA = {"TOB": ("Tob", "Tobit"), "JDT": ("Jdt", "Judith"), "ESG": ("Esth", None),
              "WIS": ("Wis", "Wisdom of Solomon"), "SIR": ("Sir", "Sirach"), "BAR": ("Bar", "Baruch"),
              "LJE": ("EpJer", "Epistle of Jeremiah"), "SUS": ("Sus", "Susanna"), "BEL": ("Bel", "Bel and the Dragon"),
              "1MA": ("1Macc", "1 Maccabees"), "2MA": ("2Macc", "2 Maccabees"), "3MA": ("3Macc", "3 Maccabees"),
              "4MA": ("4Macc", "4 Maccabees"), "1ES": ("1Esd", "1 Esdras"), "MAN": ("PrMan", "Prayer of Manasseh"),
              "DAG": ("Dan", None)}


def parse_usfm(path):
    """-> list of (chapter, verse-string, text)"""
    out, c, cur = [], 0, None
    with open(path, encoding="utf-8-sig") as fh:
        src = fh.read()
    for line in src.splitlines():
        line = line.strip()
        mc = re.match(r"\\c\s+(\d+)", line)
        if mc:
            c = int(mc.group(1))
            cur = None
            continue
        if re.match(r"\\(id|h|toc\d|mt\d?|ip|is\d?|im|ib|rem)\b", line):
            continue
        for part in re.split(r"(\\v\s+\S+\s?)", line):
            mv = re.match(r"\\v\s+(\S+)", part)
            if mv:
                cur = [c, mv.group(1), ""]
                out.append(cur)
                continue
            if cur is None:
                continue
            t = re.sub(r"\\f\s.*?\\f\*", "", part)
            t = re.sub(r"\\x\s.*?\\x\*", "", t)
            t = re.sub(r"\\\+?[a-z]+\d*\*?", "", t)
            cur[2] += " " + t
    return [(c, v, V.ws(t)) for c, v, t in out if V.ws(t)]


def build_brenton(a, vm):
    corp = V.Corpus(
        "brenton", name="Brenton Septuagint in English (updated)", short="Brenton", lang="en", dir="ltr",
        script="latin", kind="text", license="CC0 / Public Domain",
        source="https://github.com/curran-gehring/modern-brenton-septuagint (data/source/usfm, Updated Brenton)",
        attribution=("Sir Lancelot C. L. Brenton, The Septuagint Version of the Old Testament (1851), public "
                     "domain; updated spelling and accuracy by Adam Boyd (2020), released CC0 (eBible.org englxxup)."),
        notes=("English translation of the Septuagint (not of the Hebrew). Keys use MT versification where the "
               "Greek LXX column does: Psalms converted from LXX numbering, 2 Esdras 1–10 = Ezra and 11–23 = "
               "Nehemiah, 3 Kingdoms 20/21 swapped. Brenton's Jeremiah 25–51 (Greek chapter order), Exodus 35–40 "
               "and Proverbs 24–31 keep Greek numbering, as in the LXX column. Lettered verses are merged into "
               "their base verse; orig gives Brenton's own reference."))
    files = sorted(f for f in os.listdir(a.brenton) if f.endswith(".usfm"))
    n = 0
    for f in files:
        code = f.split("-")[1][:3]
        if code == "INT":
            continue
        bid = B.USFX.get(code)
        extra = USFM_EXTRA.get(code)
        for c, vs, txt in parse_usfm(os.path.join(a.brenton, f)):
            mv = re.match(r"(\d+)", vs)
            if not mv:
                continue
            v = int(mv.group(1))
            src = V.ckey(c, vs.split("-")[0])
            target = None  # (book, name, mt, key)
            if code == "PSA":
                r = V.lxx_ps_to_mt(c, v)
                target = ("Ps151", "Psalm 151", None, V.ckey(1, v)) if r is None else ("Ps", B.ENG["Ps"], "Ps", V.ckey(*r))
            elif code == "EZR":
                target = ("Ezra", B.ENG["Ezra"], "Ezra", V.ckey(c, v)) if c <= 10 else ("Neh", B.ENG["Neh"], "Neh", V.ckey(c - 10, v))
                src = "2Esdr " + src
            elif code == "1KI" and c in (20, 21):
                target = ("1Kgs", B.ENG["1Kgs"], "1Kgs", V.ckey(41 - c, v))
            elif code == "DAG":
                if c == 3 and 24 <= v <= 90:
                    target = ("PrAzar", "Prayer of Azariah and Song of the Three", None, V.ckey(1, v - 23))
                elif c == 3 and v > 90:
                    target = ("Dan", B.ENG["Dan"], "Dan", V.ckey(3, v - 67))
                elif c == 4 and v <= 3:
                    target = ("Dan", B.ENG["Dan"], "Dan", V.ckey(3, 30 + v))
                elif c == 4:
                    target = ("Dan", B.ENG["Dan"], "Dan", V.ckey(4, v - 3))
                else:
                    target = ("Dan", B.ENG["Dan"], "Dan", V.ckey(c, v))
            elif bid and bid in B.ENG:
                target = (bid, B.ENG[bid], bid, V.ckey(c, v))
            elif extra:
                eid, ename = extra
                target = (eid, ename or B.ENG.get(eid, eid), eid if eid in B.ENG else None, V.ckey(c, v))
            if not target:
                continue
            b2, nm, mt, key = target
            bk = corp.book(b2, nm, mt)
            bk.add(key, txt, src)
            n += 1
    corp.write(a.out)
    print(f"[brenton] {n} verses")
    return corp


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--only", default=",".join(ALL))
    ap.add_argument("--csv", default=os.path.join(HOME, "src/sbd/formats/csv"))
    ap.add_argument("--brenton", default=os.path.join(HOME, "src/mb/data/source/usfm"))
    ap.add_argument("--versemap", default=os.path.join(HOME, "src/morphhb/wlc/VerseMap.xml"))
    ap.add_argument("--out", default=os.path.join(REPO, "site/data"))
    a = ap.parse_args()
    vm = V.VerseMap(a.versemap)
    only = set(a.only.split(","))
    for vid, fname, name, short, year, attr in CSV_VERSIONS:
        if vid in only:
            build_csv(a, vm, vid, fname, name, short, year, attr)
    if "brenton" in only:
        build_brenton(a, vm)


if __name__ == "__main__":
    main()

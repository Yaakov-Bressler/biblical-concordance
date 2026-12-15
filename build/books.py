"""Canonical book table (Masoretic order) and source-specific book-code maps."""

# osis, english, hebrew, section
BOOKS = [
    ("Gen", "Genesis", "בראשית", "Torah"),
    ("Exod", "Exodus", "שמות", "Torah"),
    ("Lev", "Leviticus", "ויקרא", "Torah"),
    ("Num", "Numbers", "במדבר", "Torah"),
    ("Deut", "Deuteronomy", "דברים", "Torah"),
    ("Josh", "Joshua", "יהושע", "Former Prophets"),
    ("Judg", "Judges", "שופטים", "Former Prophets"),
    ("1Sam", "1 Samuel", "שמואל א", "Former Prophets"),
    ("2Sam", "2 Samuel", "שמואל ב", "Former Prophets"),
    ("1Kgs", "1 Kings", "מלכים א", "Former Prophets"),
    ("2Kgs", "2 Kings", "מלכים ב", "Former Prophets"),
    ("Isa", "Isaiah", "ישעיהו", "Latter Prophets"),
    ("Jer", "Jeremiah", "ירמיהו", "Latter Prophets"),
    ("Ezek", "Ezekiel", "יחזקאל", "Latter Prophets"),
    ("Hos", "Hosea", "הושע", "The Twelve"),
    ("Joel", "Joel", "יואל", "The Twelve"),
    ("Amos", "Amos", "עמוס", "The Twelve"),
    ("Obad", "Obadiah", "עובדיה", "The Twelve"),
    ("Jonah", "Jonah", "יונה", "The Twelve"),
    ("Mic", "Micah", "מיכה", "The Twelve"),
    ("Nah", "Nahum", "נחום", "The Twelve"),
    ("Hab", "Habakkuk", "חבקוק", "The Twelve"),
    ("Zeph", "Zephaniah", "צפניה", "The Twelve"),
    ("Hag", "Haggai", "חגי", "The Twelve"),
    ("Zech", "Zechariah", "זכריה", "The Twelve"),
    ("Mal", "Malachi", "מלאכי", "The Twelve"),
    ("Ps", "Psalms", "תהלים", "Writings"),
    ("Prov", "Proverbs", "משלי", "Writings"),
    ("Job", "Job", "איוב", "Writings"),
    ("Song", "Song of Songs", "שיר השירים", "Writings"),
    ("Ruth", "Ruth", "רות", "Writings"),
    ("Lam", "Lamentations", "איכה", "Writings"),
    ("Eccl", "Ecclesiastes", "קהלת", "Writings"),
    ("Esth", "Esther", "אסתר", "Writings"),
    ("Dan", "Daniel", "דניאל", "Writings"),
    ("Ezra", "Ezra", "עזרא", "Writings"),
    ("Neh", "Nehemiah", "נחמיה", "Writings"),
    ("1Chr", "1 Chronicles", "דברי הימים א", "Writings"),
    ("2Chr", "2 Chronicles", "דברי הימים ב", "Writings"),
]
OSIS = [b[0] for b in BOOKS]
ENG = {b[0]: b[1] for b in BOOKS}

# USFX ids (open-bibles) -> OSIS
USFX = {
    "GEN": "Gen", "EXO": "Exod", "LEV": "Lev", "NUM": "Num", "DEU": "Deut", "JOS": "Josh", "JDG": "Judg",
    "RUT": "Ruth", "1SA": "1Sam", "2SA": "2Sam", "1KI": "1Kgs", "2KI": "2Kgs", "1CH": "1Chr", "2CH": "2Chr",
    "EZR": "Ezra", "NEH": "Neh", "EST": "Esth", "JOB": "Job", "PSA": "Ps", "PRO": "Prov", "ECC": "Eccl",
    "SNG": "Song", "ISA": "Isa", "JER": "Jer", "LAM": "Lam", "EZK": "Ezek", "DAN": "Dan", "HOS": "Hos",
    "JOL": "Joel", "AMO": "Amos", "OBA": "Obad", "JON": "Jonah", "MIC": "Mic", "NAM": "Nah", "HAB": "Hab",
    "ZEP": "Zeph", "HAG": "Hag", "ZEC": "Zech", "MAL": "Mal",
    # deuterocanon / NT kept with their own ids
    "TOB": "Tob", "JDT": "Jdt", "ESG": "AddEsth", "WIS": "Wis", "SIR": "Sir", "BAR": "Bar", "LJE": "EpJer",
    "S3Y": "PrAzar", "SUS": "Sus", "BEL": "Bel", "1MA": "1Macc", "2MA": "2Macc", "1ES": "1Esd", "MAN": "PrMan",
    "PS2": "Ps151", "3MA": "3Macc", "2ES": "2Esd", "4MA": "4Macc",
    "MAT": "Matt", "MRK": "Mark", "LUK": "Luke", "JHN": "John", "ACT": "Acts", "ROM": "Rom", "1CO": "1Cor",
    "2CO": "2Cor", "GAL": "Gal", "EPH": "Eph", "PHP": "Phil", "COL": "Col", "1TH": "1Thess", "2TH": "2Thess",
    "1TI": "1Tim", "2TI": "2Tim", "TIT": "Titus", "PHM": "Phlm", "HEB": "Heb", "JAS": "Jas", "1PE": "1Pet",
    "2PE": "2Pet", "1JN": "1John", "2JN": "2John", "3JN": "3John", "JUD": "Jude", "REV": "Rev",
}

# CenterBLC LXX book codes -> (id, english name, MT parallel OSIS or None)
LXX = {
    "Gen": "Gen", "Exod": "Exod", "Lev": "Lev", "Num": "Num", "Deut": "Deut", "Josh": "Josh", "Judg": "Judg",
    "Ruth": "Ruth", "1Sam": "1Sam", "2Sam": "2Sam", "1Kgs": "1Kgs", "2Kgs": "2Kgs", "1Chr": "1Chr",
    "2Chr": "2Chr", "Esth": "Esth", "Ps": "Ps", "Prov": "Prov", "Qoh": "Eccl", "Cant": "Song", "Job": "Job",
    "Hos": "Hos", "Mic": "Mic", "Amos": "Amos", "Joel": "Joel", "Jonah": "Jonah", "Obad": "Obad", "Nah": "Nah",
    "Hab": "Hab", "Zeph": "Zeph", "Hag": "Hag", "Zech": "Zech", "Mal": "Mal", "Isa": "Isa", "Jer": "Jer",
    "Lam": "Lam", "Ezek": "Ezek", "Dan": "Dan", "2Esdr": "Ezra",  # 2 Esdras = Ezra-Nehemiah (Neh = ch. 11-23)
}
LXX_NAMES = {
    "1Esdr": "1 Esdras", "2Esdr": "2 Esdras (Ezra–Nehemiah)", "Jdt": "Judith", "TobBA": "Tobit (BA)",
    "TobS": "Tobit (S)", "1Mac": "1 Maccabees", "2Mac": "2 Maccabees", "3Mac": "3 Maccabees",
    "4Mac": "4 Maccabees", "Od": "Odes", "Wis": "Wisdom", "Sir": "Sirach", "PsSol": "Psalms of Solomon",
    "Bar": "Baruch", "EpJer": "Epistle of Jeremiah", "Bel": "Bel (OG)", "BelTh": "Bel (Theodotion)",
    "DanTh": "Daniel (Theodotion)", "Sus": "Susanna (OG)", "SusTh": "Susanna (Theodotion)", "Qoh": "Ecclesiastes",
    "Cant": "Song of Songs", "Dan": "Daniel (OG)",
}

# ETCBC Peshitta codes -> OSIS
SYR = {
    "Gn": "Gen", "Ex": "Exod", "Lv": "Lev", "Nm": "Num", "Dt": "Deut", "Jb": "Job", "Jos": "Josh", "Jd": "Judg",
    "Sm1": "1Sam", "Sm2": "2Sam", "Ps": "Ps", "Rg1": "1Kgs", "Rg2": "2Kgs", "Pr": "Prov", "Ec": "Eccl",
    "Ct": "Song", "Is": "Isa", "Jr": "Jer", "Thr": "Lam", "Ez": "Ezek", "Hs": "Hos", "Jl": "Joel", "Am": "Amos",
    "Ob": "Obad", "Jon": "Jonah", "Mi": "Mic", "Na": "Nah", "Hb": "Hab", "Zf": "Zeph", "Hg": "Hag", "Sa": "Zech",
    "Ml": "Mal", "Dn": "Dan", "Ru": "Ruth", "Est": "Esth", "Chr1": "1Chr", "Chr2": "2Chr", "Ezr": "Ezra",
    "Neh": "Neh",
}

# ETCBC DSS book names -> OSIS
DSS = {
    "Gen": "Gen", "Ex": "Exod", "Lev": "Lev", "Num": "Num", "Deut": "Deut", "Josh": "Josh", "Judg": "Judg",
    "1Sam": "1Sam", "2Sam": "2Sam", "1Kgs": "1Kgs", "2Kgs": "2Kgs", "Is": "Isa", "Jer": "Jer", "Ezek": "Ezek",
    "Hos": "Hos", "Joel": "Joel", "Amos": "Amos", "Obad": "Obad", "Jonah": "Jonah", "Mic": "Mic", "Nah": "Nah",
    "Hab": "Hab", "Zeph": "Zeph", "Hag": "Hag", "Zech": "Zech", "Mal": "Mal", "Ps": "Ps", "Job": "Job",
    "Prov": "Prov", "Ruth": "Ruth", "Song": "Song", "Eccl": "Eccl", "Lam": "Lam", "Esth": "Esth", "Dan": "Dan",
    "Ezra": "Ezra", "Neh": "Neh", "1Chr": "1Chr", "2Chr": "2Chr",
}

SP = {"Genesis": "Gen", "Exodus": "Exod", "Leviticus": "Lev", "Numbers": "Num", "Deuteronomy": "Deut"}

# Sefaria titles -> OSIS
SEFARIA = {
    "Genesis": "Gen", "Exodus": "Exod", "Leviticus": "Lev", "Numbers": "Num", "Deuteronomy": "Deut",
    "Joshua": "Josh", "Judges": "Judg", "I Samuel": "1Sam", "II Samuel": "2Sam", "I Kings": "1Kgs",
    "II Kings": "2Kgs", "Isaiah": "Isa", "Jeremiah": "Jer", "Ezekiel": "Ezek", "Hosea": "Hos", "Joel": "Joel",
    "Amos": "Amos", "Obadiah": "Obad", "Jonah": "Jonah", "Micah": "Mic", "Nahum": "Nah", "Habakkuk": "Hab",
    "Zephaniah": "Zeph", "Haggai": "Hag", "Zechariah": "Zech", "Malachi": "Mal", "Psalms": "Ps",
    "Proverbs": "Prov", "Job": "Job", "Song of Songs": "Song", "Ruth": "Ruth", "Lamentations": "Lam",
    "Ecclesiastes": "Eccl", "Esther": "Esth", "Daniel": "Dan", "Ezra": "Ezra", "Nehemiah": "Neh",
    "I Chronicles": "1Chr", "II Chronicles": "2Chr",
}

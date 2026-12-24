#!/usr/bin/env python3
"""Build assets/dict.db from open Wiktionary-derived data.

usage: build_db.py DATA_DIR OUT_DB      (see tools/fetch_data.sh for DATA_DIR)

Primary IPA : ipa-dict (French/German Wiktionary). Extra variants and gaps: WikiPron.
Where a word has several variants, the one closest to espeak-ng's reading is put first (espeak only ranks; its own output is never stored).
"""
import collections, difflib, html, json, os, re, sqlite3, subprocess, sys, unicodedata
from concurrent.futures import ThreadPoolExecutor

D, OUT = sys.argv[1], sys.argv[2]
LANGS = {
    'fr': dict(ipa='ipadict/fr_FR.txt', wp='wikipron/fra_latn_broad.tsv', gl='French', es='fr-fr',
               ok=set('abdefijklmnopstuvwyzøŋœɑɔəɛɡɥɲʁʃʒ') | {'\u0303', '‿', ' ', '.', '(', ')'},
               first={'est': ['ɛ', 'ɛst'], 'tous': ['tu', 'tus'], 'plus': ['ply', 'plys'], 'as': ['a', 'as'],
                      **{w + 'es': [w + 'e'] for w in 'lmtsd'}, 'ces': ['se']}),
    'de': dict(ipa='ipadict/de.txt', wp='wikipron/deu_latn_broad.tsv', gl='German', es='de',
               ok=None, first={'Orange': ['oˈʁɑ̃ːʒə', 'oˈʁaŋʒə']}),
}

def key(s):
    s = s.replace('’', "'").replace('œ', 'oe').replace('Œ', 'oe').replace('æ', 'ae').replace('ß', 'ss').lower()
    return ''.join(c for c in unicodedata.normalize('NFD', s) if not unicodedata.combining(c))

def short(w):
    """The word column is '' when it equals its key, which halves the file."""
    return '' if w == key(w) else w

def clean(p, lang):
    p = unicodedata.normalize('NFD', p.strip().strip('/[]').strip()).replace('g', 'ɡ')
    p = p.replace('c\u0327', '\u00e7')
    if lang == 'fr':
        p = p.replace("ˈ", "").replace("ˌ", "")
    return p

def bare(p):
    return re.sub(r'[ˈˌ.‿ ʼ\u0361\u032f\u0329()]', '', p)

def espeak(words, voice):
    """Reading of each word. Batches whose line count is off are split until they line up."""
    def run(ws):
        r = subprocess.run(['espeak-ng', '-q', '--ipa', '-v', voice], input='\n\n'.join(ws) + '\n', capture_output=True, text=True).stdout
        lines = [l.strip() for l in r.splitlines() if l.strip()]
        if len(lines) == len(ws): return dict(zip(ws, lines))
        if len(ws) == 1: return {ws[0]: ' '.join(lines)}
        h = len(ws) // 2
        return {**run(ws[:h]), **run(ws[h:])}
    out = {}
    with ThreadPoolExecutor(4) as ex:
        for d in ex.map(run, [words[i:i + 1000] for i in range(0, len(words), 1000)]): out.update(d)
    return out

def rank(ps, heard, lang):
    """Sources list variants alphabetically, so put the everyday standard one (closest to espeak) first."""
    t = bare(clean(heard, lang)).replace('ː', '')
    return sorted(ps, key=lambda x: -difflib.SequenceMatcher(None, bare(x).replace('ː', ''), t).ratio())

if os.path.exists(OUT): os.remove(OUT)
db = sqlite3.connect(OUT)
db.executescript('''
CREATE TABLE ipa(lang TEXT, key TEXT, word TEXT, main TEXT, other TEXT, src INT, PRIMARY KEY(lang,key,word)) WITHOUT ROWID;
CREATE TABLE gloss(id INTEGER PRIMARY KEY, lang TEXT, word TEXT, body TEXT);
CREATE TABLE form(lang TEXT, key TEXT, word TEXT, gid INT, head INT, PRIMARY KEY(lang,key,word,gid)) WITHOUT ROWID;
''')
gid = 0
for lang, c in LANGS.items():
    main = {}
    for l in open(f'{D}/{c["ipa"]}', encoding='utf8'):
        w, p = l.rstrip('\n').split('\t')
        ps = list(dict.fromkeys(clean(x, lang) for x in p.split(',')))
        ps = [x for x in ps if x and '…' not in x and '-' not in x]
        if ps: main[w.replace('’', "'")] = ps
    extra = collections.defaultdict(list)
    for l in open(f'{D}/{c["wp"]}', encoding='utf8'):
        w, p = l.rstrip('\n').split('\t')
        p = clean(p.replace(' ', ''), lang)
        if c['ok'] and not set(p) <= c['ok']: continue
        if p not in extra[w.replace('’', "'")]: extra[w.replace('’', "'")].append(p)
    only = [w for w in extra if w not in main]
    multi = [w for w in only if len(extra[w]) > 1] + [w for w in main if len(main[w]) > 1]
    es = espeak(multi, c['es'])
    rows = []
    for w in set(main) | set(extra):
        ex = extra.get(w, [])
        if w in main:
            m, src = rank(main[w], es[w], lang) if len(main[w]) > 1 else main[w], 1
        else:
            plain = [x for x in ex if not x.endswith('‿')] or ex
            if not plain: continue
            if len(plain) > 1: plain = rank(plain, es[w], lang)
            m, src = plain[:1], 2
        m = [clean(x, lang) for x in c['first'][w]] if w in c['first'] else m
        have = {bare(x) for x in m}
        o = []
        for x in ex:
            if bare(x) not in have or x.endswith('‿'):
                o.append(x); have.add(bare(x))
        rows.append((lang, key(w), short(w), '|'.join(m), '|'.join(o), src))
    db.executemany('INSERT INTO ipa VALUES(?,?,?,?,?,?)', rows)
    n = 0
    for l in open(f'{D}/vuizur/{c["gl"]}.tsv', encoding='utf8'):
        if '\t' not in l: continue
        ws, h = l.rstrip('\n').split('\t', 1)
        body = []
        for m in re.finditer(r'<i>(.*?)</i><br><ol>(.*?)</ol>', h):
            body.append([html.unescape(m[1]), [html.unescape(re.sub('<[^>]+>', '', d)).strip() for d in re.findall(r'<li>(.*?)</li>', m[2])]])
        if not body: continue
        ws = [w.replace('’', "'") for w in ws.split('|')]
        gid += 1; n += 1
        db.execute('INSERT INTO gloss VALUES(?,?,?,?)', (gid, lang, ws[0], json.dumps(body, ensure_ascii=False, separators=(',', ':'))))
        for i, w in enumerate(ws):
            if i and (' ' in w or '+' in w): continue     # conjugation boilerplate
            db.execute('INSERT OR IGNORE INTO form VALUES(?,?,?,?,?)', (lang, key(w), short(w), gid, int(i == 0)))
    print(lang, 'ipa', len(rows), 'only-wikipron', len(only), 'multi', len(multi), 'gloss', n)
db.commit(); db.execute('VACUUM'); db.close()

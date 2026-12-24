// Dictionary logic. Needs a global sql(query, args) -> rows (arrays).
const NAMES = {fr: 'French', de: 'German'};
// Words after which the liaison is obligatory, with the consonant that appears.
const LIAISON = {les:'z',des:'z',ces:'z',mes:'z',tes:'z',ses:'z',nos:'z',vos:'z',aux:'z',deux:'z',trois:'z',dans:'z',sans:'z',chez:'z',
  un:'n',mon:'n',ton:'n',son:'n',en:'n',on:'n','très':'z',nous:'z',vous:'z',ils:'z',elles:'z'};
const BEFORE_VERB = new Set(['on','nous','vous','ils','elles']);
const NO_LIAISON = /^(onz|huit|oui|ouistiti|yaourt|yacht|yoga|yen|yeti|week|un$|un-)/;
const ELISION = {l:'l',d:'d',j:'ʒ',m:'m',t:'t',s:'s',n:'n',c:'s',qu:'k',jusqu:'ʒysk',lorsqu:'lɔʁsk',puisqu:'pɥisk'};

const tidy = s => s.normalize('NFC').replace(/[’ʼ`´]/g, "'").replace(/\s+/g, ' ').trim();
const fold = s => tidy(s).replace(/œ/gi, 'oe').replace(/æ/gi, 'ae').replace(/ß/g, 'ss').toLowerCase()
  .normalize('NFD').replace(/\p{Mn}/gu, '');
const nfd = s => s.normalize('NFD').replace(/c\u0327/g, '\u00e7');   // tildes apart, but ç whole
const split = s => s ? s.split('|') : [];

function pick(rows, w, col) {               // exact spelling, then same letters in another case
  const name = r => r[col] || r.key;
  return rows.filter(r => name(r) === w).concat(
    rows.filter(r => name(r) !== w && name(r).toLowerCase() === w.toLowerCase()));
}

function ipaRows(lang, w) {
  return sql('SELECT key,word,main,other,src FROM ipa WHERE lang=? AND key=?', [lang, fold(w)])
    .map(([key, word, main, other, src]) => ({key, word, main: split(main), other: split(other), src}));
}

function lookup(lang, text) {
  let w = tidy(text), rows = ipaRows(lang, w), hits = pick(rows, w, 'word');
  let g = sql('SELECT f.key,f.word,f.head,g.word,g.body FROM form f JOIN gloss g ON g.id=f.gid WHERE f.lang=? AND f.key=?', [lang, fold(w)])
    .map(([key, word, head, lemma, body]) => ({key, word, head, lemma, body: JSON.parse(body)}));
  let gs = pick(g, w, 'word');
  if (!hits.length && !gs.length) {         // typed without accents: etudiant -> étudiant
    const names = [...new Set([...g.filter(x => x.head), ...rows, ...g].map(r => r.word || r.key))];
    if (!names.length) return null;
    const r = lookup(lang, names[0]);
    r.others = names.slice(1, 6);
    return r;
  }
  const exact = [...gs, ...hits].map(r => r.word || r.key);
  if (!exact.includes(w)) w = exact[0];
  const h = hits.find(r => (r.word || r.key) === w) || hits[0];
  gs = gs.filter(x => (x.word || x.key) === w).concat(gs.filter(x => (x.word || x.key) !== w));
  gs.sort((a, b) => b.head - a.head);
  const seen = new Set();
  gs = gs.filter(x => { const k = x.lemma + JSON.stringify(x.body); return !seen.has(k) && seen.add(k); });
  const others = [...new Set(rows.map(r => r.word || r.key))].filter(x => x.toLowerCase() !== w.toLowerCase());
  return {word: w, main: h ? h.main : [], other: h ? h.other.filter(x => !x.endsWith('‿')) : [],
    linked: h ? h.other.filter(x => x.endsWith('‿')) : [], src: h ? h.src : 0, gloss: gs, others: others.slice(0, 5)};
}

function suggest(lang, text) {
  const k = fold(text);
  if (!k) return [];
  const hi = k + '\uffff';
  const heads = sql('SELECT DISTINCT key,word FROM form WHERE lang=? AND key>=? AND key<? AND head=1 ORDER BY length(key),key LIMIT 12', [lang, k, hi]);
  return heads.map(([key, word]) => word || key);
}

const startsWithVowel = (w, ipa) => !!ipa && !ipa.startsWith('ʼ') && !NO_LIAISON.test(fold(w)) &&
  (/^[aeiouyøœɔəɛɑ]/.test(ipa) || (/^[wɥj]/.test(ipa) && /^(oi|oe|ou|hui|hie|hy|ye|io)/.test(fold(w))));

function tokens(text) {
  return tidy(text).split(/[\s,.;:!?…«»"“”()\/]+/).filter(t => /\p{L}/u.test(t));
}

// Transcribe a phrase word by word; French elision and obligatory liaison are applied.
function phrase(lang, text) {
  const out = [];
  for (let t of tokens(text)) {
    let pre = '', w = t, r = lookup(lang, t);
    if (!(r && r.main.length) && lang === 'fr') {
      const m = /^(jusqu|lorsqu|puisqu|qu|[ldjmtsnc])'(.+)$/i.exec(t);
      if (m) { pre = ELISION[m[1].toLowerCase()]; w = m[2]; r = lookup(lang, w); }
    }
    if (!(r && r.main.length) && w.includes('-')) {
      const ps = w.split('-').filter(Boolean).map(x => lookup(lang, x));
      if (ps.every(p => p && p.main.length)) r = {word: w, main: [ps.map(p => p.main[0].replace(/^ʼ/, '')).join('')], gloss: ps.flatMap(p => p.gloss.slice(0, 1))};
    }
    const ipa = r && r.main[0] && r.main[0].replace(/‿/g, '');
    out.push({text: t, word: r ? r.word : w, ipa: ipa ? pre + ipa.replace(/^ʼ/, '') : '', raw: pre + (ipa || ''), look: w, r, pre});
  }
  if (lang === 'fr') out.forEach((x, i) => {
    const n = out[i + 1], c = LIAISON[x.text.toLowerCase()];
    if (!c || !n || !x.ipa || n.pre || !startsWithVowel(n.look, n.raw)) return;
    if (BEFORE_VERB.has(x.text.toLowerCase()) && !(n.r.gloss.some(g => g.body.some(b => b[0] === 'verb')))
        && !/^(y|en)$/i.test(n.look)) return;
    x.link = c;
  });
  return out;
}
const joinPhrase = ws => ws.map((x, i) => (x.ipa || '…') + (i === ws.length - 1 ? '' : x.link ? '.' + x.link + '‿' : ' ')).join('').replace(/\.(.)‿/g, '$1‿');

// Split a transcription into guide symbols, longest first.
function phonemes(lang, ipa) {
  const syms = GUIDE[lang].flatMap(g => g[1].map(p => nfd(p.s))).sort((a, b) => b.length - a.length);
  const out = [];
  for (let i = 0; i < ipa.length;) {
    let s = syms.find(x => ipa.startsWith(x, i) && !/^[\u0300-\u036f]/.test(ipa.slice(i + x.length)));
    if (!s && lang === 'de' && ipa.startsWith('ts', i)) { out.push({t: 'ts', s: 't͡s'}); i += 2; continue; }
    if (s) { out.push({t: s, s}); i += s.length; continue; }
    let j = i + 1; while (j < ipa.length && /[\u0300-\u036fː]/.test(ipa[j])) j++;
    const t = ipa.slice(i, j), base = nfd(t).replace(/[\u0300-\u036fː]/g, '').replace(/^[rʀ]$/, 'ʁ');
    out.push({t, s: syms.find(x => x === t) || syms.find(x => x === base) || syms.find(x => x === base + 'ː') || null}); i = j;
  }
  return out;
}
const findSound = (lang, s) => GUIDE[lang].flatMap(g => g[1]).find(p => nfd(p.s) === nfd(s));
if (typeof module !== 'undefined') module.exports = {lookup, suggest, phrase, joinPhrase, phonemes, fold, findSound};

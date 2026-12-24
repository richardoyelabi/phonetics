const $ = s => document.querySelector(s);
const sql = (q, a) => { const r = JSON.parse(Android.query(q, JSON.stringify(a))); if (r.error) throw new Error(r.error); return r.rows; };
const store = (k, v) => v === undefined ? JSON.parse(localStorage.getItem(k) || 'null') : localStorage.setItem(k, JSON.stringify(v));
// Tiny DOM builder. Text is always set as text, never parsed as HTML.
function el(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) k === 'on' ? e.addEventListener('click', v) : k in e ? e[k] = v : e.setAttribute(k, v);
  e.append(...kids.filter(x => x !== null && x !== undefined));
  return e;
}
let lang = store('lang') || 'fr', tab = 'look', now = 0;
const player = new Audio();

function toast(t) { const e = $('#toast'); e.textContent = t; e.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => e.classList.remove('on'), 3500); }

function say(text, slow) {
  player.pause();
  const r = Android.speak(text, lang, slow ? 0.5 : 0.95);
  if (r === 'novoice') { toast(`Your phone has no ${NAMES[lang]} voice yet. Opening voice settings.`); Android.voiceSettings(); }
  else if (r !== 'ok') toast('The phone voice is still starting. Try again in a moment.');
}
async function play(rec, text, slow) {
  if (!rec) return say(text, slow);
  for (const u of new Set([rec.url, rec.raw])) {
    try {
      Android.hush(); player.src = u; player.preservesPitch = true; player.defaultPlaybackRate = player.playbackRate = slow ? 0.6 : 1;
      return await player.play();
    } catch (e) { if (e.name === 'AbortError') return; }
  }
  toast('The recording did not load. Using the phone voice.');
  say(text, slow);
}

const ipaEl = (ipa, note) => el('div', {className: 'ipa'}, note === 'or' ? el('small', {className: 'or'}, 'or ') : '', '/',
  ...phonemes(lang, ipa).map(p => p.s ? el('button', {on: () => sheet(p.s), 'aria-label': 'Sound ' + p.t}, p.t) : p.t), '/',
  note && note !== 'or' ? el('small', {}, note) : null);

function sheet(s) {
  const p = findSound(lang, s);
  $('.panel').replaceChildren(
    el('div', {className: 'big'}, `/${p.s}/`),
    el('p', {}, el('b', {}, 'Like: '), p.near), el('p', {}, p.how),
    el('p', {}, el('b', {}, 'Usual spellings: '), p.sp),
    el('div', {className: 'list'}, ...p.ex.map(w => {
      const r = lookup(lang, w);
      return el('button', {'aria-label': 'Play ' + w, on: async () => { let rs = []; try { rs = await recordings(lang, w); } catch (e) {} play(rs[0], w); }},
        '▶  ' + w, el('span', {}, `/${r.main.find(m => m.includes(nfd(p.s))) || r.main[0]}/`));
    })),
    el('div', {className: 'row'}, el('button', {className: 'b', on: closeSheet}, 'Close')));
  $('#sheet').hidden = false;
}
function closeSheet() { $('#sheet').hidden = true; }

function glossEl(r) {
  const c = el('div', {className: 'card'});
  if (!r.gloss.length) { c.append(el('p', {className: 'note'}, 'No English translation in the offline dictionary.')); return c; }
  r.gloss.slice(0, 6).forEach(g => {
    if (!g.head) c.append(el('p', {className: 'note'}, 'Form of ', el('button', {className: 'more', on: () => go(g.lemma)}, g.lemma)));
    g.body.forEach(([pos, defs]) => {
      const ol = el('ol', {}, ...defs.slice(0, 4).map(d => el('li', {}, d)));
      c.append(el('div', {className: 'pos'}, pos), ol);
      if (defs.length > 4) { const b = el('button', {className: 'more', on: () => { ol.append(...defs.slice(4).map(d => el('li', {}, d))); b.remove(); }}, `Show ${defs.length - 4} more`); c.append(b); }
    });
  });
  return c;
}
// Short meaning for a phrase row: skip rare senses, and answer little grammar words directly.
const SMALL = {fr: {le: 'the', la: 'the', les: 'the', un: 'a, one', une: 'a, one', des: 'some, of the', du: 'some, of the', de: 'of, from', à: 'to, at', au: 'to the', aux: 'to the', et: 'and', je: 'I', tu: 'you',
  il: 'he, it', elle: 'she, it', on: 'one, we', nous: 'we, us', vous: 'you', ils: 'they', elles: 'they', ne: 'not (with pas)', pas: 'not', que: 'that, what', qui: 'who, which', se: 'oneself', ce: 'this, it', est: 'is', a: 'has', en: 'in, of it'},
  de: {der: 'the', die: 'the', das: 'the', dem: 'the, that', den: 'the, that', ein: 'a, one', eine: 'a, one', und: 'and', ich: 'I', du: 'you', er: 'he, it', sie: 'she, they', es: 'it', wir: 'we', ihr: 'you, her', ist: 'is', nicht: 'not', zu: 'to, too', im: 'in the', am: 'at the', in: 'in'}};
function shortGloss(w) {
  const s = SMALL[lang][w.look.toLowerCase()]; if (s) return s;
  const all = (w.r ? w.r.gloss : []).flatMap(g => g.body.flatMap(b => b[1]));
  return (all.find(d => !/neologism|archaic|obsolete|dated|rare|slang|vulgar/i.test(d)) || all[0] || '').slice(0, 70);
}
const starEl = w => {
  const has = () => (store('saved') || []).some(x => x[0] === lang && x[1] === w);
  const b = el('button', {className: 'b', on: () => { const s = store('saved') || []; store('saved', has() ? s.filter(x => !(x[0] === lang && x[1] === w)) : [[lang, w], ...s]); draw(); }});
  const draw = () => b.textContent = has() ? '★ Saved' : '☆ Save'; draw(); return b;
};
const remember = w => store('recent', [[lang, w], ...(store('recent') || []).filter(x => x[0] !== lang || x[1] !== w)].slice(0, 30));

function showWord(r, id) {
  const ipa = el('div'), src = el('p', {className: 'note'}, 'Looking for a human recording…');
  let recs = [], i = 0;
  const found = recordings(lang, r.word);
  // A tap before the search ends waits a few seconds for the human recording.
  const listen = async slow => { await Promise.race([found.catch(() => 0), new Promise(f => setTimeout(f, 5000))]); if (id === now) play(recs[i], r.word, slow); };
  const other = el('button', {className: 'b', hidden: true, on: () => { i = (i + 1) % recs.length; credit(); play(recs[i], r.word); }}, 'Next speaker');
  const credit = () => {
    const x = recs[i];
    src.replaceChildren(x ? `Speaker: ${x.who}${x.lic ? ', ' + x.lic : ''} ` : 'No human recording found. Using your phone’s voice.',
      x && x.page ? el('button', {className: 'more', on: () => Android.open(x.page)}, 'Source') : '');
  };
  const heur = r.main[0] && r.main[0].startsWith('ʼ');
  const fill = (list, note) => ipa.replaceChildren(...list.map((m, n) => ipaEl(m.replace(/^ʼ/, ''), n ? 'or' : note)));
  if (r.main.length) fill(r.main);
  else {
    ipa.append(el('p', {className: 'note'}, 'Checking Wiktionary for a transcription…'));
    onlineIpa(lang, r.word).then(l => { if (id !== now) return;
      l.length ? fill(l, 'live from Wiktionary') : ipa.replaceChildren(el('p', {className: 'note warn'}, 'No reliable transcription found, so none is shown.')); });
  }
  $('#res').replaceChildren(
    el('div', {className: 'word'}, el('h1', {lang}, r.word)), ipa,
    heur ? el('p', {className: 'note'}, 'The h is aspirated: no liaison and no l’ before this word.') : '',
    r.main.length > 1 ? el('p', {className: 'note'}, 'This spelling has more than one standard pronunciation. It can depend on the meaning.') : '',
    r.linked.length && lang === 'fr' ? el('p', {className: 'note'}, 'Before a vowel: ' + r.linked.map(x => `/${x}/`).join(' ')) : '',
    r.other.length ? el('p', {className: 'note'}, 'Also recorded (regional, casual or another meaning): ' + r.other.slice(0, 5).map(x => `/${x}/`).join(' ')) : '',
    el('div', {className: 'row'},
      el('button', {className: 'b p', on: () => listen()}, '▶ Listen'),
      el('button', {className: 'b', on: () => listen(true)}, 'Slow'), other, starEl(r.word)),
    src, glossEl(r),
    r.others.length ? el('p', {className: 'note'}, 'Similar spellings: ', ...r.others.map(o => el('button', {className: 'more', on: () => go(o)}, o))) : '',
    el('button', {className: 'more', on: () => Android.open(`https://en.wiktionary.org/wiki/${encodeURIComponent(r.word)}#${NAMES[lang]}`)}, 'Open in Wiktionary'));
  found.then(x => { if (id !== now) return; recs = x; other.hidden = x.length < 2; credit(); })
    .catch(() => { if (id === now) src.textContent = 'You seem to be offline. Using your phone’s voice.'; });
}

function showPhrase(text) {
  const ws = phrase(lang, text), linked = ws.some(w => w.link), miss = ws.some(w => !w.ipa);
  $('#res').replaceChildren(
    el('div', {className: 'word'}, el('h1', {lang}, text)), ipaEl(joinPhrase(ws)),
    linked ? el('p', {className: 'note'}, '‿ marks a liaison: the consonant is said at the start of the next word.') : '',
    miss ? el('p', {className: 'note warn'}, '… marks a word with no reliable transcription.') : '',
    el('p', {className: 'note'}, 'Built word by word. Tap a word to check its other pronunciations.'),
    el('div', {className: 'row'}, el('button', {className: 'b p', on: () => say(text)}, '▶ Listen'), el('button', {className: 'b', on: () => say(text, true)}, 'Slow'), starEl(text)),
    el('p', {className: 'note'}, 'Phrases use your phone’s voice.'),
    el('div', {className: 'card list'}, ...ws.map(w => el('button', {on: () => go(w.look)}, el('div', {}, el('b', {}, w.text), w.ipa ? ` /${w.ipa}/` : ''), el('span', {}, shortGloss(w))))),
    el('button', {className: 'b', on: () => Android.open(`https://translate.google.com/?sl=${lang}&tl=en&op=translate&text=${encodeURIComponent(text)}`)}, 'Translate phrase in Google Translate'));
}

function go(text) {
  text = tidy(text); if (!text) return;
  setTab('look'); closeSheet(); $('#q').value = text; $('#q').blur(); $('#sug').replaceChildren(); $('main').scrollTop = 0;
  const id = ++now, r = lookup(lang, text);
  player.pause();
  if (r) { showWord(r, id); remember(r.word); }
  else if (tokens(text).length > 1 || /['-]/.test(text)) { showPhrase(text); remember(text); }
  else {
    showWord({word: text, main: [], other: [], linked: [], gloss: [], others: suggest(lang, text.slice(0, Math.max(3, text.length - 2))).slice(0, 5)}, id);
  }
}

function home() {
  now++; const rec = (store('recent') || []).filter(x => x[0] === lang).slice(0, 8);
  $('#res').replaceChildren(rec.length ? el('h2', {}, 'Recent') : el('p', {className: 'hint'}, `Type a ${NAMES[lang]} word or phrase to see its IPA, hear it and get the English meaning.`),
    el('div', {className: 'list'}, ...(rec.length ? rec.map(x => x[1]) : lang === 'fr' ? ['bonjour', 'écureuil', 'les amis'] : ['Eichhörnchen', 'schön', 'guten Morgen']).map(w => el('button', {on: () => go(w)}, w))));
}
function guide() {
  $('#guide').replaceChildren(el('p', {className: 'hint'}, `Tap a ${NAMES[lang]} sound to learn how to make it.`),
    ...GUIDE[lang].flatMap(([h, ps]) => [el('h2', {}, h), el('div', {className: 'grid'}, ...ps.map(p => el('button', {on: () => sheet(p.s), 'aria-label': `${p.s}, ${p.near}`}, p.s)))]));
}
function saved() {
  const s = (store('saved') || []).filter(x => x[0] === lang);
  $('#saved').replaceChildren(s.length ? el('div', {className: 'list'}, ...s.map(x => { const r = lookup(lang, x[1]); const ipa = r ? r.main[0] : joinPhrase(phrase(lang, x[1]));
    return el('button', {on: () => go(x[1])}, x[1], el('span', {}, ipa ? `/${ipa.replace(/^ʼ/, '')}/` : '')); }))
    : el('p', {className: 'hint'}, `Words you save in ${NAMES[lang]} appear here.`),
    el('h2', {}, 'About the data'), el('p', {className: 'note'}, 'Transcriptions: ipa-dict and WikiPron, both from Wiktionary. Translations: English Wiktionary. Recordings: Wikimedia Commons, mostly Lingua Libre. Text is CC BY-SA. Recordings and missing words need internet; the rest works offline.'));
}
function setTab(t) {
  tab = t; for (const s of ['look', 'guide', 'saved']) $('#' + s).hidden = s !== t;
  document.querySelectorAll('nav button').forEach(b => b.classList.toggle('on', b.dataset.t === t));
  if (t === 'guide') guide(); if (t === 'saved') saved();
}
function setLang(l) {
  lang = l; store('lang', l); $('#q').placeholder = `${NAMES[l]} word or phrase`; $('#q').value = '';
  document.querySelectorAll('#langs button').forEach(b => { b.classList.toggle('on', b.dataset.l === l); b.setAttribute('aria-pressed', b.dataset.l === l); });
  $('#sug').replaceChildren(); home(); setTab(tab);
}
// Called by the Android side.
window.openText = t => go(String(t).slice(0, 300));
window.goBack = () => {
  if (!$('#sheet').hidden) { closeSheet(); return true; }
  if (tab !== 'look') { setTab('look'); return true; }
  if ($('#q').value) { $('#q').value = ''; $('#sug').replaceChildren(); home(); return true; }
  return false;
};

$('#langs').onclick = e => e.target.dataset.l && setLang(e.target.dataset.l);
$('nav').onclick = e => e.target.dataset.t && setTab(e.target.dataset.t);
$('#sheet').onclick = e => e.target.id === 'sheet' && closeSheet();
$('#f').onsubmit = e => { e.preventDefault(); go($('#q').value); };
$('#q').oninput = () => {
  const t = $('#q').value;
  if (!t.trim()) { $('#sug').replaceChildren(); return home(); }
  now++; $('#res').replaceChildren();
  $('#sug').replaceChildren(el('div', {className: 'list'}, ...suggest(lang, t).map(w => el('button', {on: () => go(w)}, w))));
};
setLang(lang);

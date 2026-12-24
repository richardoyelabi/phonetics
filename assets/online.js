// Live Wiktionary / Wikimedia Commons: human recordings, plus transcriptions for words missing offline.
const LANG = {
  fr: {code: 'LL-Q150 (fra)-', old: /^Fr-(?:[\p{L}]+--)?(?:(?:une?|les?|la|des|du) |l')?(.+?)(?:-fr[^.]*)?$/u, wikis: ['fr', 'en']},
  de: {code: 'LL-Q188 (deu)-', old: /^De-(?:at-)?(?:(?:der|die|das) )?(.+?)\d?$/u, wikis: ['de', 'en']},
};
const cache = new Map();

async function getJson(host, params) {
  const c = new AbortController(), t = setTimeout(() => c.abort(), 12000);
  try {
    const u = `https://${host}/w/api.php?` + new URLSearchParams({format: 'json', formatversion: 2, origin: '*', ...params});
    let r = await fetch(u, {signal: c.signal}).catch(e => { if (c.signal.aborted) throw e; return null; });
    if (!r || r.status === 429 || r.status >= 500) {        // busy (Wikimedia's 429 page carries no CORS header, so it shows up as a failed fetch)
      await new Promise(f => setTimeout(f, 1500));
      r = await fetch(u, {signal: c.signal});
    }
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return await r.json();
  } finally { clearTimeout(t); }
}

// Is this Commons file a recording of exactly this word in this language? Returns the speaker or null.
function speaker(lang, title, word) {
  const name = title.replace(/^[^:]+:/, '').replace(/_/g, ' ').normalize('NFC');
  const m = /^(.*)\.(wav|ogg|oga|mp3|flac|opus)$/i.exec(name);
  if (!m) return null;
  const same = (a, b) => { a = a.replace(/[’]/g, "'"); return a === b || a[0].toLowerCase() + a.slice(1) === b[0].toLowerCase() + b.slice(1); };
  const L = LANG[lang], base = m[1];
  if (base.startsWith(L.code)) {
    const rest = base.slice(L.code.length), at = rest.length - word.length;
    if (at > 1 && rest[at - 1] === '-' && same(rest.slice(at), word)) return rest.slice(0, at - 1);
    return null;
  }
  const o = L.old.exec(base);
  return o && same(o[1], word) ? '' : null;
}

function toRecording(lang, page, word) {
  const who = speaker(lang, page.title, word), v = (page.videoinfo || page.imageinfo || [])[0];
  if (who === null || !v) return null;
  const mp3 = (v.derivatives || []).find(d => /mpeg|mp3/.test(d.type || '') || /\.mp3$/.test(d.src || ''));
  const em = v.extmetadata || {}, strip = h => new DOMParser().parseFromString(h || '', 'text/html').body.textContent.trim();
  return {url: (mp3 && mp3.src) || v.url, raw: v.url, who: who || strip((em.Artist || {}).value).slice(0, 60) || 'Unknown speaker',
    lic: strip((em.LicenseShortName || {}).value), page: v.descriptionurl, ll: !!who};
}

const INFO = {prop: 'videoinfo', viprop: 'url|derivatives|extmetadata', viextmetadatafilter: 'Artist|LicenseShortName'};

async function recordings(lang, word) {
  const k = lang + word;
  if (cache.has(k)) return cache.get(k);
  const esc = word.replace(/["\\]/g, ''), re = word.replace(/[^\p{L}\p{N} ]/gu, '.');
  // The word's own page first, then a Commons title search, which also covers inflected forms.
  const jobs = [
    () => getJson(LANG[lang].wikis[0] + '.wiktionary.org', {action: 'query', generator: 'images', titles: word, gimlimit: 'max', ...INFO}),
    () => getJson('commons.wikimedia.org', {action: 'query', generator: 'search', gsrnamespace: 6, gsrlimit: 20,
      gsrsearch: `intitle:"${LANG[lang].code.slice(0, -1)}" intitle:"${esc}" intitle:/-${re}\\.wav/`, ...INFO}),
  ];
  const seen = new Set(), out = [];
  let failed = 0;
  for (const job of jobs) {
    try {
      for (const p of ((await job()).query || {}).pages || []) {
        const r = toRecording(lang, p, word);
        if (r && !seen.has(r.raw)) { seen.add(r.raw); out.push(r); }
      }
    } catch (e) { failed++; }
    if (out.length) break;
  }
  if (failed === jobs.length) throw new Error('offline');
  out.sort((a, b) => b.ll - a.ll);
  if (!failed) cache.set(k, out);
  return out;
}

// Transcriptions listed in the right language section of a Wiktionary page.
function parseIpa(html, wiki, lang) {
  const H = {fr: {fr: /^Français/, de: /^Allemand/}, de: {de: /\(Deutsch\)/, fr: /\(Französisch\)/}, en: {fr: /^French/, de: /^German$/}}[wiki][lang];
  const doc = new DOMParser().parseFromString(html, 'text/html'), out = [];
  let on = false;
  for (const e of doc.querySelectorAll('h2, .API, .IPA, .ipa')) {
    if (e.tagName === 'H2') { on = H.test(e.textContent.trim()); continue; }
    if (!on) continue;
    const m = /^[\/\\\[]?([^\/\\\[\]]+)[\/\\\]]?$/.exec(e.textContent.trim());
    if (!m || /^[-…]|[-…]$|\s\s/.test(m[1]) || /^\[/.test(e.textContent.trim())) continue;
    const p = nfd(m[1]).replace(/g/g, 'ɡ').trim();
    if (p && !out.includes(p)) out.push(p);
  }
  return out.slice(0, 1);                    // later ones are often dialect forms
}
async function onlineIpa(lang, word) {
  for (const wiki of LANG[lang].wikis) {
    try {
      const j = await getJson(wiki + '.wiktionary.org', {action: 'parse', page: word, prop: 'text', redirects: 1});
      const r = j.parse ? parseIpa(j.parse.text, wiki, lang) : [];
      if (r.length) return r;
    } catch (e) { /* try the next wiki */ }
  }
  return [];
}

// Drive the real page in Chromium. usage: node test/ui.js SHOT_DIR   (server.py must be running)
const {chromium} = require(process.env.PW || 'playwright');
const out = process.argv[2];
(async () => {
  const b = await chromium.launch(), fails = [], ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails.push(m); };
  const ctx = await b.newContext({viewport: {width: 393, height: 800}, deviceScaleFactor: 2, colorScheme: process.env.DARK ? 'dark' : 'light'}), p = await ctx.newPage();
  p.on('pageerror', e => ok(false, 'page error ' + e));
  await p.addInitScript(() => { window.spoken = []; window.Android = {
    query(q, a) { const x = new XMLHttpRequest(); x.open('POST', '/q', false); x.send(JSON.stringify({q, a: JSON.parse(a)})); return x.responseText; },
    speak(t, l, r) { spoken.push([t, l, r]); return 'ok'; }, hush() {}, voiceSettings() {}, open(u) { window.opened = u; }}; });
  await p.goto('http://127.0.0.1:8123/index.html');
  await p.screenshot({path: out + '/home.png'});
  const ev = f => p.evaluate(f);
  // Reference readings, written by hand from standard dictionaries, not taken from the app's data.
  const ref = {fr: {chat:'ʃa',femme:'fam',est:'ɛ',monsieur:'məsjø',oignon:'ɔɲɔ̃',fils:'fis',ville:'vil',fille:'fij',tranquille:'tʁɑ̃kil',automne:'otɔn|ɔtɔn',
      parlent:'paʁl',mangeaient:'mɑ̃ʒɛ',écureuil:'ekyʁœj','aujourd’hui':'oʒuʁdɥi',eau:'o',yeux:'jø',pays:'pei|peji',examen:'ɛɡzamɛ̃',second:'səɡɔ̃',œufs:'ø',œuf:'œf',
      hier:'jɛʁ|ijɛʁ',huit:'ɥit',vingt:'vɛ̃',temps:'tɑ̃',grenouille:'ɡʁənuj',montagne:'mɔ̃taɲ',chaque:'ʃak',psychologie:'psikɔlɔʒi',orchestre:'ɔʁkɛstʁ',porc:'pɔʁ',tabac:'taba',
      sept:'sɛt',nation:'nasjɔ̃',bonjour:'bɔ̃ʒuʁ',beaucoup:'boku',quatre:'katʁ',Paris:'paʁi',gentil:'ʒɑ̃ti',sourcil:'suʁsi',etudiant:'etydjɑ̃'},
    de: {ich:'ɪç',Haus:'haʊ̯s',schön:'ʃøːn',Buch:'buːx',Straße:'ˈʃtʁaːsə',Chef:'ʃɛf',Orange:'oˈʁɑ̃ːʒə|oˈʁaŋʒə|oˈʁanʒə',Zeit:'t͡saɪ̯t',Hund:'hʊnt',sprechen:'ˈʃpʁɛçn̩|ˈʃpʁɛçən',
      Tür:'tyːɐ̯',Vater:'ˈfaːtɐ',Löffel:'ˈlœfl̩|ˈlœfəl',weg:'vɛk',Weg:'veːk',Fuchs:'fʊks',nicht:'nɪçt',deutsch:'dɔɪ̯t͡ʃ',zwölf:'t͡svœlf',Mutter:'ˈmʊtɐ'}};
  for (const l of ['fr', 'de']) {
    const bad = await p.evaluate(([l, r]) => Object.entries(r).map(([w, x]) => { const y = lookup(l, w); return [w, x, y ? y.main : null]; })
      .filter(([w, x, y]) => !y || !nfd(x).split('|').some(v => y[0].replace('ʼ', '') === v)), [l, ref[l]]);
    ok(!bad.length, `${l}: ${Object.keys(ref[l]).length} reference words, mismatches ${JSON.stringify(bad)}`);
  }
  const ph = {'les amis':'lez‿ami','les héros':'le eʁo','un ami':'œ̃n‿ami','ils ont mangé':'ilz‿ɔ̃ mɑ̃ʒe','nous avons':'nuz‿avɔ̃','chez nous aussi':'ʃe nu osi',"l'homme":'lɔm','les oiseaux':'lez‿wazo',
    'les onze':'le ɔ̃z','les yaourts':'le jauʁt',"je m'appelle Richard":'ʒə mapɛl ʁiʃaʁ',"qu'il est beau":'kil ɛ bo','les yeux':'lez‿jø','ces deux enfants':'se døz‿ɑ̃fɑ̃','en hiver':'ɑ̃n‿ivɛʁ'};
  for (const [t, x] of Object.entries(ph)) { const y = await p.evaluate(t => joinPhrase(phrase('fr', t)), t); ok(y === x.normalize('NFD'), `${t} -> ${y} (want ${x})`); }
  // Every guide example must contain its sound.
  const g = await ev(() => Object.keys(GUIDE).flatMap(l => GUIDE[l].flatMap(x => x[1]).flatMap(s => s.ex.map(w => { const r = lookup(l, w);
    return r && [...r.main, ...r.other].some(m => phonemes(l, m).some(q => q.s === nfd(s.s) || q.s === s.s)) ? null : [l, s.s, w, r && r.main]; })).filter(Boolean)));
  ok(!g.length, 'guide examples ' + JSON.stringify(g));
  const un = await ev(() => { const o = {}; for (const l of ['fr', 'de']) for (const [m] of sql("SELECT main FROM ipa WHERE lang=? AND key LIKE 'b%' LIMIT 9000", [l]))
    for (const x of phonemes(l, m.split('|')[0])) if (!x.s && !/[ˈˌʼʔ .‿]/.test(x.t)) o[l + x.t] = (o[l + x.t] || 0) + 1; return o; });
  console.log('symbols without guide entry', JSON.stringify(un));
  for (const [n, t] of [['word', 'écureuil'], ['est', 'est'], ['phrase', 'les amis sont ici'], ['none', 'xqzt']]) {
    await p.fill('#q', t); await p.press('#q', 'Enter'); await p.waitForTimeout(700); await p.screenshot({path: `${out}/${n}.png`});
  }
  await p.fill('#q', 'etudi'); ok((await p.textContent('#sug')).includes('étudiant'), 'suggest ignores accents');
  await p.fill('#q', 'chat'); await p.press('#q', 'Enter'); ok((await p.textContent('#res')).includes('cat (feline)'), 'chat -> cat'); 
  await p.waitForTimeout(500); await p.click('text=▶ Listen'); await p.waitForFunction(() => spoken.length, null, {timeout: 7000}); console.log('spoken', JSON.stringify(await ev(() => spoken)));
  await p.click('text=☆ Save'); await p.click('nav >> text=Saved'); await p.screenshot({path: out + '/saved.png'}); ok((await p.textContent('#saved')).includes('ʃa'), 'saved shows IPA');
  await p.click('nav >> text=Sounds'); await p.screenshot({path: out + '/guide.png'}); await p.click('.grid button >> text="y"'); await p.waitForTimeout(200); await p.screenshot({path: out + '/sheet.png'});
  ok(await ev(() => goBack()) && !(await p.isVisible('#sheet')), 'back closes sheet');
  await p.click('text=German'); await p.click('nav >> text=Look up'); await p.fill('#q', 'Eichhörnchen'); await p.press('#q', 'Enter'); await p.waitForTimeout(400); await p.screenshot({path: out + '/de.png'});
  ok((await p.textContent('#res')).includes('squirrel'), 'Eichhörnchen -> squirrel');
  ok(await ev(() => document.documentElement.scrollWidth <= innerWidth), 'no sideways scroll');
  await b.close(); console.log(fails.length ? fails.length + ' FAILED' : 'ALL PASSED'); process.exit(fails.length ? 1 : 0);
})();

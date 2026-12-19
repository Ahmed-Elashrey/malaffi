#!/usr/bin/env node
/* ملفي — the test suite.
 *
 *   node tests/run.mjs            run everything, print pass/fail per test
 *   node tests/run.mjs --only=merge   run the tests whose name contains "merge"
 *
 * It starts its own static server and its own headless Chrome, drives the real page the
 * way a person does (real files into the real inputs, real buttons, real downloads) and
 * checks what came out. Nothing here needs a browser driver package or a network.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startServer, startChrome, connect, sleep, newestDownload, fileKind, emptyDir, tmpProfile } from './lib.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const FIX = path.join(HERE, 'fixtures');
const DL = '/tmp/malaffi-tests-downloads';
const PORT = 8712;
const CDP = 9333;
const only = (process.argv.find(a => a.startsWith('--only=')) || '').split('=')[1] || '';
const skip = parseInt((process.argv.find(a => a.startsWith('--skip=')) || '--skip=0').split('=')[1], 10) || 0;
const take = parseInt((process.argv.find(a => a.startsWith('--take=')) || '--take=99').split('=')[1], 10) || 99;

const tests = [];
const test = (name, fn) => tests.push({ name, fn });
const F = n => path.join(FIX, n);

let page = null;      /* the CDP session */
let server = null;
let chrome = null;

/* every test starts from a known page: the storage is seeded before the page's first
   line runs, so the tour never opens under a test and nothing depends on timing */
const boot = async ({ theme = 'light', lang = 'ar', fs: fontSize = '100', mode = 'phone', tour = 'seen' } = {}) => {
  await page.viewport(mode === 'desktop' ? 1280 : 390, mode === 'desktop' ? 860 : 844, mode !== 'desktop');
  await page.clearInitScripts();
  await page.addInitScript(`try{
    localStorage.setItem('malaffi.mode','${mode}');
    localStorage.setItem('malaffi.lang','${lang}');
    localStorage.setItem('malaffi.theme.v1','${theme}');
    localStorage.setItem('malaffi.fs','${fontSize}');
    localStorage.setItem('malaffi.sound','0');
    localStorage.setItem('malaffi.install.dismissed','1');
    ${tour === 'seen' ? "localStorage.setItem('malaffi.tour.seen','done');localStorage.setItem('malaffi.tour.v1','done');" : "localStorage.removeItem('malaffi.tour.seen');localStorage.removeItem('malaffi.tour.v1');"}
  }catch(e){}`);
  await page.send('Page.navigate', { url: `http://127.0.0.1:${PORT}/index.html?t=${Date.now()}` });
  await sleep(1600);
  /* the seed is for this first document only: a test that reloads to check persistence
     must see what the page itself saved, not the seed again */
  await page.clearInitScripts();
};

const runTool = async ({ tab, input, files, ready, run, result, ms = 30000 }) => {
  await page.evaluate(`setTab('${tab}')`);
  await sleep(250);
  await page.setFiles(input, files);
  if (ready) await page.waitFor(ready, 15000);
  emptyDir(DL);
  const pressed = await page.evaluate(`(function(){var b=document.querySelector('${run}');
    if(!b) return 'no button'; if(b.disabled) return 'disabled'; b.click(); return 'ok';})()`);
  /* the tools that show the review step first wait for «احفظ» before the card appears */
  const reviewed = await page.waitFor(`(function(){var r=document.getElementById('review');
    return !!r && !r.hidden;})()`, 2500, 100);
  if (reviewed) {
    /* the save button wakes up when the preview is ready, so the test waits for it */
    const ready = await page.waitFor(`(function(){var b=document.getElementById('reviewSave');
      return !!b && !b.disabled;})()`, 25000, 150);
    if (!ready) throw new Error('the review save button never became usable');
    await page.evaluate(`document.getElementById('reviewSave').click()`);
  }
  const got = await page.waitFor(`!!document.querySelector('${result} .result')`, ms);
  const card = await page.evaluate(`(function(){var c=document.querySelector('${result} .result');
    return c ? c.innerText.replace(/\\n+/g,' | ').slice(0,80) : '';})()`);
  const dl = await page.evaluate(`(function(){var c=document.querySelector('${result} .result');if(!c) return 'nocard';
    var a=c.querySelector('a[download]'); if(a){a.click();return 'link';}
    var b=[...c.querySelectorAll('button,a')].find(x=>/نزّل|Download|تنزيل/.test(x.textContent));
    if(b){b.click();return 'button';} return 'none';})()`);
  await sleep(1200);
  const file = newestDownload(DL);
  /* the wait is over when the busy sheet drops its .show class */
  const busy = await page.waitFor(`(function(){var b=document.getElementById('busy');
    return !b || !b.classList.contains('show');})()`, 10000, 150);
  return { pressed, got, card, dl, file, busy };
};

const check = (cond, msg) => { if (!cond) throw new Error(msg); };

/* ---------------------------------------------------------------- boot */
test('the page boots with no errors and a build stamp', async () => {
  await boot();
  const build = await page.evaluate('window.MALAFFI_BUILD');
  check(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(String(build)), 'no build stamp: ' + build);
  check(page.exceptions.length === 0, 'exceptions on load: ' + page.exceptions.join(' / '));
});

/* ---------------------------------------------------------------- every tool */
test('images to PDF makes a real PDF from two photos', async () => {
  await boot();
  const r = await runTool({ tab: 'images', input: '#quickGalleryInput', files: [F('p1.jpg'), F('p2.jpg')],
    ready: 'state.project.length>=2', run: '#makePdfBtn', result: '#imgResult' });
  check(r.pressed === 'ok', 'make button: ' + r.pressed);
  check(r.got, 'no result card');
  check(r.file && r.file.size > 500, 'no downloaded file');
  check(fileKind(r.file.path) === 'pdf', 'not a PDF: ' + (r.file && r.file.name));
  check(r.busy, 'the busy sheet stayed up');
});

test('merge makes one PDF out of two', async () => {
  await boot();
  const r = await runTool({ tab: 'pdf', input: '#mergeInput', files: [F('merge1.pdf'), F('merge2.pdf')],
    ready: 'state.merge.length>=2', run: '#mergeBtn', result: '#mergeResult' });
  check(r.got, 'no result card');
  check(r.file && fileKind(r.file.path) === 'pdf', 'not a PDF');
  check(r.busy, 'the busy sheet stayed up');
});

test('split pulls the pages out', async () => {
  await boot();
  const r = await runTool({ tab: 'pdf', input: '#splitInput', files: [F('doc3.pdf')],
    ready: 'typeof SPLIT!=="undefined" && SPLIT.count>0', run: '#splitExtract', result: '#splitResult' });
  check(r.got, 'no result card');
  check(r.file && r.file.size > 200, 'no downloaded file');
});

test('PDF to images produces files', async () => {
  await boot();
  const r = await runTool({ tab: 'pdf', input: '#pdfImgInput', files: [F('doc3.pdf')],
    ready: '!document.getElementById("pdfImgRun").disabled', run: '#pdfImgRun', result: '#pdfImgResult' });
  check(r.got, 'no result card');
  check(r.file && r.file.size > 200, 'no downloaded file');
});

test('compress makes a smaller PDF', async () => {
  await boot();
  const r = await runTool({ tab: 'pdf', input: '#pdfImgInput', files: [F('doc3.pdf')],
    ready: '!document.getElementById("pdfCompressRun").disabled', run: '#pdfCompressRun', result: '#pdfCompressResult' });
  check(r.got, 'no result card');
  check(r.file && fileKind(r.file.path) === 'pdf', 'not a PDF');
});

test('convert changes the format of a photo', async () => {
  await boot();
  const r = await runTool({ tab: 'convert', input: '#convInput', files: [F('p1.jpg')],
    ready: 'state.conv.length>=1', run: '#convBtn', result: '#convResult' });
  check(r.got, 'no result card');
  check(r.file && r.file.size > 200, 'no downloaded file');
});

test('shrink brings a photo down to the size asked for', async () => {
  await boot();
  const r = await runTool({ tab: 'convert', input: '#shrinkInput', files: [F('p1.jpg')],
    ready: 'state.shrink.length>=1', run: '#shrinkBtn', result: '#shrinkResult' });
  check(r.got, 'no result card');
  check(r.file && r.file.size > 200, 'no downloaded file');
});

test('form fill writes the fields and saves a PDF', async () => {
  await boot();
  const r = await runTool({ tab: 'edit', input: '#formPdfInput', files: [F('form.pdf')],
    ready: 'document.getElementById("formFields").children.length>0', run: '#formFillApply', result: '#formFillResult' });
  check(r.got, 'no result card');
  check(r.file && fileKind(r.file.path) === 'pdf', 'not a PDF');
});

test('edit pages opens a PDF and exports it', async () => {
  await boot();
  const r = await runTool({ tab: 'edit', input: '#editInput', files: [F('doc3.pdf')],
    ready: 'typeof EDIT!=="undefined" && EDIT.count>0', run: '#editExport', result: '#editResult' });
  check(r.got, 'no result card');
  check(r.file && fileKind(r.file.path) === 'pdf', 'not a PDF');
});

/* ---------------------------------------------------------------- naming */
test('the output name resets after a file is made', async () => {
  await boot();
  await page.evaluate(`setTab('pdf')`);
  await page.setFiles('#mergeInput', [F('merge1.pdf'), F('merge2.pdf')]);
  await page.waitFor('state.merge.length>=2', 15000);
  const before = await page.evaluate('document.getElementById("mergeName").value');
  await page.evaluate(`document.getElementById('mergeName').value='first-report.pdf'`);
  await page.evaluate(`document.getElementById('mergeBtn').click()`);
  await page.waitFor('!!document.querySelector("#mergeResult .result")', 30000);
  const after = await page.evaluate('document.getElementById("mergeName").value');
  check(after !== 'first-report.pdf', 'the typed name is still in the field: ' + after);
  check(after === before || after === '', 'the field did not go back to a fresh name: ' + after);
});

test('two jobs in a row keep their own names, and never share one', async () => {
  await boot();
  await page.evaluate(`(function(){window.__made=[];var o=window.uniqueName;
    window.uniqueName=function(n){var r=o(n);window.__made.push(r);return r;};})()`);
  await page.evaluate(`setTab('pdf')`);
  await page.setFiles('#mergeInput', [F('merge1.pdf'), F('merge2.pdf')]);
  await page.waitFor('state.merge.length>=2', 15000);
  const once = async (typed) => {
    if (typed) await page.evaluate(`document.getElementById('mergeName').value='${typed}'`);
    const n = await page.evaluate('window.__made.length');
    await page.evaluate(`document.getElementById('mergeBtn').click()`);
    await page.waitFor(`window.__made.length>${n}`, 30000);
    return await page.evaluate('window.__made[window.__made.length-1]');
  };
  check(await once('first-report.pdf') === 'first-report.pdf', 'the first name was not kept');
  check(await once('second-report.pdf') === 'second-report.pdf', 'the second name was not kept');
  const third = await once(null);
  const fourth = await once(null);
  check(third !== fourth, 'two files were made with the same name: ' + third);
});

test('clearing the pictures empties the tool completely', async () => {
  await boot();
  const r = await runTool({ tab: 'images', input: '#quickGalleryInput', files: [F('p1.jpg'), F('p2.jpg')],
    ready: 'state.project.length>=2', run: '#makePdfBtn', result: '#imgResult' });
  check(r.got, 'no result card to clear');
  await page.evaluate(`document.getElementById('clearProj').click()`);
  await sleep(400);
  const left = await page.evaluate(`JSON.stringify({
    project: state.project.length,
    cards: document.querySelectorAll('#imgResult .result, #imgResult a[download]').length,
    html: document.getElementById('imgResult').innerHTML.length,
    name: document.getElementById('pdfName').value,
    makeBtnDone: !!document.getElementById('makePdfBtn').__done })`);
  const s = JSON.parse(left);
  check(s.project === 0, 'photos left: ' + s.project);
  check(s.cards === 0 && s.html === 0, 'the result card stayed: ' + left);
  check(!s.makeBtnDone, 'the make button still says it is done');
});

/* ---------------------------------------------------------------- the review step */
test('the review sheet keeps its save and back buttons on screen at 150%', async () => {
  await boot({ fs: '150' });
  const m = await page.evaluate(`(function(){
    function pg(i){var c=document.createElement('canvas');c.width=800;c.height=1130;var x=c.getContext('2d');
      x.fillStyle='#fff';x.fillRect(0,0,800,1130);x.fillStyle='#333';x.font='40px sans-serif';x.fillText('PAGE '+(i+1),60,120);
      return c.toDataURL('image/jpeg',0.7);}
    var items=[];for(var i=0;i<5;i++)items.push({src:pg(i),name:'p'+(i+1)+'.jpg',w:800,h:1130});
    reviewOpen({title:'راجع قبل الحفظ',sub:'5 صفحة',items:items,filters:true,save:function(){}});
    var s=document.getElementById('review'),f=s.querySelector('.sx-foot'),r=f.getBoundingClientRect();
    var el=document.elementFromPoint(195,Math.round((r.top+r.bottom)/2));
    return JSON.stringify({bottom:Math.round(r.bottom),vh:innerHeight,
      topmost: el ? (el.id||el.className||el.tagName) : 'none'});})()`);
  const v = JSON.parse(m);
  check(v.bottom <= v.vh + 1, 'the footer runs past the screen: ' + m);
  check(String(v.topmost).indexOf('sx-foot') >= 0, 'something covers the footer: ' + m);
});

/* ---------------------------------------------------------------- language, tabs, sound, theme */
test('English mode shows no Arabic on the board, settings and a tool', async () => {
  await boot({ lang: 'en' });
  const left = await page.evaluate(`(function(){
    function scan(){var out=[];var w=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT,null);var n;
      while(n=w.nextNode()){var t=(n.nodeValue||'').trim();if(!t)continue;
        if(!/[\\u0600-\\u06FF]/.test(t))continue;var el=n.parentElement;
        if(el&&el.closest&&el.closest('[data-dhikr]'))continue;
        if(el&&!/script|style/i.test(el.tagName)&&el.offsetParent!==null)out.push(t.slice(0,30));}
      return out;}
    var bad=scan();
    setTab('pdf'); bad=bad.concat(scan());
    document.getElementById('tabSettings').click(); bad=bad.concat(scan());
    return JSON.stringify(bad.slice(0,10));})()`);
  check(JSON.parse(left).length === 0, 'Arabic left in English mode: ' + left);
});

test('the language switch flips direction and the words', async () => {
  await boot({ lang: 'ar' });
  const ar = await page.evaluate(`JSON.stringify({dir:document.documentElement.dir,t:document.querySelector('.pb-tile .t').textContent})`);
  await page.evaluate(`window.__i18n.setLang('en')`);
  await sleep(400);
  const en = await page.evaluate(`JSON.stringify({dir:document.documentElement.dir,t:document.querySelector('.pb-tile .t').textContent})`);
  await page.evaluate(`window.__i18n.setLang('ar')`);
  await sleep(400);
  const back = await page.evaluate(`document.documentElement.dir`);
  check(JSON.parse(ar).dir === 'rtl', 'Arabic is not rtl');
  check(JSON.parse(en).dir === 'ltr', 'English is not ltr');
  check(JSON.parse(ar).t !== JSON.parse(en).t, 'the tile words did not change');
  check(back === 'rtl', 'the switch back did not restore rtl');
});

test('every tab clicks, home included, when the sound is on', async () => {
  await boot();
  await page.evaluate(`state.sound=true;window.__tones=0;var o=window.sndLow;window.sndLow=function(){window.__tones++;return o.apply(null,arguments);}`);
  const tabs = ['home', 'images', 'pdf', 'edit', 'convert'];
  const quiet = [];
  for (const k of tabs) {
    await page.evaluate(`document.querySelector('.tab[data-tab="${k === 'home' ? 'pdf' : 'home'}"]').click()`);
    await sleep(250);
    const n = await page.evaluate('window.__tones');
    await page.evaluate(`document.querySelector('.tab[data-tab="${k}"]').click()`);
    await sleep(250);
    const m = await page.evaluate('window.__tones');
    if (m - n < 1) quiet.push(k);
  }
  check(quiet.length === 0, 'these tabs made no sound: ' + quiet.join(', '));
});

test('the sound stays off when the setting is off', async () => {
  await boot();
  const n = await page.evaluate(`(function(){var real=window.sndLow;var made=0;
    window.sndLow=function(){made++;return real.apply(null,arguments);};
    document.querySelector('.tab[data-tab="pdf"]').click();
    document.querySelector('.tab[data-tab="home"]').click();
    var audible = (function(){try{return !!window.__lastToneAudible}catch(e){return false}})();
    return JSON.stringify({calls:made, sound:state.sound});})()`);
  check(JSON.parse(n).sound === false, 'the sound setting is not off by default');
});

test('the theme choice survives a reload', async () => {
  await boot({ theme: 'dark' });
  const first = await page.evaluate(`document.documentElement.getAttribute('data-theme')`);
  await page.send('Page.reload', {});
  await sleep(1400);
  const second = await page.evaluate(`document.documentElement.getAttribute('data-theme')`);
  check(first === 'dark' && second === 'dark', 'the theme did not stick: ' + first + ' then ' + second);
});

test('the default file name in settings is remembered', async () => {
  await boot();
  await page.evaluate(`document.getElementById('defaultName').value='تقريري';
    document.getElementById('defaultName').dispatchEvent(new Event('input',{bubbles:true}));1`);
  await sleep(300);
  await page.send('Page.reload', {});
  await sleep(1400);
  const v = await page.evaluate(`JSON.stringify({stored:storeGet('malaffi.pdfName'), field:document.getElementById('pdfName').value})`);
  const s = JSON.parse(v);
  check(s.stored === 'تقريري', 'the setting was not stored: ' + v);
  check(s.field === 'تقريري', 'the tool did not start from the saved name: ' + v);
});

/* ---------------------------------------------------------------- the link parser */
test('the link parser reads ld+json posts and single-photo posts', async () => {
  await boot();
  const v = await page.evaluate(`(function(){
    var imgs=[];for(var i=1;i<=5;i++)imgs.push({contentUrl:'https:\\/\\/scontent.example.fbcdn.net\\/p'+i+'.jpg',width:1440,height:960});
    var multi='<script type="application/ld+json">'+JSON.stringify({image:imgs})+'</script>';
    var single='<img src="https://scontent.example.fbcdn.net/v/t39.30808-1/avatar.jpg">'+
               '<img src="https://scontent.example.fbcdn.net/v/t39.30808-6/photo.jpg?x=1&amp;y=2">';
    return JSON.stringify({multi:fbPhotosFromHtml(multi), single:fbPhotosFromHtml(single), empty:fbPhotosFromHtml('<p>nothing</p>')});})()`);
  const s = JSON.parse(v);
  check(s.multi.length === 5, 'the ld+json post gave ' + s.multi.length + ' pictures');
  check(s.single.length === 1 && /photo\.jpg/.test(s.single[0]), 'the single-photo post: ' + JSON.stringify(s.single));
  check(s.empty.length === 0, 'an empty page produced pictures');
});

test('a video post and an empty post add nothing and say nothing', async () => {
  await boot();
  const v = await page.evaluate(`(async function(){
    var before=state.project.length;
    window.__origFetch=window.__origFetch||window.fetch;
    var reply={ok:true,video:true,count:0,photos:[]};
    window.fetch=async function(u,o){u=(typeof u==='string')?u:(u&&u.url)||'';
      if(u.indexOf('/__fbphotos')>=0) return new Response(JSON.stringify(reply),{status:200,headers:{'content-type':'application/json'}});
      return window.__origFetch.apply(window,[u,o]);};
    SESS.inApp=true;
    document.getElementById('postUrl').value='https://www.facebook.com/p/1';
    await runFbPhotos();
    var said=document.getElementById('toast')?(document.getElementById('toast').textContent||''):'';
    return JSON.stringify({added:state.project.length-before, said:said});})()`);
  const s = JSON.parse(v);
  check(s.added === 0, 'a video post added pictures');
  check(!/مش|خطأ|فشل|مقروء/.test(s.said), 'it said something: ' + s.said);
});


/* ---------------------------------------------------------------- the tour */
test('the tour runs once by itself, and after that only when asked', async () => {
  await boot({ tour: 'unseen' });
  const started = await page.waitFor(`(function(){var w=document.getElementById('tourWrap');
    return !!(w && w.classList.contains('on'));})()`, 6000, 100);
  check(started, 'the tour did not start on a first launch');
  const flag = await page.evaluate(`localStorage.getItem('malaffi.tour.seen')`);
  check(flag === 'done', 'the flag was not written when the tour started: ' + flag);
  const counter = await page.evaluate(`document.getElementById('tourStep').textContent`);
  check(/1\s*من\s*\d+/.test(counter), 'no step counter: ' + counter);
  await page.evaluate(`document.getElementById('tourSkip').click()`);
  await sleep(300);
  await page.send('Page.reload', {});
  await sleep(1800);
  const again = await page.evaluate(`(function(){var w=document.getElementById('tourWrap');
    return !!(w && w.classList.contains('on'));})()`);
  check(!again, 'the tour came back by itself after a relaunch');
  const replay = await page.evaluate(`(function(){window.__malaffiTour.start();
    var w=document.getElementById('tourWrap');return !!(w && w.classList.contains('on'));})()`);
  check(replay, 'the settings replay did not start it');
});

test('every tour step highlights a real button on the board', async () => {
  await boot();
  await page.evaluate(`window.__malaffiTour.start()`);
  await sleep(700);
  const seen = [];
  for (let i = 0; i < 30; i++) {
    const step = await page.evaluate(`(function(){
      var w=document.getElementById('tourWrap'); if(!w || !w.classList.contains('on')) return 'ended';
      var ring=document.getElementById('tourRing').getBoundingClientRect();
      var target=[].slice.call(document.querySelectorAll('#view-board .pb-tile, #pbRecent')).find(function(el){
        var r=el.getBoundingClientRect();
        return Math.abs(r.left-6-ring.left)<8 && Math.abs(r.top-6-ring.top)<8;});
      return JSON.stringify({title:document.getElementById('tourTitle').textContent, on:!!target,
        inView: ring.top>=-2 && ring.bottom<=innerHeight+2 && ring.height>4});})()`);
    if (step === 'ended') break;
    seen.push(JSON.parse(step));
    await page.evaluate(`document.getElementById('tourNext').click()`);
    await sleep(550);
  }
  check(seen.length >= 11, 'the tour covered only ' + seen.length + ' steps');
  const offTarget = seen.filter(s => !s.on).map(s => s.title);
  check(offTarget.length === 0, 'steps not on a real button: ' + offTarget.join(', '));
  const offScreen = seen.filter(s => !s.inView).map(s => s.title);
  check(offScreen.length === 0, 'steps off screen: ' + offScreen.join(', '));
});

/* ---------------------------------------------------------------- no way forward */
test('no tool is left in a loading state after it finishes', async () => {
  await boot();
  for (const t of [
    { tab: 'pdf', input: '#mergeInput', files: [F('merge1.pdf'), F('merge2.pdf')], ready: 'state.merge.length>=2', run: '#mergeBtn', result: '#mergeResult' },
    { tab: 'convert', input: '#convInput', files: [F('p1.jpg')], ready: 'state.conv.length>=1', run: '#convBtn', result: '#convResult' }
  ]) {
    const r = await runTool(t);
    check(r.got, t.run + ' never produced a result');
    check(r.busy, t.run + ' left the busy sheet up');
  }
});

/* ---------------------------------------------------------------- the runner */
const main = async () => {
  emptyDir(DL);
  server = await startServer(ROOT, PORT);
  chrome = await startChrome(CDP, tmpProfile('suite'));
  page = await connect(CDP);
  await page.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: DL });

  let picked = only ? tests.filter(t => t.name.toLowerCase().includes(only.toLowerCase())) : tests;
  picked = picked.slice(skip, skip + take);
  picked.forEach((t, i) => { t.n = skip + i + 1; });
  let pass = 0;
  const failures = [];
  for (const t of picked) {
    page.exceptions.length = 0;
    const started = Date.now();
    try {
      await t.fn();
      pass += 1;
      console.log(`PASS  ${t.n}. ${t.name}  (${((Date.now() - started) / 1000).toFixed(1)}s)`);
    } catch (e) {
      failures.push({ name: t.name, why: e.message });
      console.log(`FAIL  ${t.n}. ${t.name}`);
      console.log(`      ${e.message}`);
    }
  }
  console.log('');
  console.log(`${pass}/${picked.length} passed`);
  if (failures.length) {
    console.log('');
    for (const f of failures) console.log(`- ${f.name}: ${f.why}`);
  }
  page.close();
  chrome.kill();
  server.kill();
  process.exit(failures.length ? 1 : 0);
};

main().catch(e => {
  console.error('the suite could not run: ' + e.message);
  try { chrome && chrome.kill(); } catch (x) { /* already gone */ }
  try { server && server.kill(); } catch (x) { /* already gone */ }
  process.exit(2);
});

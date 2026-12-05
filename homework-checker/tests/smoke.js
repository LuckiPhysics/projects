// Smoke test with FAKE data: node tests/smoke.js   (run make_fake_zips.py and npm run build first)
const { chromium } = require('playwright'); const path = require('path');
const page = 'file://' + path.resolve(__dirname, '..', 'index.html').replace(/\\/g, '/');
const zip = n => path.join(__dirname, 'out', n);
(async () => {
  const b = await chromium.launch(); let fail = 0;
  const check = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fail++; };
  for (const z of ['normal.zip', 'backslash.zip', 'flat.zip']) {
    const p = await (await b.newContext()).newPage(); p.on('pageerror', e => { console.log('JS ERROR', e.message); fail++; });
    await p.goto(page); await p.waitForSelector('#rosterDlg[open]');
    await p.setInputFiles('#rZip', zip(z)); await p.waitForTimeout(500);
    const names = (await p.inputValue('#rText')).split('\n');
    check(names.length === 5 && !names.some(n => /^IMG/i.test(n)), `${z}: roster built from zip (${names.length} names)`);
    await p.fill('#rName', 'Test'); await p.click('#rSave'); await p.click('#rClose');
    await p.setInputFiles('#zipInput', zip(z)); await p.waitForTimeout(4000);
    const sum = (await p.textContent('.summary')).replace(/\s+/g, ' ');
    check(/5 turned in/.test(sum) && /0 missing/.test(sum), `${z}: all matched -> ${sum.trim()}`);
    await p.close();
  }
  // "Check Homework" bookmark: a FAKE OnCampus page (no real network: every request is answered locally or blocked)
  const fs = require('fs');
  const bmHref = (await (async () => { const p = await b.newPage(); await p.goto(page);
    const h = await p.getAttribute('#bmLink', 'href'); await p.close(); return h; })());
  check(/^javascript:/.test(bmHref), 'bookmark link is built into the page');
  const bm = decodeURIComponent(bmHref.slice('javascript:'.length));
  for (const how of ['location', 'iframe', 'manual']) {
    const ctx = await b.newContext();
    await ctx.route('**', r => r.abort());
    await ctx.route('https://luckiphysics.github.io/projects/homework-checker/**', r =>
      r.fulfill({ body: fs.readFileSync(path.resolve(__dirname, '..', 'index.html')), contentType: 'text/html' }));
    await ctx.route('https://test.myschoolapp.com/podium/DropBox/DBDownload.aspx**', r =>
      r.fulfill({ body: fs.readFileSync(zip('backslash.zip')), contentType: 'application/octet-stream',
        headers: { 'Content-Disposition': 'attachment; filename=Assignment_1.zip' } }));
    const go = how === 'iframe'
      ? "var f=document.createElement('iframe');f.style.display='none';f.src='/podium/DropBox/DBDownload.aspx?aid=1&s=2&sid=3';document.body.appendChild(f)"
      : "location.href='/podium/DropBox/DBDownload.aspx?aid=1&s=2&sid=3'";
    await ctx.route('https://test.myschoolapp.com/grading', r => r.fulfill({ contentType: 'text/html', body:
      `<h1>Assignments &gt; Fake Lab</h1><button id="more">••• More</button>
       <ul id="menu" style="display:none"><li><a href="#">See key</a></li><li><a href="#" id="dl">Download all files</a></li></ul>
       <script>more.onclick=()=>menu.style.display='block';dl.onclick=e=>{e.preventDefault();${go}};</script>` }));
    await ctx.addInitScript(() => {
      if (location.hostname !== 'luckiphysics.github.io') return;
      localStorage.setItem('hc.rosters', JSON.stringify({ Test: ['Doe, Jane', 'Smith, Bobby', 'De La Cruz, Maria', 'Garcia, Luis', 'Zzz, Unknown'] }));
      localStorage.setItem('hc.settings', JSON.stringify({ period: 'Test', max: 10, miss: '0', size: 300 }));
    });
    const p = await ctx.newPage(); p.on('pageerror', e => { console.log('JS ERROR (OnCampus page)', e.message); fail++; });
    await p.goto('https://test.myschoolapp.com/grading');
    if (how === 'manual') await p.evaluate(() => { document.getElementById('dl').textContent = 'Get files'; }); // bookmark can't find it -> asks you
    const popup = ctx.waitForEvent('page');
    await p.evaluate(bm);
    const c = await popup; c.on('pageerror', e => { console.log('JS ERROR (checker)', e.message); fail++; });
    if (how === 'manual') { await p.waitForTimeout(4500); check(/Now click More/.test(await p.textContent('body')), 'manual: bookmark asks you to click it');
      await p.click('#more'); await p.click('#dl'); }
    try { await c.waitForSelector('#work:not(.hidden)', { timeout: 15000 }); await c.waitForTimeout(3000); } catch (e) {}
    const sum = ((await c.textContent('.summary')) || '').replace(/\s+/g, ' ');
    check(/5 turned in/.test(sum) && /0 missing/.test(sum) && /Fake Lab/.test(sum), `bookmark (${how}): ${sum.trim()}`);
    check(/Sent to Homework Checker/.test(await p.textContent('body')), `bookmark (${how}): OnCampus page says sent`);
    await ctx.close();
  }
  await b.close(); process.exit(fail ? 1 : 0);
})();

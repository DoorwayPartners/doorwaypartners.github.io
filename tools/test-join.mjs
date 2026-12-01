// Headless check of /join/ dual-post + SMS consent. All network to FormSubmit and the Ops API is INTERCEPTED
// (nothing is sent). Usage: node tools/test-join.mjs  (PUPPETEER_DIR=/workspace/phase4/tools by default)
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { createRequire } from 'node:module';
const root = path.resolve('.'), out = process.env.OUT || '/workspace/phase4/screens-v12';
const puppeteer = createRequire(path.join(process.env.PUPPETEER_DIR || '/workspace/phase4/tools', 'x.js'))('puppeteer-core');
const T = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp' };
const srv = http.createServer((q, r) => { let p = path.join(root, decodeURIComponent(new URL(q.url, 'http://x').pathname)); if (p.endsWith('/')) p += 'index.html';
  if (!p.startsWith(root) || !fs.existsSync(p)) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': T[path.extname(p)] || 'application/octet-stream' }); fs.createReadStream(p).pipe(r); }).listen(0);
const base = `http://127.0.0.1:${srv.address().port}`;
const OPS = 'https://script.google.com/macros/s/AKfycbTEST_staged/exec';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox'] });
const fails = [];
async function run(name, { ops, consent, fsFail, opsFail }) {
  const pg = await b.newPage(); await pg.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true });
  await pg.setRequestInterception(true); const hits = { fs: null, ops: null, native: 0 };
  pg.on('request', (r) => { const u = r.url();
    if (u.startsWith('https://formsubmit.co/ajax/')) { hits.fs = r.postData() || ''; return fsFail ? r.respond({ status: 500, headers: { 'access-control-allow-origin': '*' }, body: '{}' }) : r.respond({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '{"success":"true"}' }); }
    if (u.startsWith('https://formsubmit.co/')) { hits.native++; return r.respond({ status: 200, contentType: 'text/html', body: 'native' }); }
    if (u.startsWith('https://script.google.com/')) { hits.ops = r.postData(); return opsFail ? r.respond({ status: 500, body: 'x' }) : r.respond({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '{"ok":true}' }); }
    if (!u.startsWith(base)) return r.abort(); r.continue(); });
  const errs = []; pg.on('pageerror', (e) => errs.push(e.message));
  await pg.goto(base + '/join/index.html?utm_source=indeed&utm_campaign=co-winter', { waitUntil: 'networkidle0' });
  if (ops) await pg.evaluate((u) => document.getElementById('rep-application').setAttribute('data-ops-api', u), OPS);
  await pg.type('#app-name', 'Sam Sampleton'); await pg.type('#app-email', 'sam@example.com'); await pg.type('#app-phone', '719-555-0100'); await pg.type('#app-location', 'Denver, CO');
  if (consent) await pg.click('#app-sms-consent');
  if (name === 'join_consent_checked') { await pg.evaluate(() => document.getElementById('app-sms-consent').scrollIntoView({ block: 'center' })); await pg.screenshot({ path: path.join(out, '24_join_form_sms_consent.png') }); }
  await pg.click('#rep-application button[type="submit"]'); await new Promise((r) => setTimeout(r, 1200));
  const status = await pg.evaluate(() => (document.querySelector('.form-status') || {}).textContent || '');
  if (name === 'join_consent_checked') await pg.screenshot({ path: path.join(out, '25_join_submitted.png') });
  const opsJ = hits.ops ? JSON.parse(hits.ops) : null;
  const res = { name, fs: !!hits.fs, ops: !!opsJ, native: hits.native, status: !!status, consent: opsJ && opsJ.sms_consent, version: opsJ && opsJ.sms_consent_version, utm: opsJ && opsJ.utm_source, fsConsent: hits.fs ? /name="sms_consent"\r\n\r\nyes/.test(hits.fs) : null, fsVersion: hits.fs ? /sms_consent_version/.test(hits.fs) : null, errs };
  console.log(JSON.stringify(res)); await pg.close(); return res;
}
const a = await run('join_consent_checked', { ops: true, consent: true });
if (!(a.fs && a.ops && a.status && a.consent === true && a.version === 'sms-consent-v1-2026-12-01' && a.utm === 'indeed' && a.fsConsent)) fails.push('dual-post with consent');
const c = await run('join_no_consent', { ops: true, consent: false });
if (!(c.fs && c.ops && c.consent === false && c.version === '' && c.fsConsent === false && c.fsVersion === false)) fails.push('unchecked consent must be false');
const d = await run('join_ops_unset', { ops: false, consent: true });
if (!(d.fs && !d.ops && d.status)) fails.push('without data-ops-api only FormSubmit is used');
const e = await run('join_fs_down_ops_ok', { ops: true, consent: false, fsFail: true });
if (!(e.ops && e.status && e.native === 0)) fails.push('FormSubmit down + Ops ok → success, no double submit');
const f = await run('join_both_down', { ops: true, consent: false, fsFail: true, opsFail: true });
if (!(f.native >= 1)) fails.push('both down → native FormSubmit fallback');
[a, c, d, e, f].forEach((r) => { if (r.errs.length) fails.push(r.name + ' page errors: ' + r.errs.join('; ')); });
await b.close(); srv.close();
console.log(fails.length ? '✖ ' + fails.join(' | ') : '✔ join dual-post: 5/5 scenarios pass'); process.exit(fails.length ? 1 : 0);

// Take the 4 staged screenshots with the local Chromium (playwright-core,
// executablePath to the ms-playwright build). Usage: node take-shots.mjs <gameDir> <shotsDir>
import { createServer } from 'node:http';
import { createReadStream, statSync } from 'node:fs';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { chromium } from 'playwright-core';

const gameDir = resolve(process.argv[2]);
const shotsDir = resolve(process.argv[3]);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
};

const server = createServer((req, res) => {
  let pathname;
  try {
    pathname = decodeURIComponent(new URL(req.url ?? '/', 'http://localhost').pathname);
  } catch { res.writeHead(400).end(); return; }
  if (pathname.endsWith('/')) pathname += 'index.html';
  const file = resolve(join(gameDir, normalize(pathname)));
  if (file !== gameDir && !file.startsWith(gameDir + sep)) { res.writeHead(403).end(); return; }
  try {
    const st = statSync(file);
    if (!st.isFile()) throw new Error('not a file');
    res.writeHead(200, { 'content-type': MIME[extname(file).toLowerCase()] ?? 'application/octet-stream', 'content-length': st.size });
    createReadStream(file).pipe(res);
  } catch { res.writeHead(404).end('not found'); }
});

await new Promise((r) => server.listen(0, '127.0.0.1', r));
const port = server.address().port;
console.log(`serving ${gameDir} on :${port}`);

const browser = await chromium.launch({
  executablePath: `${process.env.HOME}/.cache/ms-playwright/chromium-1194/chrome-linux/chrome`,
  args: ['--no-sandbox', '--disable-gpu', '--force-device-scale-factor=1'],
});

const shots = [
  { name: '1-galaxy-map.jpg', query: '?shot=map&seed=7' },
  { name: '2-system-survey.jpg', query: '?shot=survey&seed=7' },
  { name: '3-event-choice.jpg', query: '?shot=event&seed=7' },
  { name: '4-late-expedition.jpg', query: '?shot=late&seed=7' },
];

for (const shot of shots) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(`http://127.0.0.1:${port}/index.html${shot.query}`, { waitUntil: 'load' });
  try {
    await page.waitForFunction(() => window.__shotReady === true, { timeout: 15000 });
  } catch {
    errors.push('__shotReady never set');
  }
  await page.waitForTimeout(300);
  await page.screenshot({ path: join(shotsDir, shot.name), type: 'jpeg', quality: 88 });
  console.log(`${shot.name}: ${errors.length ? 'ERRORS: ' + errors.join(' | ') : 'clean'}`);
  await page.close();
}

await browser.close();
server.close();
console.log('done');

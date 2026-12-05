// Playtest: load the real game, drive it through keyboard + the __game test hook, and
// assert the rules work end to end. Fails (exit 1) on any console error, any external
// request, or any failed assertion.
import { createServer } from 'node:http';
import { createReadStream, statSync } from 'node:fs';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { chromium } from 'playwright-core';

const gameDir = resolve(process.argv[2] ?? './game');
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png', '.jpg': 'image/jpeg',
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

const browser = await chromium.launch({
  executablePath: `${process.env.HOME}/.cache/ms-playwright/chromium-1194/chrome-linux/chrome`,
  args: ['--no-sandbox', '--disable-gpu', '--force-device-scale-factor=1'],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
const external = [];
page.on('pageerror', (e) => errors.push(`pageerror: ${e}`));
page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
page.on('request', (req) => {
  const url = req.url();
  if (!url.startsWith('http://127.0.0.1') && !url.startsWith('http://localhost')) external.push(url);
});

let failures = 0;
function check(name, ok, detail) {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail !== undefined ? ` — ${detail}` : ''}`);
  if (!ok) failures += 1;
}
const state = () => page.evaluate(() => {
  const f = window.__game.fleet.state;
  return {
    screen: window.__game.screen,
    current: f.current, selected: f.selected, fuel: f.fuel, supplies: f.supplies,
    credits: f.credits, charted: f.charted, total: f.total, clues: f.clues,
    day: f.day, jumps: f.jumps, won: f.won, lost: f.lost,
    pendingEvent: f.pendingEvent ? f.pendingEvent.def.title : null,
    logEntries: f.log.entries.length,
    zoomed: f.zoomed,
    neighbors: window.__game.fleet.neighbors(f.current),
  };
});

await page.goto(`http://127.0.0.1:${port}/index.html?seed=7`, { waitUntil: 'load' });
await page.waitForTimeout(600);
let s = await state();
check('title screen on load', s.screen === 'title', s.screen);
check('galaxy has 15 systems (14 + hidden colony)', s.total === 14 && (await page.evaluate(() => window.__game.fleet.state.galaxy.systems.length)) === 15);
check('home system surveyed at start', s.charted === 1);

// Start with Enter.
await page.keyboard.press('Enter');
await page.waitForTimeout(300);
s = await state();
check('Enter starts the game', s.screen === 'play', s.screen);

// Survey is a no-op at home (already surveyed); jump to a neighbour via keyboard.
const target = s.neighbors[0];
await page.evaluate((id) => { window.__game.fleet.state.selected = id; }, target);
await page.keyboard.press('Enter');
await page.waitForTimeout(1200);
s = await state();
check('jump moves the fleet', s.current === target, `current=${s.current} target=${target}`);
check('jump costs fuel', s.fuel < 88, `fuel=${s.fuel}`);
check('log recorded the jump', s.logEntries >= 3, `${s.logEntries} entries`);
if (s.pendingEvent) {
  await page.keyboard.press('1');
  await page.waitForTimeout(200);
  s = await state();
  check('event choice 1 resolves the event', s.pendingEvent === null, s.pendingEvent);
}
await page.keyboard.press('KeyF');
await page.waitForTimeout(200);
s = await state();
check('survey charts the system', s.charted === 2, `charted=${s.charted}`);

// Pause and resume.
await page.keyboard.press('KeyP');
await page.waitForTimeout(150);
s = await state();
check('P pauses', s.screen === 'paused', s.screen);
await page.keyboard.press('KeyP');
await page.waitForTimeout(150);
s = await state();
check('P resumes', s.screen === 'play', s.screen);

// System view toggle.
await page.keyboard.press('KeyM');
await page.waitForTimeout(150);
s = await state();
check('M opens system view', s.zoomed === true);
await page.keyboard.press('KeyM');
await page.waitForTimeout(150);
s = await state();
check('M returns to galaxy map', s.zoomed === false);

// Click a system to select it, then click again to jump.
s = await state();
const clickTarget = s.neighbors[0];
const pos = await page.evaluate((id) => {
  const sys = window.__game.fleet.state.galaxy.systems[id];
  return { x: sys.x, y: sys.y };
}, clickTarget);
// Canvas is letterboxed 1:1 at 1280x720 viewport, so field coords == client coords.
await page.mouse.click(pos.x, pos.y);
await page.waitForTimeout(150);
s = await state();
check('click selects a system', s.selected === clickTarget, `selected=${s.selected}`);
await page.mouse.click(pos.x, pos.y);
await page.waitForTimeout(1200);
s = await state();
check('second click jumps there', s.current === clickTarget, `current=${s.current}`);

// Drive a full expedition fast-forwarded through the real step function until it ends.
const outcome = await page.evaluate(() => {
  const g = window.__game;
  const fleet = g.fleet;
  for (let i = 0; i < 400 && !fleet.state.won && !fleet.state.lost; i += 1) {
    const st = fleet.state;
    if (st.pendingEvent) { g.doChoice(0); continue; }
    if (!st.galaxy.systems[st.current].surveyed) { g.doSurvey(); continue; }
    const here = st.galaxy.systems[st.current];
    // BFS over jump lanes to the nearest unsurveyed system; take the first hop.
    const prev = new Map([[st.current, -1]]);
    const queue = [st.current];
    let goal = null;
    while (queue.length && goal === null) {
      const id = queue.shift();
      if (id !== st.current && !st.galaxy.systems[id].surveyed && !st.galaxy.systems[id].hidden) { goal = id; break; }
      for (const nb of fleet.neighbors(id)) {
        if (!prev.has(nb) && !st.galaxy.systems[nb].hidden) { prev.set(nb, id); queue.push(nb); }
      }
    }
    if (goal === null) break;
    let next = goal;
    while (prev.get(next) !== st.current) next = prev.get(next);
    if (!fleet.jumpTo(next)) {
      fleet.emergencyRefuel();
      if (!fleet.jumpTo(next)) break;
    }
    for (let j = 0; j < 120 && fleet.state.jumpAnim; j += 1) fleet.step(1 / 60);
  }
  const st = fleet.state;
  return { won: st.won, lost: st.lost, charted: st.charted, total: st.total, clues: st.clues, day: st.day, jumps: st.jumps, fuel: st.fuel, supplies: st.supplies, log: st.log.entries.length, reason: st.lostReason };
});
console.log('  expedition outcome:', JSON.stringify(outcome));
check('expedition reaches an end (win or loss)', outcome.won || outcome.lost, JSON.stringify(outcome));
check('expedition charted more than home', outcome.charted > 1, `charted=${outcome.charted}`);
check('log kept growing', outcome.log > 5, `${outcome.log} entries`);
await page.waitForTimeout(300);
s = await state();
check('game over screen shows', s.screen === 'over', s.screen);

// Restart from game over.
await page.keyboard.press('Enter');
await page.waitForTimeout(300);
s = await state();
check('Enter restarts from game over', s.screen === 'play' && s.charted === 1 && s.fuel === 88, `screen=${s.screen} charted=${s.charted} fuel=${s.fuel}`);

check('no console/page errors', errors.length === 0, errors.join(' | '));
check('no external requests', external.length === 0, external.join(', '));

await browser.close();
server.close();
console.log(failures === 0 ? 'PLAYTEST: ALL PASS' : `PLAYTEST: ${failures} FAILURES`);
process.exit(failures === 0 ? 0 : 1);

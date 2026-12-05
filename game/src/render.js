// Drawing only: the fleet state and the current screen in, pixels out. The 1280x720 playfield
// is scaled to fit the window and centred, the margin filled with the backdrop colour. All art
// is drawn in code: stars, nebulae, ship silhouettes, planets. Text that holds a number is
// rebuilt only when the number changes, so a frame allocates nothing.
import { FIELD, FONT, HUD, LOG, MAP, PALETTE } from './config.js';
import { createRandom } from './random.js';
import { anyJumpAffordable, jumpFuel } from './fleet.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

const TONE_COLOR = { info: PALETTE.text, good: PALETTE.good, warn: PALETTE.fuel, bad: PALETTE.danger };

function cachedLabel(prefix) {
  let value = null;
  let text = '';
  return function label(next) {
    if (next !== value) {
      value = next;
      text = prefix + next;
    }
    return text;
  };
}

export function createRenderer(canvas) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };

  // Background stars and nebulae are fixed for the life of the page: pre-render once.
  const bgStars = [];
  const bgRandom = createRandom(20261204);
  for (let i = 0; i < 260; i += 1) {
    bgStars.push({
      x: bgRandom() * FIELD.width,
      y: bgRandom() * FIELD.height,
      r: 0.5 + bgRandom() * 1.4,
      a: 0.25 + bgRandom() * 0.65,
      tw: bgRandom() * Math.PI * 2,
    });
  }
  const nebula = document.createElement('canvas');
  nebula.width = FIELD.width;
  nebula.height = FIELD.height;
  {
    const nctx = nebula.getContext('2d');
    const blobs = [
      { x: 180, y: 180, r: 300, c: PALETTE.nebulaA },
      { x: 760, y: 560, r: 340, c: PALETTE.nebulaB },
      { x: 620, y: 140, r: 240, c: PALETTE.nebulaC },
      { x: 1080, y: 380, r: 260, c: PALETTE.nebulaA },
    ];
    for (const b of blobs) {
      const g = nctx.createRadialGradient(b.x, b.y, 0, b.x, b.y, b.r);
      g.addColorStop(0, b.c);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      nctx.globalAlpha = 0.5;
      nctx.fillStyle = g;
      nctx.fillRect(b.x - b.r, b.y - b.r, b.r * 2, b.r * 2);
    }
  }

  const fuelLabel = cachedLabel('');
  const suppliesLabel = cachedLabel('');
  const creditsLabel = cachedLabel('');
  const chartedLabel = cachedLabel('');
  const dayLabel = cachedLabel('');
  const cluesLabel = cachedLabel('');

  let time = 0;

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(window.innerWidth * ratio);
    const height = Math.round(window.innerHeight * ratio);
    canvas.width = width;
    canvas.height = height;
    view.scale = Math.min(width / FIELD.width, height / FIELD.height);
    view.x = (width - FIELD.width * view.scale) / 2;
    view.y = (height - FIELD.height * view.scale) / 2;
  }

  const fonts = new Map();
  function text(value, x, y, size, color, align, weight) {
    const key = `${size}:${weight || ''}`;
    if (!fonts.has(key)) fonts.set(key, `${weight || ''} ${size}px ${FONT}`.trim());
    context.font = fonts.get(key);
    context.fillStyle = color;
    context.textAlign = align || 'left';
    context.textBaseline = 'alphabetic';
    context.fillText(value, x, y);
  }

  function wrapText(value, maxWidth, size, weight) {
    const key = `${size}:${weight || ''}`;
    if (!fonts.has(key)) fonts.set(key, `${weight || ''} ${size}px ${FONT}`.trim());
    context.font = fonts.get(key);
    const words = String(value).split(' ');
    const lines = [];
    let line = '';
    for (const word of words) {
      const test = line ? `${line} ${word}` : word;
      if (context.measureText(test).width > maxWidth && line) {
        lines.push(line);
        line = word;
      } else {
        line = test;
      }
    }
    if (line) lines.push(line);
    return lines;
  }

  function bar(x, y, w, h, share, color, bg) {
    context.fillStyle = bg || '#1a2238';
    context.fillRect(x, y, w, h);
    context.fillStyle = color;
    context.fillRect(x, y, Math.max(0, Math.min(1, share)) * w, h);
  }

  function drawBackground() {
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, FIELD.width, FIELD.height);
    context.drawImage(nebula, 0, 0);
    for (const s of bgStars) {
      const a = s.a * (0.75 + 0.25 * Math.sin(time * 0.8 + s.tw));
      context.globalAlpha = a;
      context.fillStyle = '#dfe8ff';
      context.fillRect(s.x, s.y, s.r, s.r);
    }
    context.globalAlpha = 1;
  }

  function drawShip(x, y, angle, scale, color) {
    context.save();
    context.translate(x, y);
    context.rotate(angle);
    context.scale(scale, scale);
    // A small wedge-shaped starship with a glowing engine.
    context.fillStyle = color;
    context.beginPath();
    context.moveTo(12, 0);
    context.lineTo(-8, -6);
    context.lineTo(-4, 0);
    context.lineTo(-8, 6);
    context.closePath();
    context.fill();
    context.fillStyle = PALETTE.shipAccent;
    context.beginPath();
    context.moveTo(-8, -3);
    context.lineTo(-14 - Math.random() * 3, 0);
    context.lineTo(-8, 3);
    context.closePath();
    context.fill();
    context.restore();
  }

  function fleetPosition(state) {
    // The fleet parks off to the side of its star so the ships stay visible.
    const PARK = { x: 26, y: 24 };
    if (state.jumpAnim) {
      const a = state.galaxy.systems[state.jumpAnim.from];
      const b = state.galaxy.systems[state.jumpAnim.to];
      const t = state.jumpAnim.t;
      const ease = t * t * (3 - 2 * t);
      return { x: a.x + PARK.x + (b.x - a.x) * ease, y: a.y + PARK.y + (b.y - a.y) * ease, angle: Math.atan2(b.y - a.y, b.x - a.x), jumping: true };
    }
    const s = state.galaxy.systems[state.current];
    return { x: s.x + PARK.x, y: s.y + PARK.y, angle: -Math.PI / 2, jumping: false };
  }

  function drawSystem(system, state, selectedId, timeNow) {
    const isCurrent = system.id === state.current;
    const isSelected = system.id === selectedId;
    const isNeighbor = state.galaxy.neighbors(state.current).includes(system.id);
    // Orbit rings and planets.
    for (const p of system.planets) {
      context.strokeStyle = 'rgba(147,160,189,0.28)';
      context.lineWidth = 1;
      context.beginPath();
      context.arc(system.x, system.y, p.orbit, 0, Math.PI * 2);
      context.stroke();
      const ang = p.angle + timeNow * 0.01;
      const px = system.x + Math.cos(ang) * p.orbit;
      const py = system.y + Math.sin(ang) * p.orbit;
      context.fillStyle = p.color;
      context.beginPath();
      context.arc(px, py, p.size * 0.55, 0, Math.PI * 2);
      context.fill();
      if (p.ring) {
        context.strokeStyle = 'rgba(216,160,106,0.7)';
        context.beginPath();
        context.ellipse(px, py, p.size * 0.95, p.size * 0.35, -0.4, 0, Math.PI * 2);
        context.stroke();
      }
    }
    // Star glow and body.
    const glow = context.createRadialGradient(system.x, system.y, 0, system.x, system.y, system.radius * 3.2);
    glow.addColorStop(0, system.glow);
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    context.globalAlpha = isSelected ? 0.85 : 0.55;
    context.fillStyle = glow;
    context.beginPath();
    context.arc(system.x, system.y, system.radius * 3.2, 0, Math.PI * 2);
    context.fill();
    context.globalAlpha = 1;
    context.fillStyle = system.color;
    context.beginPath();
    context.arc(system.x, system.y, system.radius, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = 'rgba(255,255,255,0.75)';
    context.beginPath();
    context.arc(system.x - system.radius * 0.3, system.y - system.radius * 0.3, system.radius * 0.35, 0, Math.PI * 2);
    context.fill();
    // Surveyed tick / clue marker.
    if (system.surveyed) {
      context.strokeStyle = PALETTE.good;
      context.lineWidth = 2;
      context.beginPath();
      context.arc(system.x, system.y, system.radius + 7, 0, Math.PI * 2);
      context.stroke();
    }
    if (system.colony && !system.hidden) {
      context.strokeStyle = PALETTE.good;
      context.lineWidth = 2;
      context.setLineDash([4, 4]);
      context.beginPath();
      context.arc(system.x, system.y, system.radius + 13, 0, Math.PI * 2);
      context.stroke();
      context.setLineDash([]);
    }
    if (isSelected) {
      context.strokeStyle = PALETTE.select;
      context.lineWidth = 2;
      context.beginPath();
      context.arc(system.x, system.y, system.radius + 13, 0, Math.PI * 2);
      context.stroke();
    }
    if (isNeighbor && !isCurrent) {
      context.strokeStyle = 'rgba(255,217,77,0.35)';
      context.lineWidth = 1;
      context.beginPath();
      context.arc(system.x, system.y, system.radius + 18, 0, Math.PI * 2);
      context.stroke();
    }
    // Name label.
    text(system.name, system.x, system.y + system.radius + 22, 13, isSelected ? PALETTE.select : PALETTE.muted, 'center');
    if (isCurrent) text('◂ FLEET', system.x, system.y - system.radius - 26, 11, PALETTE.shipAccent, 'center', 'bold');
  }

  function drawGalaxy(state) {
    // Jump lanes.
    for (const [a, b] of state.galaxy.lanes) {
      const sa = state.galaxy.systems[a];
      const sb = state.galaxy.systems[b];
      if (!sa || !sb || sa.hidden || sb.hidden) continue;
      const used = (a === state.current && b === state.selected) || (b === state.current && a === state.selected);
      context.strokeStyle = used ? PALETTE.laneUsed : PALETTE.lane;
      context.lineWidth = used ? 2 : 1;
      context.globalAlpha = used ? 0.9 : 0.55;
      context.beginPath();
      context.moveTo(sa.x, sa.y);
      context.lineTo(sb.x, sb.y);
      context.stroke();
    }
    context.globalAlpha = 1;
    for (const system of state.galaxy.systems) {
      if (system.hidden) continue;
      drawSystem(system, state, state.selected, time);
    }
    // The fleet, in formation, with a jump streak while travelling.
    const pos = fleetPosition(state);
    if (pos.jumping) {
      context.strokeStyle = 'rgba(143,208,255,0.5)';
      context.lineWidth = 2;
      const a = state.galaxy.systems[state.jumpAnim.from];
      context.beginPath();
      context.moveTo(a.x + 26, a.y + 24);
      context.lineTo(pos.x, pos.y);
      context.stroke();
    }
    const offsets = [[0, -14], [-12, 10], [12, 10]];
    for (let i = 0; i < offsets.length; i += 1) {
      const bob = Math.sin(time * 2 + i * 2.1) * 1.5;
      drawShip(pos.x + offsets[i][0], pos.y + offsets[i][1] + bob, pos.angle, i === 0 ? 1.15 : 0.85, i === 0 ? PALETTE.ship : '#b9c4de');
    }
    // Jump cost label on the selected neighbour.
    if (state.selected !== state.current && state.galaxy.neighbors(state.current).includes(state.selected)) {
      const target = state.galaxy.systems[state.selected];
      const cost = jumpFuel(state.galaxy.systems[state.current], target);
      const label = `JUMP: fuel -${cost}  [Enter]`;
      context.font = `bold 13px ${FONT}`;
      const w = context.measureText(label).width + 20;
      context.fillRect(target.x - w / 2, target.y - target.radius - 44, w, 24);
      text(label, target.x, target.y - target.radius - 27, 13, cost > state.fuel ? PALETTE.danger : PALETTE.fuel, 'center', 'bold');
    }
  }

  function drawSystemView(state) {
    const system = state.galaxy.systems[state.current];
    const cx = MAP.x + MAP.width / 2 - 60;
    const cy = MAP.y + MAP.height / 2 + 10;
    text(system.name.toUpperCase(), MAP.x + 24, MAP.y + 30, 26, PALETTE.text, 'left', 'bold');
    text(`${system.star}  ·  ${system.surveyed ? 'SURVEYED' : 'UNSURVEYED'}  ·  ${system.planets.length} planet${system.planets.length === 1 ? '' : 's'}`, MAP.x + 24, MAP.y + 56, 14, PALETTE.muted, 'left');
    // Big star.
    const glow = context.createRadialGradient(cx, cy, 0, cx, cy, 150);
    glow.addColorStop(0, system.glow);
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    context.globalAlpha = 0.8;
    context.fillStyle = glow;
    context.beginPath();
    context.arc(cx, cy, 150, 0, Math.PI * 2);
    context.fill();
    context.globalAlpha = 1;
    context.fillStyle = system.color;
    context.beginPath();
    context.arc(cx, cy, 52, 0, Math.PI * 2);
    context.fill();
    // Planets on wide orbits, labelled.
    for (const p of system.planets) {
      const orbit = 90 + p.orbit * 2.1;
      context.strokeStyle = 'rgba(147,160,189,0.35)';
      context.beginPath();
      context.arc(cx, cy, orbit, 0, Math.PI * 2);
      context.stroke();
      const ang = p.angle + time * 0.02;
      const px = cx + Math.cos(ang) * orbit;
      const py = cy + Math.sin(ang) * orbit;
      context.fillStyle = p.color;
      context.beginPath();
      context.arc(px, py, p.size * 1.8, 0, Math.PI * 2);
      context.fill();
      if (p.ring) {
        context.strokeStyle = 'rgba(216,160,106,0.8)';
        context.lineWidth = 2;
        context.beginPath();
        context.ellipse(px, py, p.size * 3, p.size * 1.2, -0.4, 0, Math.PI * 2);
        context.stroke();
        context.lineWidth = 1;
      }
      text(p.name, px, py - p.size * 1.8 - 8, 13, PALETTE.text, 'center');
      text(p.type, px, py + p.size * 1.8 + 16, 12, PALETTE.muted, 'center');
    }
    // Fleet parked by the star.
    drawShip(cx + 130, cy - 60, -Math.PI / 2, 1.4, PALETTE.ship);
    drawShip(cx + 150, cy - 30, -Math.PI / 2, 1.1, '#b9c4de');
    drawShip(cx + 110, cy - 26, -Math.PI / 2, 1.1, '#b9c4de');
    text('[M] back to galaxy map', MAP.x + 24, MAP.y + MAP.height - 18, 13, PALETTE.dim, 'left');
  }

  function drawHud(state) {
    context.fillStyle = PALETTE.hud;
    context.fillRect(0, 0, FIELD.width, HUD.height);
    context.strokeStyle = PALETTE.hudLine;
    context.lineWidth = 1;
    context.beginPath();
    context.moveTo(0, HUD.height);
    context.lineTo(FIELD.width, HUD.height);
    context.stroke();
    text('STARWARD ARMADA', 20, 28, 22, PALETTE.text, 'left', 'bold');
    text('fleet expedition', 20, 50, 12, PALETTE.muted, 'left');
    text(dayLabel(`DAY ${state.day}`), 300, 40, 17, PALETTE.text, 'left', 'bold');

    function chip(x, label, valueText, share, color) {
      text(label, x, 24, 11, PALETTE.muted, 'left', 'bold');
      text(valueText, x, 46, 17, color, 'left', 'bold');
      if (share !== null) bar(x, 52, 110, 5, share, color);
    }
    chip(430, 'FUEL', fuelLabel(`${state.fuel} / ${state.fuelMax}`), state.fuel / state.fuelMax, state.fuel < 15 ? PALETTE.danger : PALETTE.fuel);
    chip(580, 'SUPPLIES', suppliesLabel(`${state.supplies} / ${state.suppliesMax}`), state.supplies / state.suppliesMax, state.supplies < 6 ? PALETTE.danger : PALETTE.supplies);
    chip(730, 'CREDITS', creditsLabel(`${state.credits} cr`), null, PALETTE.credits);
    chip(880, 'CHARTED', chartedLabel(`${state.charted}/${state.total}  ${Math.round((state.charted / state.total) * 100)}%`), state.charted / state.total, PALETTE.charted);
    chip(1060, 'COLONY CLUES', cluesLabel(`${state.clues} / 3`), state.clues / 3, PALETTE.good);
    if (state.reputation !== 0) {
      text(`REP ${state.reputation > 0 ? '+' : ''}${state.reputation}`, 1210, 40, 15, state.reputation > 0 ? PALETTE.good : PALETTE.danger, 'right', 'bold');
    }
  }

  function drawLog(state) {
    context.fillStyle = PALETTE.panel;
    context.fillRect(LOG.x, LOG.y, LOG.width, LOG.height);
    context.strokeStyle = PALETTE.panelLine;
    context.strokeRect(LOG.x + 0.5, LOG.y + 0.5, LOG.width, LOG.height);
    text("CAPTAIN'S LOG", LOG.x + 16, LOG.y + 28, 15, PALETTE.text, 'left', 'bold');
    text(`Day ${state.day}  ·  ${state.jumps} jumps  ·  ${state.surveys} surveys`, LOG.x + 16, LOG.y + 48, 12, PALETTE.muted, 'left');
    context.strokeStyle = PALETTE.panelLine;
    context.beginPath();
    context.moveTo(LOG.x + 16, LOG.y + 60);
    context.lineTo(LOG.x + LOG.width - 16, LOG.y + 60);
    context.stroke();
    const entries = state.log.recent(11);
    let y = LOG.y + 84;
    for (const entry of entries) {
      const lines = wrapText(entry.text, LOG.width - 64, 13);
      text(`D${entry.day}`, LOG.x + 16, y, 12, PALETTE.dim, 'left', 'bold');
      for (let i = 0; i < lines.length; i += 1) {
        text(lines[i], LOG.x + 48, y + i * 17, 13, TONE_COLOR[entry.tone] || PALETTE.text, 'left');
      }
      y += lines.length * 17 + 10;
      if (y > LOG.y + LOG.height - 30) break;
    }
    if (entries.length === 0) {
      text('No entries yet.', LOG.x + 16, y, 13, PALETTE.dim, 'left');
    }
    // Objective footer.
    context.fillStyle = 'rgba(143,208,255,0.08)';
    context.fillRect(LOG.x + 12, LOG.y + LOG.height - 64, LOG.width - 24, 52);
    const objective = state.clues >= 3
      ? 'OBJECTIVE: survey the Lost Colony (far corner).'
      : `OBJECTIVE: find ${3 - state.clues} more clue${3 - state.clues === 1 ? '' : 's'} — survey systems, follow the beacons.`;
    const objLines = wrapText(objective, LOG.width - 48, 12);
    objLines.forEach((line, i) => text(line, LOG.x + 24, LOG.y + LOG.height - 44 + i * 16, 12, PALETTE.accent, 'left'));
  }

  function button(x, y, w, h, label, enabled) {
    context.fillStyle = enabled ? '#1d3a5f' : '#141a2a';
    context.fillRect(x, y, w, h);
    context.strokeStyle = enabled ? PALETTE.accent : PALETTE.dim;
    context.lineWidth = 1;
    context.strokeRect(x + 0.5, y + 0.5, w, h);
    text(label, x + w / 2, y + h / 2 + 5, 14, enabled ? PALETTE.text : PALETTE.dim, 'center', 'bold');
  }

  function drawActionBar(state) {
    const y = FIELD.height - 44;
    const system = state.galaxy.systems[state.current];
    const canSurvey = !system.surveyed && !state.pendingEvent && !state.jumpAnim;
    button(MAP.x + 8, y, 170, 32, system.surveyed ? 'SURVEYED ✓' : 'SURVEY  [F]', canSurvey);
    button(MAP.x + 186, y, 190, 32, state.zoomed ? 'GALAXY MAP  [M]' : 'SYSTEM VIEW  [M]', true);
    const stranded = !state.pendingEvent && !state.jumpAnim && !state.won && !state.lost && !anyJumpAffordable(state);
    if (stranded) {
      button(MAP.x + 392, y, 220, 32, 'EMERGENCY FUEL  [R]', true);
    } else {
      const hint = state.pendingEvent
        ? 'An event needs your decision — choose 1, 2 or 3.'
        : 'Arrows/WASD select a system · Enter jump · F survey · P pause';
      text(hint, MAP.x + 392, y + 21, 13, PALETTE.muted, 'left');
    }
  }

  /** Geometry of the event modal, shared by the drawing and the click regions. */
  function eventModalLayout(ev) {
    const w = 640;
    const lines = wrapText(ev.def.text, w - 56, 15);
    const h = 100 + lines.length * 22 + ev.def.choices.length * 52 + 48;
    const x = (FIELD.width - w) / 2;
    const y = (FIELD.height - h) / 2;
    return { x, y, w, h, lines, choiceY: (i) => y + 100 + lines.length * 22 + i * 52 };
  }

  function drawEventModal(state) {
    const ev = state.pendingEvent;
    if (!ev) return;
    context.fillStyle = 'rgba(3,5,12,0.72)';
    context.fillRect(0, 0, FIELD.width, FIELD.height);
    const { x, y, w, h, lines, choiceY } = eventModalLayout(ev);
    context.fillStyle = '#0d1526';
    context.fillRect(x, y, w, h);
    context.strokeStyle = PALETTE.accent;
    context.lineWidth = 2;
    context.strokeRect(x + 1, y + 1, w - 2, h - 2);
    text(ev.def.title, x + 28, y + 44, 22, PALETTE.fuel, 'left', 'bold');
    lines.forEach((line, i) => text(line, x + 28, y + 78 + i * 22, 15, PALETTE.text, 'left'));
    ev.def.choices.forEach((choice, i) => {
      const by = choiceY(i);
      context.fillStyle = '#1d3a5f';
      context.fillRect(x + 28, by, w - 56, 42);
      context.strokeStyle = PALETTE.accent;
      context.lineWidth = 1;
      context.strokeRect(x + 28.5, by + 0.5, w - 56, 42);
      text(`${i + 1}.  ${choice.label}`, x + 44, by + 27, 15, PALETTE.text, 'left', 'bold');
    });
  }

  function drawTitle(state, best) {
    drawBackground();
    drawGalaxy(state);
    context.fillStyle = 'rgba(3,5,12,0.62)';
    context.fillRect(0, 0, FIELD.width, FIELD.height);
    text('STARWARD ARMADA', FIELD.width / 2, 190, 58, PALETTE.text, 'center', 'bold');
    text('A fleet expedition across a living galaxy', FIELD.width / 2, 232, 20, PALETTE.accent, 'center');
    const lines = [
      'Command three starships. Jump between systems, survey planets,',
      'weigh every event — and follow three clues to the Lost Colony.',
      '',
      'Arrows / WASD — select a system      Enter — jump      F — survey',
      'M — system view      1 / 2 / 3 or E — answer an event      P — pause',
      'Mouse — click a system to plot a jump, click to choose.',
      '',
      'Each jump burns fuel and a day of supplies. Run dry and the fleet is lost.',
    ];
    lines.forEach((line, i) => text(line, FIELD.width / 2, 300 + i * 26, 16, i < 2 ? PALETTE.text : PALETTE.muted, 'center'));
    text('PRESS ENTER OR CLICK TO LAUNCH', FIELD.width / 2, 560, 20, PALETTE.select, 'center', 'bold');
    if (best > 0) text(`Best expedition: ${best}% charted`, FIELD.width / 2, 596, 14, PALETTE.muted, 'center');
  }

  function drawPaused() {
    context.fillStyle = 'rgba(3,5,12,0.7)';
    context.fillRect(0, 0, FIELD.width, FIELD.height);
    text('PAUSED', FIELD.width / 2, 330, 44, PALETTE.text, 'center', 'bold');
    text('Press P or Enter to resume', FIELD.width / 2, 380, 17, PALETTE.muted, 'center');
  }

  function drawOver(state, best) {
    context.fillStyle = 'rgba(3,5,12,0.78)';
    context.fillRect(0, 0, FIELD.width, FIELD.height);
    const won = state.won;
    text(won ? 'EXPEDITION COMPLETE' : 'FLEET LOST', FIELD.width / 2, 220, 46, won ? PALETTE.good : PALETTE.danger, 'center', 'bold');
    const reason = won
      ? 'The Lost Colony — or a galaxy fully charted — is yours. The fleet sails home in triumph.'
      : state.lostReason;
    const lines = wrapText(reason, 760, 18);
    lines.forEach((line, i) => text(line, FIELD.width / 2, 280 + i * 26, 18, PALETTE.text, 'center'));
    const stats = `Charted ${state.charted}/${state.total} systems (${Math.round((state.charted / state.total) * 100)}%)  ·  ${state.day} days  ·  ${state.jumps} jumps  ·  ${state.clues}/3 clues  ·  ${state.credits} credits`;
    text(stats, FIELD.width / 2, 380, 16, PALETTE.muted, 'center');
    text(`Best: ${best}% charted`, FIELD.width / 2, 414, 15, PALETTE.muted, 'center');
    text('PRESS ENTER OR CLICK TO FLY AGAIN', FIELD.width / 2, 480, 19, PALETTE.select, 'center', 'bold');
  }

  function draw(state, screen, best, dt) {
    time += dt || 0;
    resize();
    context.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    if (screen === SCREEN_TITLE) {
      drawTitle(state, best);
      return;
    }
    drawBackground();
    if (state.zoomed) drawSystemView(state);
    else drawGalaxy(state);
    drawHud(state);
    drawLog(state);
    drawActionBar(state);
    if (state.pendingEvent) drawEventModal(state);
    if (screen === SCREEN_PAUSED) drawPaused();
    if (screen === SCREEN_OVER) drawOver(state, best);
  }

  /** Clickable regions for the current screen, in field coordinates. */
  function regions(state, screen) {
    const out = [];
    if (screen === SCREEN_TITLE || screen === SCREEN_OVER) {
      out.push({ id: 'confirm', x: 0, y: 0, width: FIELD.width, height: FIELD.height });
      return out;
    }
    if (screen !== SCREEN_PLAY) return out;
    if (state.pendingEvent) {
      const ev = state.pendingEvent;
      const { x, y, w, choiceY } = eventModalLayout(ev);
      ev.def.choices.forEach((choice, i) => {
        const by = choiceY(i);
        out.push({ id: `choice-${i}`, x: x + 28, y: by, width: w - 56, height: 42 });
      });
      return out;
    }
    // Systems (map view only).
    if (!state.zoomed) {
      for (const system of state.galaxy.systems) {
        if (system.hidden) continue;
        out.push({ id: `system-${system.id}`, x: system.x - 26, y: system.y - 26, width: 52, height: 52 });
      }
    }
    const y = FIELD.height - 44;
    out.push({ id: 'survey', x: MAP.x + 8, y, width: 170, height: 32 });
    out.push({ id: 'zoom', x: MAP.x + 186, y, width: 190, height: 32 });
    if (!state.pendingEvent && !state.jumpAnim && !state.won && !state.lost && !anyJumpAffordable(state)) {
      out.push({ id: 'emergency', x: MAP.x + 392, y, width: 220, height: 32 });
    }
    return out;
  }

  function toField(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: (clientX - rect.left - view.x) / view.scale,
      y: (clientY - rect.top - view.y) / view.scale,
    };
  }

  return { draw, regions, toField, resize };
}

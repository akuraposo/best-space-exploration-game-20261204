// Boot and the one loop: input is read every frame, the fleet advances in fixed 1/60 s
// steps (several in a slow frame, none in a fast one), and the renderer paints what is
// there. The game moves between four screens: title, play, paused and game over.
//
// ?seed=N fixes the galaxy. ?shot=map|survey|event|late (with &seed=N) stages that scene
// instead of running the loop, paints it twice and sets window.__shotReady for a screenshot.
import { BEST_KEY, STEP } from './config.js';
import { createRandom } from './random.js';
import { createFleet, EVENT_CHOICE, EVENT_JUMP, EVENT_LOST, EVENT_SURVEY, EVENT_WIN } from './fleet.js';
import {
  ACTION_CHOICE_1, ACTION_CHOICE_2, ACTION_CHOICE_3, ACTION_CONFIRM, ACTION_EMERGENCY, ACTION_PAUSE,
  ACTION_SURVEY, ACTION_ZOOM, createInput,
} from './input.js';
import { createRenderer, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { createAudio } from './audio.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped. */
const MAX_FRAME = 0.25;
/** How fast a held direction key repeats the selection move. */
const SELECT_REPEAT_MS = 170;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
let fleet = createFleet(createRandom(seed));
const renderer = createRenderer(canvas);
const audio = createAudio();

function chartedPercent(state) {
  return Math.round((state.charted / state.total) * 100);
}

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best then lasts this visit only.
  }
}

function runShot(name) {
  const scene = stageShot(name, fleet, seed);
  fleet = scene.fleet;
  let painted = 0;
  function paint() {
    renderer.draw(fleet.state, scene.screen, scene.best, 1 / 60);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE;
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();
  let lastSelectAt = 0;
  let lastDir = { x: 0, y: 0 };

  function announce(message) {
    status.textContent = message;
  }

  function startGame() {
    fleet = createFleet(createRandom(Math.floor(Math.random() * 4294967296)));
    accumulator = 0;
    screen = SCREEN_PLAY;
    announce('Expedition launched. Select a system and jump.');
  }

  function endGame() {
    screen = SCREEN_OVER;
    const percent = chartedPercent(fleet.state);
    if (percent > best) {
      best = percent;
      saveBest(best);
    }
    if (fleet.state.won) audio.win();
    else audio.lost();
    announce(fleet.state.won ? `Expedition complete. ${percent}% charted.` : `Fleet lost. ${percent}% charted.`);
  }

  /** Move the selection to the nearest visible system in direction `dir`. */
  function moveSelection(dir) {
    const state = fleet.state;
    if (state.pendingEvent || state.jumpAnim) return;
    const from = state.galaxy.systems[state.selected];
    let bestId = null;
    let bestScore = Infinity;
    for (const system of state.galaxy.systems) {
      if (system.hidden || system.id === state.selected) continue;
      const dx = system.x - from.x;
      const dy = system.y - from.y;
      const dist = Math.hypot(dx, dy);
      if (dist === 0) continue;
      const align = (dx * dir.x + dy * dir.y) / dist;
      if (align < 0.45) continue;
      const score = dist / (0.4 + align);
      if (score < bestScore) {
        bestScore = score;
        bestId = system.id;
      }
    }
    if (bestId !== null) state.selected = bestId;
  }

  function handleClick(field) {
    if (!field) return;
    const state = fleet.state;
    const regions = renderer.regions(state, screen);
    for (const region of regions) {
      if (field.x < region.x || field.x > region.x + region.width) continue;
      if (field.y < region.y || field.y > region.y + region.height) continue;
      if (region.id === 'confirm') {
        if (screen === SCREEN_TITLE || screen === SCREEN_OVER) startGame();
        return;
      }
      if (region.id === 'survey') {
        doSurvey();
        return;
      }
      if (region.id === 'emergency') {
        doEmergency();
        return;
      }
      if (region.id === 'zoom') {
        state.zoomed = !state.zoomed;
        return;
      }
      if (region.id.startsWith('choice-')) {
        doChoice(Number(region.id.slice('choice-'.length)));
        return;
      }
      if (region.id.startsWith('system-')) {
        const id = Number(region.id.slice('system-'.length));
        if (state.pendingEvent || state.jumpAnim) return;
        if (id === state.selected && id !== state.current) doJump(id);
        else if (id === state.current && id === state.selected) state.zoomed = !state.zoomed;
        else state.selected = id;
        return;
      }
    }
  }

  function doJump(id) {
    const state = fleet.state;
    const target = id === undefined ? state.selected : id;
    if (fleet.jumpTo(target)) {
      audio.jump();
      announce(`Jumping to ${state.galaxy.systems[target].name}.`);
    }
  }

  function doSurvey() {
    const flags = fleet.survey();
    if (flags & EVENT_SURVEY) {
      audio.survey();
      announce(`Surveyed ${fleet.state.galaxy.systems[fleet.state.current].name}.`);
    }
    if (flags & EVENT_WIN) endGame();
  }

  function doChoice(index) {
    const state = fleet.state;
    if (!state.pendingEvent) return;
    const flags = fleet.chooseEvent(index);
    if (flags & EVENT_CHOICE) {
      audio.choice();
      announce('Choice made. The expedition continues.');
    }
    if (flags & EVENT_WIN) endGame();
    else if (flags & EVENT_LOST) endGame();
  }

  function doEmergency() {
    const flags = fleet.emergencyRefuel();
    if (flags & EVENT_LOST) endGame();
  }

  function handleActions(now) {
    const actions = input.takeActions();
    const click = input.takeClick();
    if (click) {
      audio.unlock();
      handleClick(renderer.toField(click.x, click.y));
    }
    if (actions & ACTION_CONFIRM) {
      audio.unlock();
      if (screen === SCREEN_TITLE || screen === SCREEN_OVER) startGame();
      else if (screen === SCREEN_PAUSED) screen = SCREEN_PLAY;
      else if (screen === SCREEN_PLAY) {
        const state = fleet.state;
        if (!state.pendingEvent && !state.jumpAnim) {
          if (state.selected === state.current) state.zoomed = !state.zoomed;
          else doJump();
        }
      }
    }
    if (actions & ACTION_PAUSE) {
      if (screen === SCREEN_PLAY) {
        screen = SCREEN_PAUSED;
        announce('Paused.');
      } else if (screen === SCREEN_PAUSED) {
        screen = SCREEN_PLAY;
        announce('Playing.');
      }
    }
    if (screen !== SCREEN_PLAY) return;
    if (actions & ACTION_SURVEY) doSurvey();
    if (actions & ACTION_EMERGENCY) doEmergency();
    if (actions & ACTION_ZOOM) fleet.state.zoomed = !fleet.state.zoomed;
    if (actions & ACTION_CHOICE_1) doChoice(0);
    else if (actions & ACTION_CHOICE_2) doChoice(1);
    else if (actions & ACTION_CHOICE_3) doChoice(2);
    // Held direction keys move the selection, at most once per repeat interval.
    const dir = input.direction();
    if ((dir.x !== 0 || dir.y !== 0) && now - lastSelectAt >= SELECT_REPEAT_MS) {
      if (dir.x !== lastDir.x || dir.y !== lastDir.y || now - lastSelectAt >= SELECT_REPEAT_MS) {
        moveSelection(dir);
        lastDir = dir;
        lastSelectAt = now;
      }
    }
    if (dir.x === 0 && dir.y === 0) {
      lastDir = { x: 0, y: 0 };
      lastSelectAt = 0;
    }
  }

  function step() {
    const events = fleet.step(STEP);
    if (events & EVENT_JUMP) audio.jump();
    if (events & EVENT_WIN) endGame();
    else if (events & EVENT_LOST) endGame();
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions(now);
    if (screen === SCREEN_TITLE) {
      // The galaxy behind the title drifts on its own.
      while (accumulator >= STEP) {
        accumulator -= STEP;
      }
    } else if (screen === SCREEN_PLAY) {
      while (accumulator >= STEP && screen === SCREEN_PLAY) {
        step();
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    renderer.draw(fleet.state, screen, best, 1 / 60);
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  // Test hook: the playtest script drives the real game through this.
  window.__game = {
    get fleet() {
      return fleet;
    },
    get screen() {
      return screen;
    },
    startGame,
    doJump,
    doSurvey,
    doChoice,
    doEmergency,
    moveSelection,
  };

  announce('Starward Armada. Press Enter or click to launch the expedition.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();

// The screenshot scenes behind ?shot=map|survey|event|late. Each one plays the real rules
// forward from a fresh fleet with a simple autopilot (jump to the nearest unsurveyed
// neighbour, survey it, answer events with the first sensible choice), so the frame is what
// a real game looks like and the same seed always gives the same frame. The late scene tries
// a few seeds until one reaches a high chart share without losing the fleet.
import { STEP } from './config.js';
import { createRandom } from './random.js';
import { createFleet, EVENT_CHOICE, EVENT_LOST } from './fleet.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

/** Advance the jump animation to completion (60 steps per simulated second). */
function finishJump(fleet) {
  for (let i = 0; i < 120; i += 1) {
    if (!fleet.state.jumpAnim) return;
    fleet.step(STEP);
  }
}

function nearestUnsurveyed(fleet) {
  const state = fleet.state;
  const here = state.galaxy.systems[state.current];
  let best = null;
  let bestDist = Infinity;
  for (const id of fleet.neighbors(state.current)) {
    const s = state.galaxy.systems[id];
    if (s.hidden || s.surveyed) continue;
    const d = Math.hypot(s.x - here.x, s.y - here.y);
    if (d < bestDist) {
      bestDist = d;
      best = id;
    }
  }
  return best;
}

function nearestUnvisited(fleet) {
  const state = fleet.state;
  const here = state.galaxy.systems[state.current];
  let best = null;
  let bestDist = Infinity;
  for (const id of fleet.neighbors(state.current)) {
    const s = state.galaxy.systems[id];
    if (s.hidden || s.visited) continue;
    const d = Math.hypot(s.x - here.x, s.y - here.y);
    if (d < bestDist) {
      bestDist = d;
      best = id;
    }
  }
  return best;
}

/** Answer a pending event sensibly: buy fuel when low, supplies when low, else first choice. */
function answerEvent(fleet) {
  const state = fleet.state;
  const ev = state.pendingEvent;
  if (!ev) return;
  let index = 0;
  if (ev.kind === 'traders') {
    if (state.fuel < 30 && state.credits >= 15) index = 0;
    else if (state.supplies < 12 && state.credits >= 10) index = 1;
    else index = 2;
  }
  fleet.chooseEvent(index);
}

/** One autopilot expedition: jump and survey until `stop` says enough, or the fleet is lost.
 *  With `keepEventOpen`, stop as soon as an event is waiting instead of answering it. */
function runExpedition(fleet, stop, keepEventOpen) {
  const state = fleet.state;
  for (let stepCount = 0; stepCount < 60; stepCount += 1) {
    if (state.won || state.lost) break;
    if (state.pendingEvent) {
      if (keepEventOpen) break;
      answerEvent(fleet);
      continue;
    }
    if (stop(state)) break;
    const system = state.galaxy.systems[state.current];
    if (!system.surveyed) {
      fleet.survey();
      continue;
    }
    const next = nearestUnsurveyed(fleet) ?? nearestUnvisited(fleet);
    if (next === null) break;
    if (!fleet.jumpTo(next)) {
      // Out of fuel for the lane: summon the emergency tanker and try once more.
      fleet.emergencyRefuel();
      if (!fleet.jumpTo(next)) break;
    }
    finishJump(fleet);
  }
  return fleet;
}

function chartedPercent(fleet) {
  return Math.round((fleet.state.charted / fleet.state.total) * 100);
}

/**
 * Set `fleet` to the named scene and return the screen to draw over it, the best chart
 * share to show, and the fleet to draw (a fresh one for the late scene's seed search).
 */
export function stageShot(name, fleet, seed) {
  if (name === 'late') {
    let bestFleet = fleet;
    for (let attempt = 0; attempt < 12; attempt += 1) {
      const candidate = createFleet(createRandom(seed + attempt * 101));
      runExpedition(candidate, (s) => s.charted >= 9 || s.clues >= 2);
      if (!candidate.state.lost && candidate.state.charted >= 7) {
        bestFleet = candidate;
        break;
      }
      if (!bestFleet.state.lost && candidate.state.charted > bestFleet.state.charted) bestFleet = candidate;
    }
    const state = bestFleet.state;
    state.selected = state.current;
    return { screen: state.won || state.lost ? SCREEN_OVER : SCREEN_PLAY, best: chartedPercent(bestFleet), fleet: bestFleet };
  }
  if (name === 'event') {
    // Prefer a real decision (pirates, traders, distress...) over a one-choice clue event.
    for (let pass = 0; pass < 2; pass += 1) {
      for (let attempt = 0; attempt < 12; attempt += 1) {
        const candidate = createFleet(createRandom(seed + attempt * 101));
        runExpedition(candidate, (s) => s.pendingEvent !== null || s.jumps >= 6, true);
        if (candidate.state.pendingEvent && (pass === 1 || candidate.state.pendingEvent.kind !== 'clue')) {
          const state = candidate.state;
          state.selected = state.current;
          return { screen: SCREEN_PLAY, best: chartedPercent(candidate), fleet: candidate };
        }
      }
    }
    // Fallback: the plain map scene still shows a real game.
    return stageShot('map', fleet, seed);
  }
  if (name === 'survey') {
    runExpedition(fleet, (s) => s.charted >= 5);
    fleet.state.zoomed = true;
    fleet.state.selected = fleet.state.current;
    return { screen: SCREEN_PLAY, best: chartedPercent(fleet), fleet };
  }
  // 'map' (and anything else): a short opening — two jumps, one survey, log already talking.
  runExpedition(fleet, (s) => s.jumps >= 2 && s.charted >= 2);
  fleet.state.selected = fleet.state.current;
  return { screen: fleet.state.won || fleet.state.lost ? SCREEN_OVER : SCREEN_PLAY, best: chartedPercent(fleet), fleet };
}

// Keep the imported screen constant used (title is the default fallback scene).
export const SHOT_TITLE = SCREEN_TITLE;
export const SHOT_EVENT_LOST = EVENT_LOST;
export const SHOT_EVENT_CHOICE = EVENT_CHOICE;

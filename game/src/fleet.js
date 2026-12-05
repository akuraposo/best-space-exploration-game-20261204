// The fleet and the expedition rules: movement between systems, fuel and supplies, surveying,
// events, and the win/lose conditions. No drawing and no browser in here — step() advances the
// simulation and returns what happened as bit flags, so the caller can react (sound, log).
import { GALAXY, JUMP, START, SURVEY } from './config.js';
import { createGalaxy } from './galaxy.js';
import { rollArrivalEvent } from './events.js';
import { createLog } from './log.js';

export const EVENT_JUMP = 1;
export const EVENT_ARRIVED = 2;
export const EVENT_SURVEY = 4;
export const EVENT_CHOICE = 8;
export const EVENT_WIN = 16;
export const EVENT_LOST = 32;
export const EVENT_COLONY = 64;

export function jumpFuel(from, to) {
  const d = Math.hypot(from.x - to.x, from.y - to.y);
  return Math.max(2, Math.round(JUMP.baseFuel + d * JUMP.fuelPerPx));
}

/** Whether the fleet can afford at least one jump from its current system. */
export function anyJumpAffordable(state) {
  return state.galaxy.neighbors(state.current).some((id) => {
    const s = state.galaxy.systems[id];
    return !s.hidden && state.fuel >= jumpFuel(state.galaxy.systems[state.current], s);
  });
}

export function createFleet(random) {
  let galaxy = createGalaxy(random);
  const log = createLog();
  const state = {
    random,
    galaxy,
    log,
    current: 0, // home system id
    selected: 0,
    fuel: START.fuel,
    fuelMax: START.fuelMax,
    supplies: START.supplies,
    suppliesMax: START.suppliesMax,
    credits: START.credits,
    reputation: START.reputation,
    day: START.day,
    clues: 0,
    charted: 0,
    total: galaxy.systems.filter((s) => !s.colony).length,
    won: false,
    lost: false,
    lostReason: '',
    pendingEvent: null, // { kind, def, systemId } waiting for a player choice
    jumpAnim: null, // { from, to, t } while a jump is animating
    zoomed: false, // system view of the current system
    jumps: 0,
    surveys: 0,
  };

  function chartedShare() {
    return state.charted / state.total;
  }

  function checkEnd() {
    if (state.won || state.lost) return 0;
    if (state.fuel <= 0) {
      state.lost = true;
      state.lostReason = 'Out of fuel — the fleet drifts, cold and silent, between the stars.';
      log.add(state.day, 'FUEL EXHAUSTED. The fleet is stranded.', 'bad');
      return EVENT_LOST;
    }
    if (state.supplies <= 0) {
      state.lost = true;
      state.lostReason = 'Supplies ran out — the crew cannot go on. The expedition is abandoned.';
      log.add(state.day, 'SUPPLIES EXHAUSTED. The expedition is over.', 'bad');
      return EVENT_LOST;
    }
    return 0;
  }

  function reset() {
    const fresh = createGalaxy(random);
    galaxy = fresh;
    state.galaxy = fresh;
    state.total = fresh.systems.filter((s) => !s.colony).length;
    state.current = 0;
    state.selected = 0;
    state.fuel = START.fuel;
    state.supplies = START.supplies;
    state.credits = START.credits;
    state.reputation = START.reputation;
    state.day = START.day;
    state.clues = 0;
    state.charted = 0;
    state.won = false;
    state.lost = false;
    state.lostReason = '';
    state.pendingEvent = null;
    state.jumpAnim = null;
    state.zoomed = false;
    state.jumps = 0;
    state.surveys = 0;
    log.entries.length = 0;
    const home = fresh.systems[0];
    home.visited = true;
    home.surveyed = true;
    state.charted = 1;
    log.add(1, `Expedition launched from home system ${home.name}. Chart the galaxy. Find the Lost Colony.`, 'good');
  }

  /** Start a jump to a neighbouring system. Returns false when the jump is not allowed. */
  function jumpTo(id) {
    if (state.pendingEvent || state.jumpAnim || state.won || state.lost) return false;
    if (id === state.current) return false;
    const target = galaxy.systems[id];
    if (!target || target.hidden) return false;
    if (!galaxy.neighbors(state.current).includes(id)) return false;
    const cost = jumpFuel(galaxy.systems[state.current], target);
    if (state.fuel < cost) return false;
    state.fuel -= cost;
    state.supplies = Math.max(0, state.supplies - JUMP.supplyPerJump);
    state.day += 1;
    state.jumps += 1;
    state.jumpAnim = { from: state.current, to: id, t: 0 };
    state.selected = id;
    log.add(state.day, `Jump plotted: ${galaxy.systems[state.current].name} → ${target.name} (fuel -${cost}, supplies -1).`);
    return true;
  }

  /** Finish a jump animation: arrive, mark visited, roll the arrival event. */
  function arrive() {
    const anim = state.jumpAnim;
    state.jumpAnim = null;
    state.current = anim.to;
    const system = galaxy.systems[anim.to];
    system.visited = true;
    log.add(state.day, `Arrived at ${system.name} — a ${system.star}.`);
    const event = rollArrivalEvent(random, system, state);
    if (event) {
      state.pendingEvent = { ...event, systemId: anim.to };
      log.add(state.day, `EVENT: ${event.def.title}`, 'warn');
      return EVENT_ARRIVED;
    }
    return checkEnd() | EVENT_ARRIVED;
  }

  /** Resolve the pending event's choice `index`. Returns the log lines the choice produced. */
  function chooseEvent(index) {
    const pending = state.pendingEvent;
    if (!pending) return 0;
    const choice = pending.def.choices[index];
    if (!choice) return 0;
    const lines = choice.effect(state);
    for (const line of lines) log.add(state.day, line, 'good');
    const wasClue = pending.kind === 'clue';
    state.pendingEvent = null;
    let flags = EVENT_CHOICE;
    if (wasClue && state.clues >= 3) {
      galaxy.revealColony();
      log.add(state.day, 'ALL THREE CLUES FOUND — the Lost Colony is marked on the chart!', 'good');
      flags |= EVENT_COLONY;
    }
    flags |= checkEnd();
    return flags;
  }

  /** Survey the current system: chart it, learn its planets, earn credits. */  function survey() {
    if (state.pendingEvent || state.jumpAnim || state.won || state.lost) return 0;
    const system = galaxy.systems[state.current];
    if (system.surveyed) return 0;
    system.surveyed = true;
    state.charted += 1;
    state.surveys += 1;
    const pay = SURVEY.bonusForFirst + system.planets.length * SURVEY.creditsPerPlanet;
    state.credits += pay;
    const planetText = system.planets.length
      ? system.planets.map((p) => p.name + ' (' + p.type + ')').join(', ')
      : 'no planets';
    log.add(state.day, `Surveyed ${system.name}: ${planetText}. Survey data sold: +${pay} credits.`, 'good');
    let flags = EVENT_SURVEY;
    if (system.colony) {
      state.won = true;
      log.add(state.day, 'THE LOST COLONY IS FOUND. Haven endures — the expedition is a triumph.', 'good');
      flags |= EVENT_WIN;
    } else if (chartedShare() >= GALAXY.chartWinShare) {
      state.won = true;
      log.add(state.day, `Galaxy ${Math.round(chartedShare() * 100)}% charted. The expedition is a triumph.`, 'good');
      flags |= EVENT_WIN;
    }
    return flags;
  }

  /** Whether any neighbouring jump is affordable right now. */
  function canJumpAnywhere() {
    return anyJumpAffordable(state);
  }

  /**
   * Emergency refuel, for when the fleet cannot afford any jump: summon a fuel tanker
   * for 20 credits (+25 fuel), or, with too few credits, the expedition ends stranded.
   * Only available when no jump is affordable.
   */
  function emergencyRefuel() {
    if (state.pendingEvent || state.jumpAnim || state.won || state.lost) return 0;
    if (canJumpAnywhere()) return 0;
    if (state.credits >= 20) {
      state.credits -= 20;
      state.fuel = Math.min(state.fuelMax, state.fuel + 25);
      log.add(state.day, 'Emergency tanker summoned: -20 credits, fuel +25. The expedition continues.', 'warn');
      return 0;
    }
    state.lost = true;
    state.lostReason = 'Out of fuel and out of credits — no tanker will come. The fleet drifts, cold and silent.';
    log.add(state.day, 'NO FUEL, NO CREDITS. The fleet is stranded.', 'bad');
    return EVENT_LOST;
  }

  function step(dt) {
    let events = 0;
    if (state.jumpAnim) {
      state.jumpAnim.t += dt / JUMP.duration;
      if (state.jumpAnim.t >= 1) events |= arrive();
    }
    return events;
  }

  reset();
  return {
    state,
    reset,
    jumpTo,
    chooseEvent,
    survey,
    emergencyRefuel,
    canJumpAnywhere,
    step,
    jumpFuel,
    chartedShare,
    neighbors: (id) => galaxy.neighbors(id),
  };
}

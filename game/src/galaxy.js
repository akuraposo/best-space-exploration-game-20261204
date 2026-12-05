// The galaxy: star systems placed by the seeded RNG, jump lanes between neighbours, planets
// per system, and the Lost Colony story thread. No drawing and no browser in here — pure data
// plus the geometry the renderer and the fleet logic need.
import { GALAXY, MAP, PLANET_TYPES, STAR_TYPES, SYSTEM_NAMES } from './config.js';
import { pick, shuffle } from './random.js';

function distance(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/** Prim's algorithm: a minimum spanning tree so every system is reachable. */
function spanningTree(systems) {
  const lanes = [];
  const connected = new Set([0]);
  while (connected.size < systems.length) {
    let best = null;
    let bestDist = Infinity;
    for (const i of connected) {
      for (let j = 0; j < systems.length; j += 1) {
        if (connected.has(j)) continue;
        const d = distance(systems[i], systems[j]);
        if (d < bestDist) {
          bestDist = d;
          best = [i, j];
        }
      }
    }
    lanes.push(best);
    connected.add(best[1]);
  }
  return lanes;
}

function laneKey(a, b) {
  return a < b ? `${a}-${b}` : `${b}-${a}`;
}

export function createGalaxy(random) {
  const systems = [];
  const names = shuffle(random, SYSTEM_NAMES);
  let guard = 0;
  while (systems.length < GALAXY.systems && guard < 4000) {
    guard += 1;
    const x = MAP.x + 44 + random() * (MAP.width - 88);
    const y = MAP.y + 40 + random() * (MAP.height - 80);
    if (systems.every((s) => distance(s, { x, y }) >= GALAXY.minSeparation)) {
      systems.push({ x, y });
    }
  }
  // Extremely unlikely fallback: relax the separation rather than ship a short galaxy.
  while (systems.length < GALAXY.systems) {
    systems.push({
      x: MAP.x + 44 + random() * (MAP.width - 88),
      y: MAP.y + 40 + random() * (MAP.height - 80),
    });
  }

  const lanes = spanningTree(systems);
  const laneSet = new Set(lanes.map(([a, b]) => laneKey(a, b)));
  // A few extra lanes so the map offers real route choices, not a single tree.
  const extra = Math.floor(GALAXY.systems / 3);
  for (let n = 0; n < extra; n += 1) {
    const i = Math.floor(random() * systems.length);
    const near = systems
      .map((s, j) => ({ j, d: distance(systems[i], s) }))
      .filter((o) => o.j !== i && !laneSet.has(laneKey(i, o.j)))
      .sort((a, b) => a.d - b.d)[1];
    if (near) {
      lanes.push([i, near.j]);
      laneSet.add(laneKey(i, near.j));
    }
  }

  const built = systems.map((pos, index) => {
    const star = pick(random, STAR_TYPES);
    const planetCount = index === 0 ? 2 : Math.floor(random() * 4); // home system always has planets
    const planets = [];
    for (let p = 0; p < planetCount; p += 1) {
      const type = pick(random, PLANET_TYPES);
      planets.push({
        name: `${names[index]} ${['I', 'II', 'III', 'IV'][p]}`,
        type: type.name,
        color: type.color,
        ring: type.ring,
        orbit: 26 + p * 22 + random() * 8,
        angle: random() * Math.PI * 2,
        size: 4 + random() * 5,
        gasGiant: type.name === 'gas giant',
      });
    }
    return {
      id: index,
      name: names[index],
      x: pos.x,
      y: pos.y,
      star: star.name,
      color: star.color,
      glow: star.glow,
      radius: 7 + random() * 5,
      planets,
      surveyed: false,
      clue: false,
      colony: false,
      visited: false,
      event: null, // the event waiting here, rolled on arrival
    };
  });

  // The Lost Colony thread: three systems hide a clue each. Finding all three reveals the colony.
  const clueIds = shuffle(random, built.map((s) => s.id).filter((id) => id !== 0)).slice(0, GALAXY.clueSystems);
  for (const id of clueIds) built[id].clue = true;

  // The colony system itself: far corner of the map, hidden until the clues are found.
  const colony = {
    id: built.length,
    name: 'The Lost Colony',
    x: MAP.x + MAP.width - 56,
    y: MAP.y + MAP.height - 52,
    star: 'pale green star',
    color: '#b8ffce',
    glow: '#4dff88',
    radius: 11,
    planets: [
      { name: 'Haven I', type: 'ocean world', color: '#4fa8e8', ring: false, orbit: 30, angle: 0.6, size: 7, gasGiant: false },
      { name: 'Haven II', type: 'jungle world', color: '#5ec98a', ring: false, orbit: 54, angle: 2.4, size: 8, gasGiant: false },
    ],
    surveyed: false,
    clue: false,
    colony: true,
    visited: false,
    event: null,
    hidden: true,
  };
  built.push(colony);
  // One lane into the colony, from its nearest visible neighbour, added when it is revealed.
  let nearest = 0;
  let nearestDist = Infinity;
  for (let i = 0; i < built.length - 1; i += 1) {
    const d = distance(built[i], colony);
    if (d < nearestDist) {
      nearestDist = d;
      nearest = i;
    }
  }

  return {
    systems: built,
    lanes,
    colonyId: colony.id,
    colonyLane: [nearest, colony.id],
    clueIds,
    neighbors(id) {
      const out = [];
      for (const [a, b] of this.lanes) {
        if (a === id) out.push(b);
        else if (b === id) out.push(a);
      }
      return out;
    },
    revealColony() {
      const colonySystem = built[colony.id];
      if (!colonySystem.hidden) return false;
      colonySystem.hidden = false;
      lanes.push([nearest, colony.id]);
      return true;
    },
  };
}

// Every tuning number and colour in one place. The playfield is a fixed 1280x720 logical
// area; the renderer scales it to the window, so no rule below depends on the screen size.
// Layout: top HUD bar (0..64), galaxy map on the left (0..896), captain's log panel on the
// right (896..1280). The map area for systems is x 48..848, y 96..688.
export const FIELD = { width: 1280, height: 720 };

export const MAP = { x: 16, y: 76, width: 864, height: 628 };
export const LOG = { x: 896, y: 76, width: 368, height: 628 };
export const HUD = { height: 64 };

export const STEP = 1 / 60;

/** Fleet resources at the start of an expedition. */
export const START = {
  fuel: 88,
  fuelMax: 100,
  supplies: 26,
  suppliesMax: 40,
  credits: 45,
  reputation: 0,
  day: 1,
};

/** How many systems the galaxy holds, and how many must be charted for the colony clue chain. */
export const GALAXY = {
  systems: 14,
  minSeparation: 118,
  clueSystems: 3,
  /** Charting this share of systems also completes the expedition (besides the Lost Colony). */
  chartWinShare: 0.8,
};

/** Fuel a jump costs: a base price plus distance. Supplies fall by one per jump. */
export const JUMP = { baseFuel: 3, fuelPerPx: 1 / 48, supplyPerJump: 1, duration: 0.7 };

/** Surveying a system charts it and pays survey credits per planet. */
export const SURVEY = { creditsPerPlanet: 9, bonusForFirst: 6 };

export const PALETTE = {
  backdrop: '#05070f',
  nebulaA: '#1b2a55',
  nebulaB: '#3d1e4d',
  nebulaC: '#0e3a3a',
  hud: '#0b1020',
  hudLine: '#26314f',
  panel: '#0a0f1e',
  panelLine: '#2a3552',
  text: '#e8edf7',
  muted: '#93a0bd',
  dim: '#5d6b8c',
  fuel: '#ffb454',
  supplies: '#7ddc8a',
  credits: '#ffd94d',
  charted: '#6ec6ff',
  accent: '#8fd0ff',
  danger: '#ff6b5e',
  good: '#7ddc8a',
  lane: '#3a4a72',
  laneUsed: '#5f7fc9',
  select: '#ffd94d',
  ship: '#e8edf7',
  shipAccent: '#ff8a5c',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

export const BEST_KEY = 'starward-armada.best';

/** Original system names, invented for this game. */
export const SYSTEM_NAMES = [
  'Veyla', 'Kestrel Reach', 'Thorne', 'Aldara', 'Nerys', 'Corvin', 'Ilyra',
  'Draak', 'Solenne', 'Pell', 'Rho Varis', 'Ostryn', 'Fenris', 'Calyx',
];

/** Star colours by spectral flavour, with a display name for the log. */
export const STAR_TYPES = [
  { name: 'blue giant', color: '#9fc4ff', glow: '#5b8cff' },
  { name: 'white star', color: '#f2f6ff', glow: '#cfe0ff' },
  { name: 'yellow star', color: '#ffe9a8', glow: '#ffcf5e' },
  { name: 'orange dwarf', color: '#ffb37a', glow: '#ff8a3d' },
  { name: 'red giant', color: '#ff9d8a', glow: '#ff5e4d' },
  { name: 'violet star', color: '#d9b8ff', glow: '#a678ff' },
];

/** Planet flavours: name fragment, colour, and what a survey of it is worth. */
export const PLANET_TYPES = [
  { name: 'ocean world', color: '#4fa8e8', ring: false },
  { name: 'rocky world', color: '#b08a6a', ring: false },
  { name: 'desert world', color: '#e0b25e', ring: false },
  { name: 'ice world', color: '#cfe8f2', ring: false },
  { name: 'gas giant', color: '#d8a06a', ring: true },
  { name: 'jungle world', color: '#5ec98a', ring: false },
  { name: 'volcanic world', color: '#e86a4a', ring: false },
  { name: 'barren rock', color: '#8a8f9a', ring: false },
];

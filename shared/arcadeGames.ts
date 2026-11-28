export const CROSSY_COLS = 9;

export type CrossyLaneKind = 'grass' | 'road' | 'river' | 'rail' | 'finish';

export interface CrossyLaneSpec {
  row: number;
  kind: CrossyLaneKind;
  dir: 1 | -1;
  speed: number; // columns per second
  itemWidth: number; // in grid columns (e.g. 1.35 car, 2.2 truck, 2.5 log, 8.5 train)
  offsets: number[]; // base offsets in wrapped cycle [0, cycleLength)
  cycleLength: number;
  trees: number[]; // blocked column indices for 'grass'
  variant: 'sedan' | 'truck' | 'taxi' | 'log' | 'lily' | 'train' | 'meadow';
}

export interface CrossyCourseSpec {
  seed: number;
  totalRows: number;
  lanes: CrossyLaneSpec[];
  coins: Array<{ x: number; y: number }>;
}

function mulberry32(seed: number) {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

export function generateCrossyCourse(seed: number, totalRows = 24): CrossyCourseSpec {
  const rand = mulberry32(seed);
  const lanes: CrossyLaneSpec[] = [];
  const coins: Array<{ x: number; y: number }> = [];

  lanes.push({
    row: 0,
    kind: 'grass',
    dir: 1,
    speed: 0,
    itemWidth: 0,
    offsets: [],
    cycleLength: 12,
    trees: [],
    variant: 'meadow',
  });

  let row = 1;
  let lastZone: CrossyLaneKind = 'grass';

  while (row < totalRows) {
    const remaining = totalRows - row;
    const roll = rand();

    if (remaining <= 2) {
      // Safe grassy approach or final road before finish
      if (remaining === 2 && lastZone === 'grass') {
        lanes.push(buildRoadLane(row, rand, 0));
      } else {
        lanes.push(buildGrassLane(row, rand, coins));
      }
      row += 1;
      continue;
    }

    if (lastZone === 'grass') {
      if (roll < 0.56) {
        const stretch = Math.min(remaining - 1, 2 + Math.floor(rand() * 2));
        for (let k = 0; k < stretch; k++) {
          lanes.push(buildRoadLane(row, rand, k));
          row += 1;
        }
        lastZone = 'road';
      } else if (roll < 0.88) {
        const stretch = Math.min(remaining - 1, 2 + Math.floor(rand() * 2));
        for (let k = 0; k < stretch; k++) {
          lanes.push(buildRiverLane(row, rand, k));
          row += 1;
        }
        lastZone = 'river';
      } else {
        lanes.push(buildRailLane(row, rand));
        row += 1;
        lastZone = 'rail';
      }
    } else {
      // Always insert 1-2 grass lanes between hazard stretches so players can catch breath and line up
      const grassCount = Math.min(remaining - 1, rand() < 0.45 ? 2 : 1);
      for (let g = 0; g < grassCount; g++) {
        lanes.push(buildGrassLane(row, rand, coins));
        row += 1;
      }
      lastZone = 'grass';
    }
  }

  lanes.push({
    row: totalRows,
    kind: 'finish',
    dir: 1,
    speed: 0,
    itemWidth: 0,
    offsets: [],
    cycleLength: 12,
    trees: [],
    variant: 'meadow',
  });

  return { seed, totalRows, lanes, coins: coins.slice(0, 8) };
}

function buildGrassLane(
  row: number,
  rand: () => number,
  coins: Array<{ x: number; y: number }>
): CrossyLaneSpec {
  const trees: number[] = [];
  // Keep columns 2..6 mostly clear or at most 2 scattered trees, always >= 6 open tiles
  const candidates = [0, 1, 2, 3, 4, 5, 6, 7, 8];
  const treeCount = 1 + Math.floor(rand() * 3);
  for (let i = 0; i < treeCount; i++) {
    const pick = candidates[Math.floor(rand() * candidates.length)];
    if (!trees.includes(pick) && !(pick === 4 && trees.includes(3) && trees.includes(5))) {
      trees.push(pick);
    }
  }
  // Ensure center path (3,4,5) isn't completely blocked
  if (trees.includes(3) && trees.includes(4) && trees.includes(5)) {
    const idx = trees.indexOf(4);
    if (idx !== -1) trees.splice(idx, 1);
  }

  if (row > 2 && coins.length < 8 && rand() < 0.65) {
    const openCols = candidates.filter((c) => !trees.includes(c));
    if (openCols.length > 0) {
      const cx = openCols[Math.floor(rand() * openCols.length)];
      coins.push({ x: cx, y: row });
    }
  }

  return {
    row,
    kind: 'grass',
    dir: 1,
    speed: 0,
    itemWidth: 0,
    offsets: [],
    cycleLength: 12,
    trees,
    variant: 'meadow',
  };
}

function buildRoadLane(row: number, rand: () => number, indexInStretch: number): CrossyLaneSpec {
  const dir: 1 | -1 = (indexInStretch + Math.floor(rand() * 2)) % 2 === 0 ? 1 : -1;
  const isTruck = rand() < 0.34;
  const variant = isTruck ? 'truck' : rand() < 0.45 ? 'taxi' : 'sedan';
  const itemWidth = isTruck ? 2.15 : 1.3;
  const speed = isTruck ? 1.35 + rand() * 0.75 : 1.85 + rand() * 1.15;
  const cycleLength = 13;
  const count = isTruck ? 2 : rand() < 0.5 ? 2 : 3;
  const step = cycleLength / count;
  const phase = rand() * step;
  const offsets = Array.from({ length: count }, (_, i) => Number((phase + i * step).toFixed(2)));

  return {
    row,
    kind: 'road',
    dir,
    speed: Number(speed.toFixed(2)),
    itemWidth,
    offsets,
    cycleLength,
    trees: [],
    variant,
  };
}

function buildRiverLane(row: number, rand: () => number, indexInStretch: number): CrossyLaneSpec {
  const dir: 1 | -1 = indexInStretch % 2 === 0 ? 1 : -1;
  const itemWidth = 2.4 + (rand() < 0.45 ? 0.5 : 0);
  const speed = 1.15 + rand() * 0.85;
  const cycleLength = 12;
  const count = 3;
  const step = cycleLength / count;
  const phase = rand() * step;
  const offsets = Array.from({ length: count }, (_, i) => Number((phase + i * step).toFixed(2)));

  return {
    row,
    kind: 'river',
    dir,
    speed: Number(speed.toFixed(2)),
    itemWidth,
    offsets,
    cycleLength,
    trees: [],
    variant: 'log',
  };
}

function buildRailLane(row: number, rand: () => number): CrossyLaneSpec {
  const dir: 1 | -1 = rand() < 0.5 ? 1 : -1;
  const cycleLength = 26;
  const offsets = [Number((4 + rand() * 6).toFixed(2))];
  return {
    row,
    kind: 'rail',
    dir,
    speed: 6.8,
    itemWidth: 8.5,
    offsets,
    cycleLength,
    trees: [],
    variant: 'train',
  };
}

export interface CrossyInterval {
  start: number;
  end: number;
}

export function getCrossyLaneItems(lane: CrossyLaneSpec, elapsedSec: number): CrossyInterval[] {
  if (lane.kind === 'grass' || lane.kind === 'finish') return [];
  const items: CrossyInterval[] = [];
  const cycle = lane.cycleLength;
  const shift = lane.dir * lane.speed * elapsedSec;

  for (const base of lane.offsets) {
    // Wrap into [-itemWidth, cycle - itemWidth]
    let pos = (((base + shift) % cycle) + cycle) % cycle;
    pos -= lane.itemWidth;
    if (pos + lane.itemWidth > -0.5 && pos < CROSSY_COLS + 0.5) {
      items.push({ start: pos, end: pos + lane.itemWidth });
    }
    const wrapped = pos + cycle;
    if (wrapped < CROSSY_COLS + 0.5 && wrapped + lane.itemWidth > -0.5) {
      items.push({ start: wrapped, end: wrapped + lane.itemWidth });
    }
  }
  return items;
}

export function isRailWarningActive(lane: CrossyLaneSpec, elapsedSec: number): boolean {
  if (lane.kind !== 'rail') return false;
  // Look ahead 1.1s: if a train will cover the screen soon, flash red lights!
  const soonItems = getCrossyLaneItems(lane, elapsedSec + 1.1);
  const nowItems = getCrossyLaneItems(lane, elapsedSec);
  return soonItems.length > 0 || nowItems.length > 0;
}

// --- Pocket Mini Golf (5 Deterministic Portrait Courses) ---

export const GOLF_WIDTH = 360;
export const GOLF_HEIGHT = 540;
export const GOLF_BALL_RADIUS = 8;
export const GOLF_CUP_RADIUS = 14;
export const GOLF_MAX_STROKES = 8;

export interface GolfRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface GolfBoostPad extends GolfRect {
  vx: number;
  vy: number;
}

export interface GolfBumper {
  x: number;
  y: number;
  r: number;
}

export interface GolfCourseSpec {
  id: number;
  name: string;
  par: number;
  tee: { x: number; y: number };
  cup: { x: number; y: number };
  walls: GolfRect[];
  sandTraps: GolfRect[];
  waterHazards: GolfRect[];
  bumpers: GolfBumper[];
  boostPads: GolfBoostPad[];
}

const BORDER = 16;

export const MINI_GOLF_COURSES: GolfCourseSpec[] = [
  {
    id: 1,
    name: 'Hole 1 · Cedar Bend',
    par: 2,
    tee: { x: 96, y: 456 },
    cup: { x: 266, y: 96 },
    walls: [
      { x: 0, y: 0, w: GOLF_WIDTH, h: BORDER },
      { x: 0, y: GOLF_HEIGHT - BORDER, w: GOLF_WIDTH, h: BORDER },
      { x: 0, y: 0, w: BORDER, h: GOLF_HEIGHT },
      { x: GOLF_WIDTH - BORDER, y: 0, w: BORDER, h: GOLF_HEIGHT },
      // Inner dogleg barrier forcing crisp bank or curve around the corner
      { x: 168, y: 204, w: 176, h: 28 },
      { x: 168, y: 204, w: 28, h: 175 },
    ],
    sandTraps: [{ x: 32, y: 36, w: 86, h: 64 }],
    waterHazards: [],
    bumpers: [{ x: 266, y: 162, r: 14 }],
    boostPads: [],
  },
  {
    id: 2,
    name: 'Hole 2 · Lagoon Bridge',
    par: 3,
    tee: { x: 180, y: 468 },
    cup: { x: 180, y: 86 },
    walls: [
      { x: 0, y: 0, w: GOLF_WIDTH, h: BORDER },
      { x: 0, y: GOLF_HEIGHT - BORDER, w: GOLF_WIDTH, h: BORDER },
      { x: 0, y: 0, w: BORDER, h: GOLF_HEIGHT },
      { x: GOLF_WIDTH - BORDER, y: 0, w: BORDER, h: GOLF_HEIGHT },
      // Angled/offset guide rails around the bridge
      { x: 108, y: 240, w: 20, h: 92 },
      { x: 232, y: 240, w: 20, h: 92 },
    ],
    sandTraps: [{ x: 40, y: 52, w: 72, h: 72 }],
    waterHazards: [
      { x: 16, y: 236, w: 92, h: 100 },
      { x: 252, y: 236, w: 92, h: 100 },
    ],
    bumpers: [
      { x: 112, y: 150, r: 16 },
      { x: 248, y: 150, r: 16 },
    ],
    boostPads: [{ x: 160, y: 265, w: 40, h: 48, vx: 0, vy: -7.5 }],
  },
  {
    id: 3,
    name: 'Hole 3 · Twin Dunes',
    par: 3,
    tee: { x: 76, y: 466 },
    cup: { x: 278, y: 92 },
    walls: [
      { x: 0, y: 0, w: GOLF_WIDTH, h: BORDER },
      { x: 0, y: GOLF_HEIGHT - BORDER, w: GOLF_WIDTH, h: BORDER },
      { x: 0, y: 0, w: BORDER, h: GOLF_HEIGHT },
      { x: GOLF_WIDTH - BORDER, y: 0, w: BORDER, h: GOLF_HEIGHT },
      { x: 152, y: 152, w: 26, h: 240 },
      { x: 178, y: 152, w: 88, h: 24 },
    ],
    sandTraps: [
      { x: 26, y: 185, w: 92, h: 76 },
      { x: 220, y: 280, w: 108, h: 82 },
    ],
    waterHazards: [{ x: 26, y: 36, w: 92, h: 86 }],
    bumpers: [{ x: 286, y: 215, r: 16 }],
    boostPads: [{ x: 26, y: 116, w: 54, h: 36, vx: 6.5, vy: -2.0 }],
  },
  {
    id: 4,
    name: 'Hole 4 · Pinball Terrace',
    par: 3,
    tee: { x: 180, y: 472 },
    cup: { x: 180, y: 84 },
    walls: [
      { x: 0, y: 0, w: GOLF_WIDTH, h: BORDER },
      { x: 0, y: GOLF_HEIGHT - BORDER, w: GOLF_WIDTH, h: BORDER },
      { x: 0, y: 0, w: BORDER, h: GOLF_HEIGHT },
      { x: GOLF_WIDTH - BORDER, y: 0, w: BORDER, h: GOLF_HEIGHT },
      { x: 64, y: 344, w: 68, h: 22 },
      { x: 228, y: 344, w: 68, h: 22 },
      { x: 102, y: 154, w: 46, h: 20 },
      { x: 212, y: 154, w: 46, h: 20 },
    ],
    sandTraps: [
      { x: 24, y: 42, w: 72, h: 72 },
      { x: 264, y: 42, w: 72, h: 72 },
    ],
    waterHazards: [],
    bumpers: [
      { x: 180, y: 280, r: 20 },
      { x: 106, y: 225, r: 18 },
      { x: 254, y: 225, r: 18 },
    ],
    boostPads: [{ x: 156, y: 382, w: 48, h: 40, vx: 0, vy: -8.0 }],
  },
  {
    id: 5,
    name: 'Hole 5 · Island Cup',
    par: 4,
    tee: { x: 72, y: 468 },
    cup: { x: 180, y: 98 },
    walls: [
      { x: 0, y: 0, w: GOLF_WIDTH, h: BORDER },
      { x: 0, y: GOLF_HEIGHT - BORDER, w: GOLF_WIDTH, h: BORDER },
      { x: 0, y: 0, w: BORDER, h: GOLF_HEIGHT },
      { x: GOLF_WIDTH - BORDER, y: 0, w: BORDER, h: GOLF_HEIGHT },
      { x: 16, y: 292, w: 220, h: 24 },
      { x: 124, y: 186, w: 220, h: 24 },
    ],
    sandTraps: [{ x: 258, y: 346, w: 78, h: 72 }],
    waterHazards: [
      { x: 22, y: 36, w: 76, h: 120 },
      { x: 262, y: 36, w: 76, h: 120 },
    ],
    bumpers: [
      { x: 276, y: 248, r: 16 },
      { x: 88, y: 238, r: 16 },
    ],
    boostPads: [{ x: 260, y: 446, w: 52, h: 38, vx: 0, vy: -7.8 }],
  },
];

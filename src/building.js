// Building definition: one office floor described as an ASCII grid.
// Each character is a 1 m × 1 m cell. To model a client's own premises,
// edit MAP, ZONES and FIXTURES (see README "Modelling a new building").
//
//  ,  outdoor ground      P  assembly point     #  wall
//  .  floor               X  final exit door    D  door (closed)   o  door (open)
//  T  desk / table        S  cabinet / storage  B  sofa
//  K  kitchen counter     V  cooker / fryer     R  server rack     L  lift doors

export const MAP = [
  `,,,,,,PPPPP,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,`,
  `,,,,,,PPPPP,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,`,
  `,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,`,
  `,,,#############################X##########,,,`,
  `,,,#.......S#.........S#......#...#.#.....#,,,`,
  `,,,#.......S#..........#.R..R.#...#.#....S#,,,`,
  `,,,#...TT...#...TTTT...#.R..R.#...#.#....S#,,,`,
  `,,,#........#...TTTT...#.R..R.#...#......S#,,,`,
  `,,,#........#...TTTT...#.R..R.#...#.......#,,,`,
  `,,,#BB......#..........#......#...#.......#,,,`,
  `,,,#........#..........#......#...#.......#,,,`,
  `,,,#####o#########D########D####D#####o####,,,`,
  `,,,X......................................#,,,`,
  `,,,#......................................#,,,`,
  `,,,#####o###########o#########o######..####,,,`,
  `,,,#....................SS#.......#.......#,,,`,
  `,,,#..TTTT..TTTT..TTTT....#......S#.......#,,,`,
  `,,,#..TTTT..TTTT..TTTT....#......K#.......#,,,`,
  `,,,#......................#......K#..TTT..#,,,`,
  `,,,#......................#......V#.......L,,,`,
  `,,,#..TTTT..TTTT..TTTT....o......K#.......L,,,`,
  `,,,#..TTTT..TTTT..TTTT....#..TT..K#.......#,,,`,
  `,,,#......................#......K#B......#,,,`,
  `,,,#..TTTT..TTTT..TTTT....#.......#B......#,,,`,
  `,,,#......................#.......#.......#,,,`,
  `,,,#SS....................#BB.....#......S#,,,`,
  `,,,###################################XX###,,,`,
  `,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,`,
  `,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,`,
  `,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,`,
];

export const W = MAP[0].length;
export const H = MAP.length;
export const CEIL = 3.0; // ceiling height (m)

// Per-character properties. fuel = how much there is to burn (0 = not combustible).
export const CELL = {
  ',': { name: 'outside', solid: false, fuel: 0, outdoor: true },
  'P': { name: 'assembly point', solid: false, fuel: 0, outdoor: true, assembly: true },
  '#': { name: 'wall', solid: true, wall: true, fuel: 0 },
  '.': { name: 'floor', solid: false, fuel: 0.35 },
  'X': { name: 'fire exit', solid: false, door: true, exit: true, fuel: 0.3 },
  'D': { name: 'door', solid: false, door: true, fuel: 0.6 },
  'o': { name: 'door', solid: false, door: true, fuel: 0.6, startOpen: true },
  'T': { name: 'desk', solid: true, fuel: 1.5, flameY: 0.78 },
  'S': { name: 'cabinet', solid: true, fuel: 1.7, flameY: 0.4 },
  'B': { name: 'sofa', solid: true, fuel: 2.2, flameY: 0.45 },
  'K': { name: 'counter', solid: true, fuel: 0.8, flameY: 0.93 },
  'V': { name: 'cooker', solid: true, fuel: 1.4, fireClass: 'F', flameY: 1.12 },
  'R': { name: 'server rack', solid: true, fuel: 1.1, fireClass: 'E', flameY: 0.6 },
  'L': { name: 'lift', solid: true, wall: true, fuel: 0, lift: true },
};

// Named areas. floor: carpet | tile | vinyl | concrete. fireClass overrides 'A'.
export const ZONES = [
  { id: 'manager', name: "Manager's office", r: [4, 4, 11, 10], floor: 'carpet' },
  { id: 'meeting', name: 'Meeting room', r: [13, 4, 22, 10], floor: 'carpet' },
  { id: 'server', name: 'Server room', r: [24, 4, 29, 10], floor: 'vinyl', fireClass: 'E' },
  { id: 'stair', name: 'North stair lobby', r: [31, 4, 33, 10], floor: 'concrete', fuelMul: 0.1 },
  { id: 'wc', name: 'Washrooms', r: [35, 4, 41, 10], floor: 'tile', fuelMul: 0.4 },
  { id: 'corridor', name: 'Main corridor', r: [4, 12, 41, 13], floor: 'vinyl' },
  { id: 'office', name: 'Open-plan office', r: [4, 15, 25, 25], floor: 'carpet' },
  { id: 'kitchen', name: 'Kitchen & break room', r: [27, 15, 33, 25], floor: 'tile' },
  { id: 'lobby', name: 'Reception lobby', r: [35, 14, 41, 25], floor: 'tile' },
];

// Wall-mounted safety equipment & signage. Each sits on a floor cell next to a wall.
export const FIXTURES = {
  callPoints: [[4, 13], [31, 12], [35, 16], [25, 19], [27, 23], [13, 9]],
  extinguishers: [
    { x: 14, y: 13, type: 'water' }, { x: 15, y: 13, type: 'co2' },
    { x: 35, y: 12, type: 'water' }, { x: 36, y: 12, type: 'foam' },
    { x: 29, y: 10, type: 'co2' },
    { x: 27, y: 16, type: 'wetchem' },
    { x: 4, y: 18, type: 'foam' }, { x: 25, y: 22, type: 'co2' },
    { x: 41, y: 23, type: 'powder' },
  ],
  // ceiling-hung "running man" signs; arrows are computed from the real exit routes
  exitSigns: [[8, 12], [18, 12], [27, 12], [37, 13], [15, 19], [30, 19], [38, 22], [8, 8], [32, 7]],
  // evacuation floor-plan posters
  plans: [[22, 12], [35, 24]],
  assemblyLabel: [8, 1],
};

export const idx = (x, y) => y * W + x;
export const inb = (x, y) => x >= 0 && y >= 0 && x < W && y < H;
export const ch = (x, y) => (inb(x, y) ? MAP[y][x] : '#');
export const cellDef = (x, y) => CELL[ch(x, y)] || CELL['#'];

export function zoneAt(x, y) {
  for (const z of ZONES) {
    const [x0, y0, x1, y1] = z.r;
    if (x >= x0 && x <= x1 && y >= y0 && y <= y1) return z;
  }
  return null;
}

// For a fixture on cell (x,y), find the wall it hangs on: returns unit vector pointing INTO the wall.
export function wallDir(x, y) {
  const dirs = [[0, -1], [-1, 0], [1, 0], [0, 1]];
  for (const [dx, dy] of dirs) if (cellDef(x + dx, y + dy).wall) return [dx, dy];
  return [0, -1];
}

export function validateMap() {
  const errs = [];
  MAP.forEach((r, i) => { if (r.length !== W) errs.push(`row ${i} has length ${r.length}, expected ${W}`); });
  for (const r of MAP) for (const c of r) if (!CELL[c]) errs.push(`unknown cell '${c}'`);
  return errs;
}

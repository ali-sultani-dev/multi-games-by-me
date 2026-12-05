// Ludo rules and board geometry. Shared by the server (rules) and the browser (drawing).

export type Color = "red" | "green" | "yellow" | "blue";

export const COLORS: Color[] = ["red", "green", "yellow", "blue"];

export const COLOR_HEX: Record<Color, string> = {
  red: "#ef4444",
  green: "#22c55e",
  yellow: "#facc15",
  blue: "#3b82f6",
};

// Colors used for 2, 3 and 4 players (2 players sit opposite each other).
export const COLORS_FOR_COUNT: Record<number, Color[]> = {
  2: ["red", "yellow"],
  3: ["red", "green", "yellow"],
  4: ["red", "green", "yellow", "blue"],
};

// A token's progress: -1 = in base, 0..50 = on the main track,
// 51..55 = in its own home column, 56 = finished.
export const BASE = -1;
export const LAST_TRACK = 50;
export const FINISH = 56;

export const START: Record<Color, number> = { red: 0, green: 13, yellow: 26, blue: 39 };

// Start squares and star squares: nobody can be captured here.
export const SAFE = new Set([0, 8, 13, 21, 26, 34, 39, 47]);
export const STARS = new Set([8, 21, 34, 47]);

type Cell = [row: number, col: number];

// The 52 squares of the main track on a 15x15 grid, clockwise from red's start.
export const TRACK: Cell[] = (() => {
  const t: Cell[] = [];
  for (let c = 1; c <= 5; c++) t.push([6, c]);
  for (let r = 5; r >= 0; r--) t.push([r, 6]);
  t.push([0, 7]);
  for (let r = 0; r <= 5; r++) t.push([r, 8]);
  for (let c = 9; c <= 14; c++) t.push([6, c]);
  t.push([7, 14]);
  for (let c = 14; c >= 9; c--) t.push([8, c]);
  for (let r = 9; r <= 14; r++) t.push([r, 8]);
  t.push([14, 7]);
  for (let r = 14; r >= 9; r--) t.push([r, 6]);
  for (let c = 5; c >= 0; c--) t.push([8, c]);
  t.push([7, 0]);
  t.push([6, 0]);
  return t;
})();

export const HOME_COLUMN: Record<Color, Cell[]> = {
  red: [1, 2, 3, 4, 5].map((c) => [7, c] as Cell),
  green: [1, 2, 3, 4, 5].map((r) => [r, 7] as Cell),
  yellow: [13, 12, 11, 10, 9].map((c) => [7, c] as Cell),
  blue: [13, 12, 11, 10, 9].map((r) => [r, 7] as Cell),
};

export const BASE_ORIGIN: Record<Color, Cell> = {
  red: [0, 0],
  green: [0, 9],
  yellow: [9, 9],
  blue: [9, 0],
};

export const BASE_SPOTS: [number, number][] = [
  [2, 2],
  [2, 4],
  [4, 2],
  [4, 4],
];

export function trackIndex(color: Color, progress: number): number | null {
  if (progress < 0 || progress > LAST_TRACK) return null;
  return (START[color] + progress) % 52;
}

/** Centre point of a token in board units (x = column, y = row), 0..15. */
export function tokenPoint(color: Color, progress: number, index: number): { x: number; y: number } {
  if (progress === BASE) {
    const [r0, c0] = BASE_ORIGIN[color];
    const [dy, dx] = BASE_SPOTS[index];
    return { x: c0 + dx, y: r0 + dy };
  }
  if (progress === FINISH) {
    const centre: Record<Color, { x: number; y: number }> = {
      red: { x: 6.75, y: 7.5 },
      green: { x: 7.5, y: 6.75 },
      yellow: { x: 8.25, y: 7.5 },
      blue: { x: 7.5, y: 8.25 },
    };
    return centre[color];
  }
  const [r, c] =
    progress <= LAST_TRACK ? TRACK[trackIndex(color, progress)!] : HOME_COLUMN[color][progress - LAST_TRACK - 1];
  return { x: c + 0.5, y: r + 0.5 };
}

export function canMove(progress: number, dice: number): boolean {
  if (progress === FINISH) return false;
  if (progress === BASE) return dice === 6;
  return progress + dice <= FINISH;
}

export function movableTokens(tokens: number[], dice: number): number[] {
  return tokens.map((p, i) => (canMove(p, dice) ? i : -1)).filter((i) => i >= 0);
}

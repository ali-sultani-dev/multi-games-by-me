"use client";

import { useEffect, useRef, useState } from "react";

import {
  BASE_ORIGIN,
  BASE_SPOTS,
  COLORS,
  COLOR_HEX,
  HOME_COLUMN,
  START,
  STARS,
  TRACK,
  tokenPoint,
  type Color,
} from "@/lib/ludo";

type Props = {
  tokens: Partial<Record<Color, number[]>>;
  activeColors: Color[];
  movable: number[]; // token indexes the current user may tap
  myColor: Color | null;
  turnColor: Color | null;
  names?: Partial<Record<Color, string>>;
  onTap: (color: Color, token: number) => void;
};

const DARK: Record<Color, string> = {
  red: "#991b1b",
  green: "#166534",
  yellow: "#a16207",
  blue: "#1e40af",
};

// Map-pin pawn: tip at (0, 0), round head above it.
const PIN_PATH =
  "M 0 0 C -0.13 -0.17, -0.36 -0.34, -0.36 -0.58 A 0.36 0.36 0 1 1 0.36 -0.58 C 0.36 -0.34, 0.13 -0.17, 0 0 Z";

// Small chevron pointing right, centred on (0, 0). Rotated to show travel direction.
const CHEVRON = "M -0.1 -0.17 L 0.09 0 L -0.1 0.17";

function angle(from: [number, number], to: [number, number]) {
  return (Math.atan2(to[0] - from[0], to[1] - from[1]) * 180) / Math.PI;
}

// Square where each colour leaves the main track into its home lane.
const TURN_IN: Record<Color, number> = { red: 50, green: 11, yellow: 24, blue: 37 };
const TURN_IN_SQUARES = new Set(Object.values(TURN_IN));


const LIGHT: Record<Color, string> = {
  red: "#fecaca",
  green: "#bbf7d0",
  yellow: "#fef08a",
  blue: "#bfdbfe",
};

// How long each hop from one square to the next takes.
export const STEP_MS = 170;

type Tokens = Partial<Record<Color, number[]>>;

/**
 * The positions we draw lag behind the real ones so pins can hop square by square.
 * Forward moves advance one square per tick. A pin sent back to base waits until
 * every forward hop has finished (so the attacker lands first), then jumps home.
 */
function useSteppedTokens(target: Tokens) {
  const [shown, setShown] = useState<Tokens>(target);
  const targetRef = useRef(target);
  targetRef.current = target;

  useEffect(() => {
    const tick = () => {
      setShown((cur) => {
        const t = targetRef.current;
        let forward = false;
        const next: Tokens = {};
        for (const c of Object.keys(t) as Color[]) {
          const want = t[c]!;
          const have = cur[c];
          if (!have || have.length !== want.length) {
            next[c] = [...want];
            continue;
          }
          next[c] = have.map((h, i) => {
            const w = want[i];
            if (w > h) {
              forward = true;
              return h === -1 ? 0 : h + 1;
            }
            return h;
          });
        }
        // No hops left: now apply anything that went backwards (captures, a new game).
        if (!forward) {
          for (const c of Object.keys(t) as Color[]) next[c] = [...t[c]!];
        }
        const same = JSON.stringify(next) === JSON.stringify(cur);
        return same ? cur : next;
      });
    };
    const id = setInterval(tick, STEP_MS);
    return () => clearInterval(id);
  }, []);

  // Which pins are mid-hop right now.
  const stepping = new Set<string>();
  for (const c of Object.keys(target) as Color[]) {
    target[c]!.forEach((w, i) => {
      const h = shown[c]?.[i];
      if (h !== undefined && w > h) stepping.add(`${c}${i}`);
    });
  }
  return { shown, stepping };
}

export default function Board({ tokens: realTokens, activeColors, movable, myColor, turnColor, names = {}, onTap }: Props) {
  const { shown: tokens, stepping } = useSteppedTokens(realTokens);

  // Work out where each token sits, then spread out tokens sharing a square.
  type Piece = { color: Color; index: number; x: number; y: number; progress: number };
  const pieces: Piece[] = [];
  for (const color of activeColors) {
    (tokens[color] ?? []).forEach((progress, index) => {
      const p = tokenPoint(color, progress, index);
      pieces.push({ color, index, progress, ...p });
    });
  }
  const groups = new Map<string, Piece[]>();
  for (const p of pieces) {
    const key = `${p.x.toFixed(2)},${p.y.toFixed(2)}`;
    groups.set(key, [...(groups.get(key) ?? []), p]);
  }
  const OFFSETS = [
    [-0.18, -0.18],
    [0.18, 0.18],
    [0.18, -0.18],
    [-0.18, 0.18],
  ];
  const placed = pieces.map((p) => {
    const group = groups.get(`${p.x.toFixed(2)},${p.y.toFixed(2)}`)!;
    const n = group.length;
    const k = group.indexOf(p);
    const finished = p.progress === 56;
    const scale = finished ? 0.55 : n > 1 ? 0.85 : 1.2;
    const [dx, dy] = n > 1 ? OFFSETS[k % 4] : [0, 0];
    return { ...p, x: p.x + dx * (finished ? 0.8 : 1), y: p.y + dy * (finished ? 0.8 : 1), scale };
  });

  const startCells = new Map(COLORS.map((c) => [START[c], c]));

  return (
    <svg className="board" viewBox="-0.25 -0.55 15.5 15.8" overflow="visible" role="img" aria-label="Ludo board">
      <defs>
        <linearGradient id="pinSilver" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="55%" stopColor="#cbd5e1" />
          <stop offset="100%" stopColor="#64748b" />
        </linearGradient>
      </defs>
      <rect x={-0.25} y={-0.55} width={15.5} height={15.8} rx={0.5} fill="#ffffff" />

      {/* Bases */}
      {COLORS.map((c) => {
        const [r, col] = BASE_ORIGIN[c];
        const on = activeColors.includes(c);
        return (
          <g key={c} opacity={on ? 1 : 0.35}>
            <rect x={col} y={r} width={6} height={6} rx={0.35} fill={COLOR_HEX[c]} />
            <rect x={col + 0.9} y={r + 0.9} width={4.2} height={4.2} rx={0.5} fill="#fff" />
            {BASE_SPOTS.map(([dy, dx], i) => (
              <circle key={i} cx={col + dx} cy={r + dy} r={0.55} fill={LIGHT[c]} stroke={COLOR_HEX[c]} strokeWidth={0.08} />
            ))}
            {names[c] && (
              <text
                x={col + 3}
                y={r < 6 ? r + 0.62 : r + 5.68}
                textAnchor="middle"
                fontSize={0.5}
                fontWeight={800}
                fill={c === "yellow" ? "#713f12" : "#fff"}
                style={{ letterSpacing: "0.02px" }}
              >
                {names[c]!.length > 14 ? names[c]!.slice(0, 13) + "…" : names[c]}
                {c === myColor ? " (you)" : ""}
              </text>
            )}
          </g>
        );
      })}

      {/* Main track */}
      {TRACK.map(([r, c], i) => {
        const startColor = startCells.get(i);
        return (
          <g key={i}>
            <rect
              x={c}
              y={r}
              width={1}
              height={1}
              fill={startColor ? COLOR_HEX[startColor] : "#fff"}
              stroke="#cbd5e1"
              strokeWidth={0.04}
            />
            {!STARS.has(i) && !startColor && !TURN_IN_SQUARES.has(i) && (
              <path
                d={CHEVRON}
                transform={`translate(${c + 0.5} ${r + 0.5}) rotate(${angle([r, c], TRACK[(i + 1) % 52])})`}
                fill="none"
                stroke="#64748b"
                strokeOpacity={0.3}
                strokeWidth={0.07}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            )}
            {STARS.has(i) && (
              <text x={c + 0.5} y={r + 0.72} textAnchor="middle" fontSize={0.62} fill="#94a3b8">
                ★
              </text>
            )}
            {startColor && (
              <text x={c + 0.5} y={r + 0.72} textAnchor="middle" fontSize={0.6} fill="#fff">
                ★
              </text>
            )}
          </g>
        );
      })}

      {/* Home columns */}
      {COLORS.map((c) =>
        HOME_COLUMN[c].map(([r, col], i) => (
          <rect key={`${c}${i}`} x={col} y={r} width={1} height={1} fill={COLOR_HEX[c]} stroke="#fff" strokeWidth={0.04} />
        )),
      )}

      {/* Arrows up each home lane */}
      {COLORS.map((c) =>
        HOME_COLUMN[c].map(([r, col], i) => {
          const next: [number, number] = HOME_COLUMN[c][i + 1] ?? [7, 7];
          return (
            <path
              key={`a${c}${i}`}
              d={CHEVRON}
              transform={`translate(${col + 0.5} ${r + 0.5}) rotate(${angle([r, col], next)})`}
              fill="none"
              stroke="#fff"
              strokeOpacity={0.6}
              strokeWidth={0.07}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          );
        }),
      )}

      {/* Coloured arrow where each colour turns into its home lane */}
      {COLORS.map((c) => {
        const [r, col] = TRACK[TURN_IN[c]];
        return (
          <path
            key={`t${c}`}
            d={CHEVRON}
            transform={`translate(${col + 0.5} ${r + 0.5}) rotate(${angle([r, col], HOME_COLUMN[c][0])}) scale(1.3)`}
            fill="none"
            stroke={COLOR_HEX[c]}
            strokeOpacity={0.75}
            strokeWidth={0.08}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        );
      })}

      {/* Centre home triangles */}
      <polygon points="6,6 7.5,7.5 6,9" fill={COLOR_HEX.red} />
      <polygon points="6,6 9,6 7.5,7.5" fill={COLOR_HEX.green} />
      <polygon points="9,6 9,9 7.5,7.5" fill={COLOR_HEX.yellow} />
      <polygon points="6,9 9,9 7.5,7.5" fill={COLOR_HEX.blue} />

      {/* Tokens */}
      {placed.map((p) => {
        const canTap = p.color === myColor && movable.includes(p.index);
        return (
          <g
            key={`${p.color}${p.index}`}
            className={`token ${canTap ? "movable" : ""} ${stepping.has(`${p.color}${p.index}`) ? "stepping" : ""}`}
            style={{ transform: `translate(${p.x}px, ${p.y}px) scale(${p.scale})` }}
            onClick={() => onTap(p.color, p.index)}
          >
            {canTap && (
              <ellipse className="pulse" cy={0.2} rx={0.42} ry={0.42} fill="none" stroke="#0f172a" strokeWidth={0.07} />
            )}
            {/* shadow on the board */}
            <ellipse cy={0.2} rx={0.2} ry={0.07} fill="rgba(0,0,0,0.35)" />
            <g className="hopper">
              <g className="pin" transform="translate(0 0.2)">
                <path d={PIN_PATH} fill="url(#pinSilver)" stroke="#475569" strokeWidth={0.04} />
                <circle cy={-0.58} r={0.24} fill={COLOR_HEX[p.color]} stroke={DARK[p.color]} strokeWidth={0.06} />
                <ellipse cx={-0.08} cy={-0.67} rx={0.08} ry={0.05} fill="rgba(255,255,255,0.75)" />
              </g>
            </g>
            <circle cy={-0.25} r={canTap ? 0.65 : 0.5} fill="transparent" />
          </g>
        );
      })}
    </svg>
  );
}

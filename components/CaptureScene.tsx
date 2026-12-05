"use client";

import { COLOR_HEX, type Color } from "@/lib/ludo";

const DARK: Record<Color, string> = {
  red: "#991b1b",
  green: "#166534",
  yellow: "#a16207",
  blue: "#1e40af",
};

const INK = "#111827";

// Pin-shaped body in pixels: tip at (0, 0), round head centred at (0, -52).
const BODY = "M 0 0 C -12 -15, -32 -30, -32 -52 A 32 32 0 1 1 32 -52 C 32 -30, 12 -15, 0 0 Z";

type Face = "calm" | "angry" | "shock" | "chomp";

function Eyes({ size = 1, look = 2 }: { size?: number; look?: number }) {
  return (
    <>
      {[-11, 11].map((x) => (
        <g key={x}>
          <ellipse cx={x} cy={-56} rx={7 * size} ry={8.5 * size} fill="#fff" stroke={INK} strokeWidth={2.5} />
          <circle cx={x + look} cy={-55} r={3.2} fill={INK} />
        </g>
      ))}
    </>
  );
}

function FaceArt({ face }: { face: Face }) {
  if (face === "angry")
    return (
      <>
        <Eyes />
        <path d="M -20 -68 L -5 -62 M 20 -68 L 5 -62" stroke={INK} strokeWidth={4.5} strokeLinecap="round" />
        <path d="M -7 -38 Q 0 -42 7 -38" fill="none" stroke={INK} strokeWidth={3} strokeLinecap="round" />
      </>
    );
  if (face === "shock")
    return (
      <>
        <Eyes size={1.25} look={0} />
        <path d="M -20 -74 Q -11 -80 -3 -74 M 20 -74 Q 11 -80 3 -74" fill="none" stroke={INK} strokeWidth={3.5} strokeLinecap="round" />
        <ellipse cx={0} cy={-36} rx={6} ry={8} fill={INK} />
        <ellipse cx={0} cy={-33} rx={3.5} ry={3} fill="#f472b6" />
      </>
    );
  if (face === "chomp")
    return (
      <>
        <Eyes look={3} />
        <path d="M -20 -68 L -5 -62 M 20 -68 L 5 -62" stroke={INK} strokeWidth={4.5} strokeLinecap="round" />
        <path className="chomp-mouth" d="M 4 -42 L 34 -54 L 34 -30 Z" fill={INK} />
      </>
    );
  return (
    <>
      <Eyes />
      <path d="M -8 -40 Q 0 -33 8 -40" fill="none" stroke={INK} strokeWidth={3} strokeLinecap="round" />
    </>
  );
}

/** Original cartoon "pin buddy": sticker outline, glossy body, eyes, stubby arms and boots. */
function Buddy({
  color,
  face,
  shockAfterHit = false,
  arms = "down",
  extra,
  dizzy = false,
  oneBoot = false,
}: {
  color: Color;
  face: Face;
  shockAfterHit?: boolean;
  arms?: "down" | "flail";
  extra?: React.ReactNode; // drawn behind the body (legs, bats…)
  dizzy?: boolean;
  oneBoot?: boolean; // the other foot is doing the kicking
}) {
  const c = COLOR_HEX[color];
  const d = DARK[color];
  return (
    <g>
      <ellipse cy={4} rx={28} ry={7} fill="rgba(0,0,0,0.18)" />
      {extra}
      {(oneBoot ? [-13] : [-13, 13]).map((x) => (
        <ellipse key={x} cx={x} cy={0} rx={12} ry={7} fill={d} stroke={INK} strokeWidth={3} />
      ))}
      <g className={arms === "flail" ? "arms flail" : "arms"}>
        <g className="arm-l">
          <rect x={-48} y={-50} width={20} height={11} rx={5.5} fill={c} stroke={INK} strokeWidth={3} />
          <circle cx={-49} cy={-44.5} r={7} fill="#fff" stroke={INK} strokeWidth={3} />
        </g>
        <g className="arm-r">
          <rect x={28} y={-50} width={20} height={11} rx={5.5} fill={c} stroke={INK} strokeWidth={3} />
          <circle cx={49} cy={-44.5} r={7} fill="#fff" stroke={INK} strokeWidth={3} />
        </g>
      </g>
      <path d={BODY} fill="#fff" stroke="#fff" strokeWidth={12} strokeLinejoin="round" />
      <path d={BODY} fill={c} stroke={INK} strokeWidth={4} strokeLinejoin="round" />
      <path d="M -20 -70 Q -24 -52 -14 -40" fill="none" stroke="rgba(255,255,255,0.7)" strokeWidth={6} strokeLinecap="round" />
      <circle cx={-12} cy={-78} r={3.5} fill="rgba(255,255,255,0.8)" />
      {shockAfterHit ? (
        <>
          <g className="face-calm">
            <FaceArt face={face} />
          </g>
          <g className="face-shock">
            <FaceArt face="shock" />
          </g>
        </>
      ) : (
        <FaceArt face={face} />
      )}
      {dizzy && (
        <>
          <g transform="translate(0 -96)">
            <g className="huh">
              <text textAnchor="middle" fontSize={30} fontWeight={900} fill="#fff" stroke={INK} strokeWidth={7} strokeLinejoin="round">!</text>
              <text textAnchor="middle" fontSize={30} fontWeight={900} fill="#ef4444">!</text>
            </g>
          </g>
          <g transform="translate(0 -92)">
            <g className="dizzy">
              {[0, 120, 240].map((a) => (
                <path
                  key={a}
                  transform={`rotate(${a}) translate(26 0) scale(0.55)`}
                  d={STAR}
                  fill="#facc15"
                  stroke={INK}
                  strokeWidth={4}
                  strokeLinejoin="round"
                />
              ))}
            </g>
          </g>
        </>
      )}
    </g>
  );
}

// Five-point star, ~20px across.
const STAR = "M 0 -11 L 3 -3 L 11 -3 L 5 2 L 7 10 L 0 5 L -7 10 L -5 2 L -11 -3 L -3 -3 Z";

// Comic-book impact burst.
const BURST =
  "M 0 -34 L 8 -14 L 30 -22 L 18 -4 L 36 8 L 14 10 L 20 32 L 2 18 L -12 34 L -12 12 L -34 14 L -18 -2 L -32 -20 L -10 -14 Z";

function Burst({ x, y }: { x: number; y: number }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <g className="burst">
        <path d={BURST} fill="#facc15" stroke={INK} strokeWidth={4} strokeLinejoin="round" />
        <path d={BURST} transform="scale(0.5)" fill="#fff" />
      </g>
    </g>
  );
}

function Dust({ x, y, dir }: { x: number; y: number; dir: 1 | -1 }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      {[0, 1, 2].map((i) => (
        <circle
          key={i}
          className={`dust d${i}`}
          cx={dir * i * 16}
          cy={-4 - i * 3}
          r={8 - i}
          fill="#cbd5e1"
          stroke="#94a3b8"
          strokeWidth={2}
        />
      ))}
    </g>
  );
}

function Crumbs({ x, y }: { x: number; y: number }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      {[-50, -20, 10, 40, 70, 100].map((a, i) => (
        <circle key={i} className="crumb" style={{ ["--a" as string]: `${a}deg` }} r={4} fill="#facc15" stroke={INK} strokeWidth={2} />
      ))}
    </g>
  );
}

const WORDS = ["BOOT!", "WHACK!", "CHOMP!"];

export type Capture = { by: Color; victim: Color; byName: string; victimName: string; style: number };

export default function CaptureScene({ capture }: { capture: Capture }) {
  const style = ((capture.style % 3) + 3) % 3;
  const kind = ["kick", "bat", "chomp"][style];
  const dark = DARK[capture.by];

  return (
    <div className="capture-backdrop">
      <div className={`capture-card scene-${kind}`}>
        <svg viewBox="0 0 320 200" className="capture-svg">
          <rect x={10} y={172} width={300} height={6} rx={3} fill="#e2e8f0" />

          {kind === "kick" && (
            <>
              {/* victim faces away, a big boot swings in from the right */}
              <g className="victim">
                <g transform="translate(150 172) scale(-1 1)">
                  <Buddy color={capture.victim} face="calm" shockAfterHit arms="flail" dizzy />
                </g>
              </g>
              <g className="attacker">
<g className="hop">
                <g transform="translate(250 172) scale(-1 1)">
                  <Buddy
                    color={capture.by}
                    face="angry"
                    oneBoot
                    extra={
                      <g transform="translate(6 -30)">
                        <g className="leg">
                          <rect x={0} y={-6} width={28} height={12} rx={6} fill={COLOR_HEX[capture.by]} stroke={INK} strokeWidth={3} />
                          <g transform="translate(26 0)">
                            <g className="foot">
                              <path d="M -8 -11 Q 32 -15 32 2 Q 32 13 4 12 Q -10 11 -8 -11 Z" fill={dark} stroke={INK} strokeWidth={3.5} />
                              <path d="M 2 11 L 30 9" stroke={INK} strokeWidth={4} strokeLinecap="round" />
                            </g>
                          </g>
                        </g>
                      </g>
                    }
                  />
                </g>
</g>
              </g>
            </>
          )}

          {kind === "bat" && (
            <>
              <g className="victim">
                <g transform="translate(205 172)">
                  <Buddy color={capture.victim} face="calm" shockAfterHit arms="flail" dizzy />
                </g>
              </g>
              <g className="attacker">
<g className="hop">
                <g transform="translate(100 172)">
                  <Buddy
                    color={capture.by}
                    face="angry"
                    extra={
                      <g className="bat">
                        <path d="M 40 -44 L 46 -120 Q 47 -134 58 -134 Q 69 -134 66 -120 L 52 -44 Z" fill="#c2410c" stroke={INK} strokeWidth={3.5} />
                        <rect x={39} y={-52} width={15} height={14} rx={4} fill="#fff" stroke={INK} strokeWidth={3} />
                      </g>
                    }
                  />
                </g>
</g>
              </g>
            </>
          )}

          {kind === "chomp" && (
            <>
              <g className="victim">
                <g transform="translate(215 172) scale(-1 1)">
                  <Buddy color={capture.victim} face="shock" arms="flail" />
                </g>
              </g>
              <g className="attacker">
<g className="hop">
                <g transform="translate(100 172)">
                  <Buddy color={capture.by} face="chomp" />
                </g>
</g>
              </g>
            </>
          )}

          {kind === "kick" && (
            <>
              <Dust x={285} y={172} dir={1} />
              <Burst x={180} y={128} />
            </>
          )}
          {kind === "bat" && (
            <>
              <Dust x={70} y={172} dir={-1} />
              <Burst x={185} y={140} />
            </>
          )}
          {kind === "chomp" && (
            <>
              <Dust x={70} y={172} dir={-1} />
              <Crumbs x={178} y={118} />
            </>
          )}

          <g className="impact" transform="translate(160 44)">
            <text textAnchor="middle" fontSize={38} fontWeight={900} fill="#fff" stroke={INK} strokeWidth={9} strokeLinejoin="round">
              {WORDS[style]}
            </text>
            <text textAnchor="middle" fontSize={38} fontWeight={900} fill={COLOR_HEX[capture.by]}>
              {WORDS[style]}
            </text>
          </g>
        </svg>

        <p className="capture-caption">
          <b style={{ color: COLOR_HEX[capture.by] }}>{capture.byName}</b> sent{" "}
          <b style={{ color: COLOR_HEX[capture.victim] }}>{capture.victimName}</b> back to base!
        </p>
      </div>
    </div>
  );
}

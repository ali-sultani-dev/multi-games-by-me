"use client";

import { useEffect, useState } from "react";
import CaptureScene from "./CaptureScene";
import { COLOR_HEX, COLORS, type Color } from "@/lib/ludo";

type Play = { kind: "kick" | "bat" | "chomp" | "wow"; n: number; by: Color; victim: Color };

export function Wow({ color, name }: { color: Color; name: string }) {
  return (
    <div className="wow-backdrop" style={{ ["--c" as string]: COLOR_HEX[color] }}>
      <div className="wow">WOW!</div>
      <div className="wow-sub">{name === "You" ? "You rolled a 6!" : `${name} rolled a 6!`}</div>
    </div>
  );
}

function randomPair(): [Color, Color] {
  const a = COLORS[Math.floor(Math.random() * 4)];
  const rest = COLORS.filter((c) => c !== a);
  return [a, rest[Math.floor(Math.random() * 3)]];
}

/** Test panel: play any of the animations on demand. */
export default function AnimPreview({ onClose }: { onClose: () => void }) {
  const [play, setPlay] = useState<Play | null>(null);

  useEffect(() => {
    if (!play) return;
    const t = setTimeout(() => setPlay(null), play.kind === "wow" ? 1600 : 2500);
    return () => clearTimeout(t);
  }, [play]);

  const go = (kind: Play["kind"]) => {
    const [by, victim] = randomPair();
    setPlay({ kind, n: Date.now(), by, victim });
  };

  return (
    <>
      <div className="sheet-backdrop" onClick={onClose}>
        <div className="sheet" onClick={(e) => e.stopPropagation()}>
          <div className="sheet-head">
            <h3>Preview animations</h3>
            <button className="icon-btn" aria-label="Close" onClick={onClose}>
              ✕
            </button>
          </div>
          <div className="preview-grid">
            <button className="btn" onClick={() => go("kick")}>🥾 Kick</button>
            <button className="btn" onClick={() => go("bat")}>🏏 Bat</button>
            <button className="btn" onClick={() => go("chomp")}>😋 Chomp</button>
            <button className="btn" onClick={() => go("wow")}>🎲 WOW (rolled 6)</button>
          </div>
          <p className="muted small">Colours are picked at random each time.</p>
        </div>
      </div>

      {play && play.kind === "wow" && <Wow key={play.n} color={play.by} name="You" />}
      {play && play.kind !== "wow" && (
        <CaptureScene
          key={play.n}
          capture={{
            by: play.by,
            victim: play.victim,
            byName: "You",
            victimName: "Your mate",
            style: ["kick", "bat", "chomp"].indexOf(play.kind),
          }}
        />
      )}
    </>
  );
}

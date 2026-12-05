"use client";

import { useEffect, useRef, useState } from "react";
import { syncBlink } from "@/lib/blink";

const PIPS: Record<number, number[]> = {
  1: [4],
  2: [0, 8],
  3: [0, 4, 8],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
};

type Props = {
  value: number | null;
  rollKey: number; // changes every time a new roll happens
  color: string;
  dark?: boolean; // use dark dots (for light colours like yellow)
  blinking?: boolean;
  canRoll: boolean;
  shakeKey?: number; // changes when the dice should give a "not now" shake
  inactive?: boolean; // greyed out: it's someone else's turn
  onRoll: () => void;
};

type Phase = "idle" | "rolling" | "landed";

export default function Dice({ value, rollKey, color, dark, blinking, canRoll, shakeKey = 0, inactive = false, onRoll }: Props) {
  const [nope, setNope] = useState(false);
  useEffect(() => {
    if (!shakeKey) return;
    setNope(true);
    const t = setTimeout(() => setNope(false), 450);
    return () => clearTimeout(t);
  }, [shakeKey]);
  const [shown, setShown] = useState<number | null>(value);
  const [phase, setPhase] = useState<Phase>("idle");
  const [six, setSix] = useState(false);
  const firstKey = useRef(rollKey);

  useEffect(() => {
    // Don't animate the roll that was already there when the page loaded.
    if (!rollKey || value === null || rollKey === firstKey.current) {
      setShown(value);
      return;
    }
    setPhase("rolling");
    setSix(false);
    const flicker = setInterval(() => setShown(1 + Math.floor(Math.random() * 6)), 70);
    const land = setTimeout(() => {
      clearInterval(flicker);
      setShown(value);
      setPhase("landed");
      if (value === 6) setSix(true);
    }, 800);
    const settle = setTimeout(() => setPhase("idle"), 1150);
    const clearSix = setTimeout(() => setSix(false), 1900);
    return () => {
      clearInterval(flicker);
      clearTimeout(land);
      clearTimeout(settle);
      clearTimeout(clearSix);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rollKey]);

  return (
    <button
      className={`dice ${phase} ${canRoll && phase === "idle" ? "ready" : ""} ${blinking ? "blinking" : ""} ${dark ? "dark-pips" : ""} ${nope ? "nope" : ""} ${inactive ? "inactive" : ""}`}
      style={{ ["--glow" as string]: color }}
      onClick={onRoll}
      aria-disabled={!canRoll}
      aria-label={canRoll ? "Roll the dice" : `Dice shows ${shown ?? "nothing"}`}
    >
      <span className="dice-shadow" />
      <span className="dice-body">
        {/* Shares a clock with the board's blinking base so they pulse together. */}
        <span className="dice-face" ref={blinking ? syncBlink : undefined}>
          {Array.from({ length: 9 }, (_, i) => (
            <span key={i} className={shown && PIPS[shown].includes(i) ? "pip on" : "pip"} />
          ))}
        </span>
      </span>
      {six && (
        <>
          <span className="dice-burst">
            {Array.from({ length: 10 }, (_, i) => (
              <span key={i} style={{ ["--a" as string]: `${i * 36}deg` }} />
            ))}
          </span>
        </>
      )}
    </button>
  );
}

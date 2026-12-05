"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Board from "./Board";
import Dice from "./Dice";
import ZoomPan from "./ZoomPan";
import CaptureScene, { type Capture } from "./CaptureScene";
import { Wow } from "./AnimPreview";
import { Logo } from "./Login";
import { COLOR_HEX, movableTokens, type Color } from "@/lib/ludo";
import type { PublicRoom } from "@/lib/store";

type Session = { code: string; playerId: string; secret: string };

const NAME_KEY = "ludo:name";
const SESSION_KEY = "ludo:session";

function loadSession(): Session | null {
  try {
    return JSON.parse(localStorage.getItem(SESSION_KEY) || "null");
  } catch {
    return null;
  }
}

function saveSession(s: Session | null) {
  try {
    if (s) localStorage.setItem(SESSION_KEY, JSON.stringify(s));
    else localStorage.removeItem(SESSION_KEY);
  } catch {}
}

export default function Game() {
  const [session, setSession] = useState<Session | null>(null);
  const [room, setRoom] = useState<PublicRoom | null>(null);
  const [ready, setReady] = useState(false);
  const [prefillCode, setPrefillCode] = useState("");

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const linkCode = (params.get("room") || "").toUpperCase();
    const saved = loadSession();
    if (saved && (!linkCode || linkCode === saved.code)) setSession(saved);
    else if (linkCode) setPrefillCode(linkCode);
    setReady(true);
  }, []);

  const enter = (s: Session, r: PublicRoom) => {
    saveSession(s);
    setSession(s);
    setRoom(r);
    window.history.replaceState(null, "", `/?room=${s.code}`);
  };

  const exit = useCallback(() => {
    saveSession(null);
    setSession(null);
    setRoom(null);
    window.history.replaceState(null, "", "/");
  }, []);

  if (!ready) return <main className="screen center" />;
  if (!session) return <Home prefillCode={prefillCode} onEnter={enter} />;
  return <RoomView session={session} room={room} setRoom={setRoom} onExit={exit} />;
}

/* ---------- Home: name + create / join ---------- */

function Home({ prefillCode, onEnter }: { prefillCode: string; onEnter: (s: Session, r: PublicRoom) => void }) {
  const [name, setName] = useState("");
  const [code, setCode] = useState(prefillCode);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setName(localStorage.getItem(NAME_KEY) || "");
  }, []);

  async function go(join: boolean) {
    setBusy(true);
    setError("");
    localStorage.setItem(NAME_KEY, name.trim());
    const res = await fetch("/api/rooms", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(join ? { name, code } : { name }),
    });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    if (res.status === 401) return window.location.reload();
    if (!res.ok) return setError(data.error || "Something went wrong.");
    onEnter({ code: data.room.code, playerId: data.playerId, secret: data.secret }, data.room);
  }

  const hasName = name.trim().length > 0;

  return (
    <main className="screen center">
      <div className="card narrow">
        <Logo />
        <label className="label">Your name</label>
        <input
          className="input big"
          placeholder="e.g. Ali"
          value={name}
          maxLength={16}
          onChange={(e) => setName(e.target.value)}
        />

        {prefillCode ? (
          <button className="btn primary full" disabled={busy || !hasName} onClick={() => go(true)}>
            Join room {prefillCode}
          </button>
        ) : (
          <>
            <button className="btn primary full" disabled={busy || !hasName} onClick={() => go(false)}>
              Create a new game
            </button>
            <div className="divider">
              <span>or join a friend</span>
            </div>
            <div className="row">
              <input
                className="input code"
                placeholder="CODE"
                value={code}
                maxLength={4}
                autoCapitalize="characters"
                onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z]/g, ""))}
              />
              <button className="btn" disabled={busy || !hasName || code.length !== 4} onClick={() => go(true)}>
                Join
              </button>
            </div>
          </>
        )}
        {error && <p className="error">{error}</p>}
      </div>
    </main>
  );
}

/* ---------- Room: lobby + game ---------- */

function RoomView({
  session,
  room,
  setRoom,
  onExit,
}: {
  session: Session;
  room: PublicRoom | null;
  setRoom: (r: PublicRoom) => void;
  onExit: () => void;
}) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const versionRef = useRef(0);

  const apply = useCallback(
    (r: PublicRoom) => {
      if (r.version !== versionRef.current) {
        versionRef.current = r.version;
        setRoom(r);
      }
    },
    [setRoom],
  );

  // Poll the server about once a second so every phone stays in sync.
  useEffect(() => {
    let stop = false;
    async function poll() {
      try {
        const res = await fetch(`/api/rooms/${session.code}?pid=${session.playerId}`, { cache: "no-store" });
        if (res.status === 401) return window.location.reload();
        if (res.status === 404) {
          if (!stop) onExit();
          return;
        }
        const data = await res.json();
        if (!stop && data.room) apply(data.room);
      } catch {}
    }
    poll();
    const t = setInterval(poll, 1000);
    return () => {
      stop = true;
      clearInterval(t);
    };
  }, [session, apply, onExit]);

  async function send(action: Record<string, unknown>) {
    setBusy(true);
    setError("");
    const res = await fetch(`/api/rooms/${session.code}/action`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ playerId: session.playerId, secret: session.secret, action }),
    });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    if (res.status === 401) return window.location.reload();
    if (!res.ok) {
      setError(data.error || "Something went wrong.");
      if (res.status === 403 || res.status === 404) onExit();
      return;
    }
    if (action.type === "leave") return onExit();
    apply(data.room);
  }

  if (!room) {
    return (
      <main className="screen center">
        <p className="muted">Connecting…</p>
      </main>
    );
  }

  const me = room.players.find((p) => p.id === session.playerId);
  if (!me) {
    return (
      <main className="screen center">
        <div className="card narrow">
          <p>You&apos;re no longer in room {room.code}.</p>
          <button className="btn primary full" onClick={onExit}>
            Back
          </button>
        </div>
      </main>
    );
  }

  const isHost = room.hostId === me.id;

  if (room.status === "lobby") {
    return <Lobby room={room} meId={me.id} isHost={isHost} busy={busy} error={error} send={send} />;
  }

  return <Play room={room} meId={me.id} isHost={isHost} busy={busy} error={error} send={send} />;
}

type ViewProps = {
  room: PublicRoom;
  meId: string;
  isHost: boolean;
  busy: boolean;
  error: string;
  send: (a: Record<string, unknown>) => void;
};

function Lobby({ room, meId, isHost, busy, error, send }: ViewProps) {
  const [copied, setCopied] = useState<"" | "ok" | "fail">("");
  const link = typeof window !== "undefined" ? `${window.location.origin}/?room=${room.code}` : "";

  async function copy() {
    let ok = false;
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(link);
        ok = true;
      }
    } catch {}
    if (!ok) {
      // Fallback for plain http:// (e.g. phones on the office Wi-Fi).
      const el = document.createElement("textarea");
      el.value = link;
      el.setAttribute("readonly", "");
      el.style.position = "fixed";
      el.style.opacity = "0";
      document.body.appendChild(el);
      el.select();
      el.setSelectionRange(0, link.length);
      try {
        ok = document.execCommand("copy");
      } catch {}
      document.body.removeChild(el);
    }
    setCopied(ok ? "ok" : "fail");
    setTimeout(() => setCopied(""), 2000);
  }

  const host = room.players.find((p) => p.id === room.hostId);

  return (
    <main className="screen center">
      <div className="card narrow">
        <Logo />
        <p className="muted">Room code</p>
        <div className="room-code">{room.code}</div>
        <button className="btn full" onClick={copy}>
          {copied === "ok" ? "Link copied ✓" : copied === "fail" ? "Couldn't copy, select the link below" : "Copy invite link"}
        </button>
        <input className="input link-box" value={link} readOnly onFocus={(e) => e.currentTarget.select()} />

        <h2 className="section">Players ({room.players.length}/4)</h2>
        <ul className="players">
          {room.players.map((p, i) => (
            <li key={p.id}>
              <span className="avatar">{p.name[0]?.toUpperCase()}</span>
              <span className="pname">
                {p.name}
                {p.id === meId && <em> (you)</em>}
              </span>
              {p.id === room.hostId && <span className="tag">host</span>}
              {isHost && p.id !== meId && (
                <button className="link-btn" onClick={() => send({ type: "kick", target: p.id })}>
                  remove
                </button>
              )}
              {i === 0 && room.players.length < 2 && <span className="muted small">waiting…</span>}
            </li>
          ))}
        </ul>

        {isHost ? (
          <button
            className="btn primary full"
            disabled={busy || room.players.length < 2}
            onClick={() => send({ type: "start" })}
          >
            {room.players.length < 2 ? "Waiting for players…" : `Start game (${room.players.length} players)`}
          </button>
        ) : (
          <p className="muted center-text">Waiting for {host?.name ?? "the host"} to start…</p>
        )}
        {error && <p className="error">{error}</p>}
        <button className="link-btn center-text" onClick={() => send({ type: "leave" })}>
          Leave room
        </button>
      </div>
    </main>
  );
}

function Play({ room, meId, isHost, busy, error, send }: ViewProps) {
  const me = room.players.find((p) => p.id === meId)!;
  const current = room.players[room.turn];
  const myTurn = room.status === "playing" && current?.id === meId;
  const myColor = me.color as Color | null;
  const activeColors = room.players.map((p) => p.color).filter(Boolean) as Color[];
  const movable =
    myTurn && room.dice !== null && myColor ? movableTokens(room.tokens[myColor] ?? [], room.dice) : [];
  const canRoll = myTurn && room.dice === null && !busy;
  const rollerColor = room.players.find((p) => p.id === room.lastRoll?.by)?.color as Color | undefined;

  const [panel, setPanel] = useState<null | "log" | "rules">(null);

  // While the dice animation plays, hold back the result so it isn't spoiled.
  const [rolling, setRolling] = useState(false);
  const firstRoll = useRef(room.lastRoll?.n ?? 0);
  const rollN = room.lastRoll?.n ?? 0;
  useEffect(() => {
    if (!rollN || rollN === firstRoll.current) return;
    setRolling(true);
    const t = setTimeout(() => setRolling(false), 800);
    return () => clearTimeout(t);
  }, [rollN]);

  // Big "WOW!" when you roll a 6 (shown once the dice has landed).
  const [wow, setWow] = useState<{ color: Color; name: string } | null>(null);
  useEffect(() => {
    if (!rollN || rollN === firstRoll.current || room.lastRoll?.value !== 6) return;
    const roller = room.players.find((p) => p.id === room.lastRoll?.by);
    if (!roller?.color || roller.id !== meId) return; // only the person who rolled sees it
    const show = setTimeout(() => setWow({ color: roller.color as Color, name: "You" }), 800);
    const hide = setTimeout(() => setWow(null), 2300);
    return () => {
      clearTimeout(show);
      clearTimeout(hide);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rollN]);

  // Capture cartoon for everyone.
  const captureN = room.lastCapture?.n ?? 0;
  const firstCapture = useRef(captureN);
  const [capture, setCapture] = useState<Capture | null>(null);
  useEffect(() => {
    if (!captureN || captureN === firstCapture.current || !room.lastCapture) return;
    setCapture(room.lastCapture);
    if ("vibrate" in navigator) navigator.vibrate?.([60, 40, 120]);
    const hide = setTimeout(() => setCapture(null), 2500);
    return () => clearTimeout(hide);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [captureN]);

  // Buzz the phone when it becomes your turn.
  const wasMyTurn = useRef(false);
  useEffect(() => {
    if (myTurn && !wasMyTurn.current && "vibrate" in navigator) navigator.vibrate?.(120);
    wasMyTurn.current = myTurn;
  }, [myTurn]);

  let status = "";
  if (room.status === "finished") status = "Game over!";
  else if (rolling)
    status =
      room.lastRoll?.by === meId
        ? "Rolling…"
        : `${room.players.find((p) => p.id === room.lastRoll?.by)?.name ?? "Someone"} is rolling…`;
  else if (myTurn) status = room.dice === null ? "Your turn, tap the dice" : `You rolled ${room.dice}, tap a hopping pin`;
  else status = `${current?.name}'s turn${room.dice !== null ? ` (rolled ${room.dice})` : ""}`;

  const currentOffline = current && !current.online && current.id !== meId;
  // Dice takes the colour of whoever's turn it is (or whoever is mid-roll).
  const diceColor = ((rolling ? rollerColor : current?.color) ?? myColor ?? "red") as Color;


  return (
    <>
    <ZoomPan>
    <main className="screen play">
      <header className="topbar">
        <span className="brand">Lunch Ludo</span>
        <span className="topbar-right">
          <span className="muted small">Room {room.code}</span>
          <button className="icon-btn" aria-label="Game log" onClick={() => setPanel("log")}>
            📜
          </button>
          <button className="icon-btn" aria-label="How to play" onClick={() => setPanel("rules")}>
            ?
          </button>
        </span>
      </header>

      <div className="board-wrap">
        <Board
          tokens={room.tokens}
          activeColors={activeColors}
          movable={rolling ? [] : movable}
          myColor={myColor}
          turnColor={room.status === "playing" ? (current?.color as Color) : null}
          names={Object.fromEntries(room.players.filter((p) => p.color).map((p) => [p.color, p.name]))}
          onMove={(token) => !busy && send({ type: "move", token })}
        />
      </div>

      {room.status === "finished" ? (
        <div className="card results">
          <h2>🏆 Results</h2>
          <ol>
            {room.ranking.map((id) => {
              const p = room.players.find((x) => x.id === id)!;
              return (
                <li key={id}>
                  <span className="dot" style={{ background: COLOR_HEX[p.color as Color] }} /> {p.name}
                </li>
              );
            })}
          </ol>
          {isHost ? (
            <button className="btn primary full" onClick={() => send({ type: "restart" })}>
              Play again
            </button>
          ) : (
            <p className="muted">Waiting for the host to start a new game…</p>
          )}
        </div>
      ) : (
        <div className="controls">
          <Dice
            value={room.lastRoll?.value ?? null}
            rollKey={room.lastRoll?.n ?? 0}
            color={COLOR_HEX[diceColor]}
            dark={diceColor === "yellow"}
            blinking={room.status === "playing" && room.dice === null && !rolling}
            canRoll={canRoll && !rolling}
            onRoll={() => send({ type: "roll" })}
          />
          <div className="status">
            <p className={`status-text ${myTurn ? "mine" : ""}`}>{status}</p>
            {myColor && (
              <p className="muted small">
                You are <b style={{ color: COLOR_HEX[myColor] }}>{myColor}</b>
              </p>
            )}
            {(isHost || currentOffline) && !myTurn && (
              <button className="link-btn" onClick={() => send({ type: "skip" })}>
                Skip {current?.name}&apos;s turn
              </button>
            )}
          </div>
        </div>
      )}

      {error && <p className="error center-text">{error}</p>}

    </main>
    </ZoomPan>

    {room.status === "playing" && (
      <>
        <div className="turn-tint" style={{ backgroundColor: COLOR_HEX[diceColor] }} />
        <div className="turn-frame" style={{ ["--c" as string]: COLOR_HEX[diceColor] }} />
      </>
    )}

    {wow && <Wow color={wow.color} name={wow.name} />}

    {capture && <CaptureScene key={captureN} capture={capture} />}

    {panel && (
      <div className="sheet-backdrop" onClick={() => setPanel(null)}>
        <div className="sheet" onClick={(e) => e.stopPropagation()}>
          <div className="sheet-head">
            <h3>{panel === "log" ? "Game log" : "How to play"}</h3>
            <button className="icon-btn" aria-label="Close" onClick={() => setPanel(null)}>
              ✕
            </button>
          </div>
          {panel === "log" ? (
            <ul className="sheet-list">
              {room.log.slice(0, 30).map((l, i) => (
                <li key={i}>{l}</li>
              ))}
            </ul>
          ) : (
            <ul className="sheet-list rules-list">
              <li>Roll a 6 to bring a pin out of your base.</li>
              <li>Follow the arrows around the board, then up your coloured lane to the centre.</li>
              <li>Land on someone to send them back to base. Star squares are safe.</li>
              <li>Rolling a 6, capturing, or getting a pin home gives you another roll. Three 6s in a row loses your turn.</li>
              <li>You need the exact number to reach the centre. First to get all 4 pins home wins.</li>
              <li>Pinch or use the + and − buttons to zoom. Drag to move around.</li>
            </ul>
          )}
        </div>
      </div>
    )}
    </>
  );
}

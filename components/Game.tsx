"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Board, { STEP_MS } from "./Board";
import Dice from "./Dice";
import ZoomPan from "./ZoomPan";
import CaptureScene, { type Capture } from "./CaptureScene";
import { Wow } from "./AnimPreview";
import { Logo } from "./Login";
import { COLOR_HEX, movableTokens, type Color } from "@/lib/ludo";
import type { PublicRoom } from "@/lib/store";
import { EMOJIS, type Reaction } from "@/lib/reactions";

type Session = { code: string; playerId: string; secret: string };

const TABLE = "TABLE";
const NAME_KEY = "ludo:name";
const SESSION_KEY = "ludo:session";

function loadSession(): Session | null {
  try {
    const s = JSON.parse(localStorage.getItem(SESSION_KEY) || "null");
    return s && s.code === TABLE ? s : null;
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

  useEffect(() => {
    setSession(loadSession());
    if (window.location.search) window.history.replaceState(null, "", "/");
    setReady(true);
  }, []);

  const enter = (s: Session, r: PublicRoom) => {
    saveSession(s);
    setSession(s);
    setRoom(r);
  };

  const exit = useCallback(() => {
    saveSession(null);
    setSession(null);
    setRoom(null);
  }, []);

  if (!ready) return <main className="screen center" />;
  if (!session) return <Home onEnter={enter} />;
  return <RoomView session={session} room={room} setRoom={setRoom} onExit={exit} />;
}

/* ---------- Home: your name, then join (or ask to join if a game is on) ---------- */

function Home({ onEnter }: { onEnter: (s: Session, r: PublicRoom) => void }) {
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [table, setTable] = useState<PublicRoom | null>(null);

  useEffect(() => {
    setName(localStorage.getItem(NAME_KEY) || "");
  }, []);

  // Keep an eye on the table so we can say if a game is already underway.
  useEffect(() => {
    let stop = false;
    async function peek() {
      try {
        const res = await fetch(`/api/rooms/${TABLE}`, { cache: "no-store" });
        if (res.status === 401) return window.location.reload();
        const data = await res.json().catch(() => ({}));
        if (!stop) setTable(res.ok ? data.room : null);
      } catch {}
    }
    peek();
    const t = setInterval(peek, 2500);
    return () => {
      stop = true;
      clearInterval(t);
    };
  }, []);

  async function go() {
    setBusy(true);
    setError("");
    localStorage.setItem(NAME_KEY, name.trim());
    const res = await fetch("/api/rooms", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name }),
    });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    if (res.status === 401) return window.location.reload();
    if (!res.ok) return setError(data.error || "Something went wrong.");
    onEnter({ code: data.room.code, playerId: data.playerId, secret: data.secret }, data.room);
  }

  const hasName = name.trim().length > 0;
  const inProgress = table && table.status !== "lobby";
  const full = table && table.status === "lobby" && table.players.length >= 4;
  const names = table?.players.map((p) => p.name) ?? [];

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
          onKeyDown={(e) => e.key === "Enter" && hasName && !busy && go()}
        />

        {inProgress || full ? (
          <>
            <div className="notice">
              <b>{inProgress ? "A game's already underway" : "The table's full right now"}</b>
              <span>
                {names.length > 0 && <>{listNames(names)} {names.length === 1 ? "is" : "are"} playing. </>}
                Ask to join and the host can let you in. Otherwise you&apos;ll be in from the next round.
              </span>
            </div>
            <button className="btn primary full" disabled={busy || !hasName} onClick={go}>
              Ask to join
            </button>
          </>
        ) : (
          <>
            {names.length > 0 && (
              <p className="muted small">
                {listNames(names)} {names.length === 1 ? "is" : "are"} waiting at the table.
              </p>
            )}
            <button className="btn primary full" disabled={busy || !hasName} onClick={go}>
              {names.length > 0 ? "Join the game" : "Start a table"}
            </button>
          </>
        )}
        {error && <p className="error">{error}</p>}
      </div>
    </main>
  );
}

function listNames(names: string[]) {
  if (names.length <= 1) return names.join("");
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

/* ---------- Room: lobby, waiting list, game ---------- */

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
  const [reactions, setReactions] = useState<Reaction[]>([]);
  const lastReactKey = useRef("");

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
        const list: Reaction[] = data.reactions ?? [];
        const key = list.map((r) => r.id).join(",");
        if (!stop && key !== lastReactKey.current) {
          lastReactKey.current = key;
          setReactions(list);
        }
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
  const waitingMe = room.waiting.find((p) => p.id === session.playerId);

  if (waitingMe) return <Waiting room={room} busy={busy} send={send} />;

  if (!me) {
    return (
      <main className="screen center">
        <div className="card narrow">
          <p>You&apos;re not at the table any more.</p>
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

  const react = (emoji: string, id: string) => {
    fetch(`/api/rooms/${session.code}/react`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ playerId: session.playerId, secret: session.secret, emoji, id }),
    }).catch(() => {});
  };

  return (
    <Play
      room={room}
      meId={me.id}
      isHost={isHost}
      busy={busy}
      error={error}
      send={send}
      reactions={reactions}
      react={react}
    />
  );
}

type ViewProps = {
  room: PublicRoom;
  meId: string;
  isHost: boolean;
  busy: boolean;
  error: string;
  send: (a: Record<string, unknown>) => void;
};

function Waiting({ room, busy, send }: { room: PublicRoom; busy: boolean; send: ViewProps["send"] }) {
  const host = room.players.find((p) => p.id === room.hostId);
  const current = room.players[room.turn];
  return (
    <main className="screen center">
      <div className="card narrow">
        <Logo />
        <div className="waiting-dots">
          <span />
          <span />
          <span />
        </div>
        <h2 className="section center-text">You&apos;ve asked to join</h2>
        <p className="muted center-text">
          {room.status === "playing" ? (
            <>
              A game&apos;s in progress. {host?.name ?? "The host"} can let you in now, or you&apos;ll be added
              automatically when the next round starts.
            </>
          ) : (
            <>The table&apos;s full at the moment. You&apos;ll be added as soon as a seat opens up.</>
          )}
        </p>
        {room.status === "playing" && current && (
          <p className="muted small center-text">
            Right now it&apos;s <b style={{ color: COLOR_HEX[current.color as Color] }}>{current.name}</b>&apos;s turn.
          </p>
        )}
        <button className="link-btn center-text" disabled={busy} onClick={() => send({ type: "leave" })}>
          Cancel
        </button>
      </div>
    </main>
  );
}

function Lobby({ room, meId, isHost, busy, error, send }: ViewProps) {
  const host = room.players.find((p) => p.id === room.hostId);

  return (
    <main className="screen center">
      <div className="card narrow">
        <Logo />
        <h2 className="section">At the table ({room.players.length}/4)</h2>
        <ul className="players">
          {room.players.map((p) => (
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
            </li>
          ))}
        </ul>
        {room.waiting.length > 0 && (
          <p className="muted small">
            Waiting for a seat: {listNames(room.waiting.map((p) => p.name))}
          </p>
        )}

        {isHost ? (
          <button
            className="btn primary full"
            disabled={busy || room.players.length < 2}
            onClick={() => send({ type: "start" })}
          >
            {room.players.length < 2 ? "Waiting for someone to join…" : `Start game (${room.players.length} players)`}
          </button>
        ) : (
          <p className="muted center-text">Waiting for {host?.name ?? "the host"} to start…</p>
        )}
        {!isHost && host && !host.online && (
          <button className="btn full" disabled={busy || room.players.length < 2} onClick={() => send({ type: "start" })}>
            {host.name} seems to be away. Start it yourself
          </button>
        )}
        {error && <p className="error">{error}</p>}
        <button className="link-btn center-text" onClick={() => send({ type: "leave" })}>
          Leave the table
        </button>
      </div>
    </main>
  );
}

// Centre of each colour's base, as a % of the board picture (matches the board's viewBox).
const BASE_CENTRE: Record<Color, { left: number; top: number }> = {
  red: { left: ((3 + 0.25) / 15.5) * 100, top: ((3 + 0.55) / 15.8) * 100 },
  green: { left: ((12 + 0.25) / 15.5) * 100, top: ((3 + 0.55) / 15.8) * 100 },
  yellow: { left: ((12 + 0.25) / 15.5) * 100, top: ((12 + 0.55) / 15.8) * 100 },
  blue: { left: ((3 + 0.25) / 15.5) * 100, top: ((12 + 0.55) / 15.8) * 100 },
};

type Float = { id: string; emoji: string; color: Color; dx: number; size: number };

function Play({
  room,
  meId,
  isHost,
  busy,
  error,
  send,
  reactions,
  react,
}: ViewProps & { reactions: Reaction[]; react: (emoji: string, id: string) => void }) {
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
    // Wait for the attacker to finish hopping onto the square first.
    const wait = (room.lastRoll?.value ?? 1) * STEP_MS + 150;
    const cap = room.lastCapture;
    const show = setTimeout(() => {
      setCapture(cap);
      if ("vibrate" in navigator) navigator.vibrate?.([60, 40, 120]);
    }, wait);
    const hide = setTimeout(() => setCapture(null), wait + 2500);
    return () => {
      clearTimeout(show);
      clearTimeout(hide);
    };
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
  const host = room.players.find((p) => p.id === room.hostId);
  const hostAway = !isHost && (!host || !host.online);

  // Join requests (host only). "Next round" just hides it here; they join when the next game starts.
  const [dismissed, setDismissed] = useState<string[]>([]);
  const request = isHost ? room.waiting.find((p) => !dismissed.includes(p.id)) : undefined;
  const tableFull = room.players.length >= 4;
  const [confirmEnd, setConfirmEnd] = useState(false);

  // Emoji reactions floating up from each player's base.
  const seenReactions = useRef(new Set<string>());
  const [floats, setFloats] = useState<Float[]>([]);
  const spawn = useCallback((r: { id: string; emoji: string; color: string }) => {
    if (seenReactions.current.has(r.id)) return;
    seenReactions.current.add(r.id);
    const f: Float = {
      id: r.id,
      emoji: r.emoji,
      color: r.color as Color,
      dx: Math.round(Math.random() * 70 - 35),
      size: 0.85 + Math.random() * 0.35,
    };
    setFloats((list) => [...list.slice(-40), f]);
    setTimeout(() => setFloats((list) => list.filter((x) => x.id !== f.id)), 2300);
  }, []);
  useEffect(() => {
    reactions.forEach(spawn);
  }, [reactions, spawn]);
  // Small pop-up emoji picker: closes itself a few seconds after the last tap.
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [emojiTick, setEmojiTick] = useState(0);
  useEffect(() => {
    if (!emojiOpen) return;
    const t = setTimeout(() => setEmojiOpen(false), 4000);
    return () => clearTimeout(t);
  }, [emojiOpen, emojiTick]);
  const sendEmoji = (emoji: string) => {
    if (!myColor) return;
    setEmojiTick(Date.now());
    const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
    spawn({ id, emoji, color: myColor });
    react(emoji, id);
  };

  // Friendly hints when someone taps the wrong thing.
  const [hint, setHint] = useState<{ text: React.ReactNode; n: number } | null>(null);
  const [diceShake, setDiceShake] = useState(0);
  useEffect(() => {
    if (!hint) return;
    const t = setTimeout(() => setHint(null), 2800);
    return () => clearTimeout(t);
  }, [hint]);
  const say = (text: React.ReactNode) => setHint({ text, n: Date.now() });
  const Name = ({ p }: { p?: { name: string; color: string | null } }) =>
    p ? <b style={{ color: p.color ? COLOR_HEX[p.color as Color] : undefined }}>{p.name}</b> : <b>someone</b>;

  function tapDice() {
    if (room.status !== "playing" || busy) return;
    if (rolling) return say("Hang on, the dice is still rolling…");
    if (myTurn && room.dice === null) return send({ type: "roll" });
    setDiceShake(Date.now());
    if (myTurn) return say(<>You rolled a {room.dice}. Tap one of your hopping pins to move it.</>);
    if (room.dice !== null)
      return say(
        <>
          <Name p={current} /> is picking a pin to move.
        </>,
      );
    say(
      <>
        It&apos;s <Name p={current} />&apos;s turn. Wait for them to roll.
      </>,
    );
  }

  function tapPin(color: Color, index: number) {
    if (room.status !== "playing" || busy) return;
    if (color === myColor && myTurn && !rolling && movable.includes(index)) return send({ type: "move", token: index });
    if (color !== myColor) {
      const owner = room.players.find((p) => p.color === color);
      return say(
        <>
          That&apos;s <Name p={owner} />&apos;s pin. Yours are the <b style={{ color: COLOR_HEX[myColor!] }}>{myColor}</b> ones.
        </>,
      );
    }
    if (!myTurn)
      return say(
        <>
          It&apos;s <Name p={current} />&apos;s turn. Hang on!
        </>,
      );
    if (rolling) return say("Wait for the dice to land first.");
    if (room.dice === null) {
      setDiceShake(Date.now());
      return say("Roll the dice first, then tap a pin to move it.");
    }
    const pos = room.tokens[myColor!]?.[index] ?? -1;
    if (pos === -1) return say("You need a 6 to bring a pin out. Try another pin.");
    if (pos === 56) return say("That pin's already home! Try another pin.");
    say(<>That pin needs an exact roll to reach home, so it can&apos;t move {room.dice}. Try another pin.</>);
  }
  // Dice takes the colour of whoever's turn it is (or whoever is mid-roll).
  const diceColor = ((rolling ? rollerColor : current?.color) ?? myColor ?? "red") as Color;


  return (
    <>
    <ZoomPan>
    <main className="screen play">
      <header className="topbar">
        <span className="brand">Lunch Ludo</span>
        <span className="topbar-right">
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
          onTap={tapPin}
        />
        <div className="float-layer" aria-hidden>
          {floats.map((f) => (
            <span
              key={f.id}
              className="float-emoji"
              style={{
                left: `${BASE_CENTRE[f.color].left}%`,
                top: `${BASE_CENTRE[f.color].top}%`,
                ["--dx" as string]: `${f.dx}px`,
                ["--s" as string]: f.size,
                ["--c" as string]: COLOR_HEX[f.color],
              }}
            >
              {f.emoji}
            </span>
          ))}
        </div>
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
          {isHost || hostAway ? (
            <button className="btn primary full" onClick={() => send({ type: "restart" })}>
              Play again
            </button>
          ) : (
            <p className="muted">Waiting for {host?.name ?? "the host"} to start a new game…</p>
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
            inactive={room.status === "playing" && !myTurn && !rolling}
            canRoll={canRoll && !rolling}
            shakeKey={diceShake}
            onRoll={tapDice}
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
      // A fresh element per colour, so the old colour can never linger on screen.
      <div key={diceColor} className="turn-tint" style={{ backgroundColor: COLOR_HEX[diceColor] }} />
    )}

    {wow && <Wow color={wow.color} name={wow.name} />}

    {capture && <CaptureScene key={captureN} capture={capture} />}

    {room.status === "playing" && myColor && (
      <>
        {emojiOpen && <div className="emoji-dismiss" onClick={() => setEmojiOpen(false)} />}
        <div className="emoji-dock" style={{ ["--c" as string]: COLOR_HEX[myColor] }}>
          {emojiOpen && (
            <div className="emoji-pop">
              {EMOJIS.map((e) => (
                <button key={e} className="emoji-btn" aria-label={`Send ${e}`} onClick={() => sendEmoji(e)}>
                  {e}
                </button>
              ))}
            </div>
          )}
          <button
            className={`emoji-toggle ${emojiOpen ? "open" : ""}`}
            aria-label={emojiOpen ? "Close emojis" : "Send an emoji"}
            onClick={() => setEmojiOpen((o) => !o)}
          >
            {emojiOpen ? "✕" : "😊"}
          </button>
        </div>
      </>
    )}

    {hint && (
      <div key={hint.n} className="hint" role="status">
        {hint.text}
      </div>
    )}

    {request && (
      <div className="request">
        <span className="avatar">{request.name[0]?.toUpperCase()}</span>
        <div className="request-text">
          <b>{request.name}</b> would like to join.
          {tableFull && <span className="muted small"> The table&apos;s full, so they&apos;ll be in next round.</span>}
        </div>
        <div className="request-btns">
          {!tableFull && (
            <button className="btn primary" disabled={busy} onClick={() => send({ type: "admit", target: request.id })}>
              Let them in
            </button>
          )}
          <button className="btn" onClick={() => setDismissed((d) => [...d, request.id])}>
            {tableFull ? "OK" : "Next round"}
          </button>
        </div>
      </div>
    )}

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
          {panel === "rules" && (isHost || hostAway) && room.status === "playing" && (
            <button
              className={`btn full end-btn ${confirmEnd ? "danger" : ""}`}
              onClick={() => {
                if (!confirmEnd) return setConfirmEnd(true);
                setConfirmEnd(false);
                setPanel(null);
                send({ type: "end" });
              }}
            >
              {confirmEnd ? "Tap again to end the game for everyone" : "End this game"}
            </button>
          )}
        </div>
      </div>
    )}
    </>
  );
}

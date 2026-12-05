// Game rooms, saved in Redis (or memory when REDIS_URL isn't set). See lib/kv.ts.
import { randomBytes, randomInt } from "crypto";
import { kvCreate, kvDel, kvGet, kvHashGetAll, kvHashSet, kvListPush, kvListRange, kvSaveIfVersion } from "./kv";
import { EMOJIS, type Reaction } from "./reactions";
import {
  BASE,
  COLORS,
  COLORS_FOR_COUNT,
  FINISH,
  LAST_TRACK,
  SAFE,
  movableTokens,
  trackIndex,
  type Color,
} from "./ludo";

export type Player = {
  id: string;
  secret: string;
  name: string;
  color: Color | null;
  lastSeen: number;
};

export type Room = {
  code: string;
  hostId: string;
  status: "lobby" | "playing" | "finished";
  players: Player[];
  turn: number; // index into players
  dice: number | null; // value waiting to be used, or null
  sixes: number;
  tokens: Partial<Record<Color, number[]>>;
  ranking: string[]; // player ids, in finishing order
  lastRoll: { by: string; value: number; n: number } | null;
  lastMove: { color: Color; token: number; n: number } | null;
  // Last capture, so every phone can play the "sent home" animation.
  lastCapture: { n: number; by: Color; victim: Color; byName: string; victimName: string; style: number } | null;
  // People who arrived while a game was on. The host can let them in, or they join next round.
  waiting: Player[];
  log: string[];
  version: number;
  updatedAt: number;
};

export type PublicPlayer = Omit<Player, "secret"> & { online: boolean };
export type PublicRoom = Omit<Room, "players" | "waiting"> & { players: PublicPlayer[]; waiting: PublicPlayer[] };

// Everyone plays at one shared table, so there's only ever one room.
export const TABLE = "TABLE";

const MAX_PLAYERS = 4;
const ROOM_TTL_SEC = 6 * 60 * 60; // rooms disappear after 6 hours of no activity

const roomKey = (code: string) => `ludo:room:${String(code).toUpperCase()}`;
const seenKey = (code: string) => `ludo:seen:${String(code).toUpperCase()}`;
const reactKey = (code: string) => `ludo:react:${String(code).toUpperCase()}`;
type Seen = Record<string, string>;

export class GameError extends Error {
  constructor(message: string, public status = 400) {
    super(message);
  }
}

function touch(room: Room) {
  room.version++;
  room.updatedAt = Date.now();
}

function log(room: Room, text: string) {
  room.log.unshift(text);
  room.log.length = Math.min(room.log.length, 30);
}

function cleanName(name: unknown): string {
  const n = String(name ?? "").replace(/\s+/g, " ").trim().slice(0, 16);
  if (!n) throw new GameError("Please enter your name.");
  return n;
}

function newPlayer(name: string): Player {
  return { id: randomBytes(8).toString("hex"), secret: randomBytes(16).toString("hex"), name, color: null, lastSeen: Date.now() };
}

function lastSeenOf(p: Player, seen: Seen) {
  return Math.max(p.lastSeen, Number(seen[p.id] ?? 0));
}

/** Room as sent to phones: no secrets, plus who is online. */
export async function toPublic(room: Room): Promise<PublicRoom> {
  const seen = await kvHashGetAll(seenKey(room.code));
  const now = Date.now();
  const pub = (list: Player[]) =>
    list.map(({ secret: _s, ...p }) => ({ ...p, online: now - lastSeenOf(p as Player, seen) < 12000 }));
  return { ...room, players: pub(room.players), waiting: pub(room.waiting ?? []) };
}

export async function getRoom(code: string): Promise<Room> {
  const raw = await kvGet(roomKey(code));
  if (!raw) throw new GameError("Room not found. Check the code.", 404);
  const room = JSON.parse(raw) as Room;
  room.waiting ??= [];
  return room;
}

/** Called on every poll, so it's kept separate from the room to avoid write clashes. */
export async function seen(code: string, playerId: string | null) {
  if (!playerId) return;
  await kvHashSet(seenKey(code), playerId, String(Date.now()), ROOM_TTL_SEC);
}

/** Load, change and save a room. Retries if another phone saved at the same moment. */
async function update<T>(code: string, change: (room: Room, seen: Seen) => T | "deleted"): Promise<{ room: Room; result: T | "deleted" }> {
  for (let attempt = 0; attempt < 8; attempt++) {
    const room = await getRoom(code);
    const before = room.version;
    const seen = await kvHashGetAll(seenKey(code));
    const result = change(room, seen);
    if (result === "deleted") {
      await kvDel(roomKey(code));
      await kvDel(seenKey(code));
      return { room, result };
    }
    const saved = await kvSaveIfVersion(roomKey(code), JSON.stringify(room), before, ROOM_TTL_SEC);
    if (saved === 1) return { room, result };
    if (saved === -1) throw new GameError("Room not found. Check the code.", 404);
    await new Promise((r) => setTimeout(r, 20 + Math.random() * 60));
  }
  throw new GameError("The game is busy, try again.", 409);
}

/**
 * Join the shared table. Sets it up if nobody's there yet (first person is host).
 * If a game is already on, or the table is full, you're added to the waiting list.
 */
export async function joinTable(name: unknown) {
  const clean = cleanName(name);
  for (let i = 0; i < 4; i++) {
    const player = newPlayer(clean);
    const fresh = newRoom(TABLE, player);
    if (await kvCreate(roomKey(TABLE), JSON.stringify(fresh), ROOM_TTL_SEC)) return { room: fresh, player };
    try {
      const { room, result } = await update(TABLE, (room) => addPlayer(room, clean));
      return { room, player: result as Player };
    } catch (err) {
      // The table was cleared between the two steps; go round and set it up again.
      if (!(err instanceof GameError && err.status === 404)) throw err;
    }
  }
  throw new GameError("Couldn't join right now, try again.", 500);
}

function newRoom(code: string, player: Player): Room {
  return {
    code,
    hostId: player.id,
    status: "lobby",
    players: [player],
    turn: 0,
    dice: null,
    sixes: 0,
    tokens: {},
    ranking: [],
    lastRoll: null,
    lastMove: null,
    lastCapture: null,
    waiting: [],
    log: [`${player.name} opened the table`],
    version: 1,
    updatedAt: Date.now(),
  };
}

function addPlayer(room: Room, clean: string): Player {
  const taken = [...room.players, ...room.waiting].some((p) => p.name.toLowerCase() === clean.toLowerCase());
  if (taken) throw new GameError("Someone here is already using that name. Try adding an initial.");
  const player = newPlayer(clean);
  if (room.status === "lobby" && room.players.length < MAX_PLAYERS) {
    room.players.push(player);
    if (!room.players.some((p) => p.id === room.hostId)) room.hostId = player.id;
    log(room, `${player.name} joined`);
  } else {
    room.waiting.push(player);
    log(room, `${player.name} would like to join`);
  }
  touch(room);
  return player;
}

/** Move people from the waiting list onto the table, up to 4 players. */
function seatWaiting(room: Room) {
  while (room.waiting.length && room.players.length < MAX_PLAYERS) {
    const p = room.waiting.shift()!;
    room.players.push(p);
    log(room, `${p.name} joined`);
  }
}

function auth(room: Room, playerId: unknown, secret: unknown): Player {
  const p = [...room.players, ...room.waiting].find((x) => x.id === playerId && x.secret === secret);
  if (!p) throw new GameError("You are not in this room.", 403);
  p.lastSeen = Date.now();
  return p;
}

function current(room: Room): Player {
  return room.players[room.turn];
}

function stillPlaying(room: Room): Player[] {
  return room.players.filter((p) => !room.ranking.includes(p.id));
}

function nextTurn(room: Room) {
  room.dice = null;
  room.sixes = 0;
  if (stillPlaying(room).length <= 1) return;
  do {
    room.turn = (room.turn + 1) % room.players.length;
  } while (room.ranking.includes(current(room).id));
}

function startGame(room: Room) {
  const colors = COLORS_FOR_COUNT[room.players.length];
  room.players.forEach((p, i) => (p.color = colors[i]));
  room.tokens = {};
  for (const c of colors) room.tokens[c] = [BASE, BASE, BASE, BASE];
  room.status = "playing";
  room.turn = 0;
  room.dice = null;
  room.sixes = 0;
  room.ranking = [];
  room.lastRoll = null;
  room.lastMove = null;
}

export type Action =
  | { type: "start" }
  | { type: "roll" }
  | { type: "move"; token: number }
  | { type: "restart" }
  | { type: "skip" }
  | { type: "kick"; target: string }
  | { type: "admit"; target: string }
  | { type: "end" }
  | { type: "leave" };

export async function act(code: string, playerId: unknown, secret: unknown, action: Action): Promise<Room> {
  const { room } = await update(code, (room, seen) => applyAction(room, seen, playerId, secret, action));
  return room;
}

function applyAction(room: Room, seen: Seen, playerId: unknown, secret: unknown, action: Action): "deleted" | void {
  const me = auth(room, playerId, secret);
  const isWaiting = room.waiting.some((p) => p.id === me.id);
  if (isWaiting && action.type !== "leave") throw new GameError("Hang tight, the host hasn't let you in yet.");

  // If the host has gone quiet for 30s, the next person to act takes over as host.
  const host = room.players.find((p) => p.id === room.hostId);
  if (!isWaiting && (!host || Date.now() - lastSeenOf(host, seen) > 30000) && me.id !== room.hostId) {
    if (action.type === "start" || action.type === "end" || action.type === "restart" || action.type === "admit") {
      room.hostId = me.id;
      log(room, `${me.name} is now the host`);
    }
  }
  const isHost = me.id === room.hostId;

  switch (action.type) {
    case "start": {
      if (!isHost) throw new GameError("Only the host can start the game.");
      if (room.status !== "lobby") throw new GameError("The game has already started.");
      if (room.players.length < 2) throw new GameError("You need at least 2 players.");
      startGame(room);
      log(room, `Game started! ${current(room).name} goes first`);
      break;
    }

    case "restart": {
      if (!isHost) throw new GameError("Only the host can restart.");
      room.status = "lobby";
      room.players.forEach((p) => (p.color = null));
      room.tokens = {};
      room.dice = null;
      room.ranking = [];
      seatWaiting(room);
      log(room, "Back to the lobby for a new game");
      break;
    }

    case "end": {
      if (!isHost) throw new GameError("Only the host can end the game.");
      if (room.status === "lobby") throw new GameError("There's no game running.");
      room.status = "lobby";
      room.players.forEach((p) => (p.color = null));
      room.tokens = {};
      room.dice = null;
      room.ranking = [];
      seatWaiting(room);
      log(room, `${me.name} ended the game`);
      break;
    }

    case "admit": {
      if (!isHost) throw new GameError("Only the host can let people in.");
      const p = room.waiting.find((x) => x.id === action.target);
      if (!p) throw new GameError("They're not waiting any more.");
      if (room.players.length >= MAX_PLAYERS) throw new GameError("The table is full (4 players max).");
      if (room.status === "playing") {
        const free = COLORS.find((c) => !room.players.some((x) => x.color === c));
        if (!free) throw new GameError("There's no free colour left.");
        p.color = free;
        room.tokens[free] = [BASE, BASE, BASE, BASE];
      }
      room.waiting = room.waiting.filter((x) => x.id !== p.id);
      room.players.push(p);
      log(room, `${p.name} joined the game`);
      break;
    }

    case "kick": {
      if (!isHost) throw new GameError("Only the host can remove players.");
      if (room.status !== "lobby") throw new GameError("You can only remove players before the game starts.");
      const target = room.players.find((p) => p.id === action.target);
      if (!target || target.id === me.id) throw new GameError("Can't remove that player.");
      room.players = room.players.filter((p) => p.id !== target.id);
      log(room, `${target.name} was removed`);
      break;
    }

    case "leave": {
      if (isWaiting) {
        room.waiting = room.waiting.filter((p) => p.id !== me.id);
        log(room, `${me.name} stopped waiting`);
        break;
      }
      if (room.status !== "lobby") throw new GameError("You can't leave in the middle of a game.");
      room.players = room.players.filter((p) => p.id !== me.id);
      log(room, `${me.name} left`);
      seatWaiting(room);
      if (room.players.length === 0) return "deleted";
      if (isHost || !room.players.some((p) => p.id === room.hostId)) room.hostId = room.players[0].id;
      break;
    }

    case "skip": {
      if (room.status !== "playing") throw new GameError("The game isn't running.");
      const cur = current(room);
      const curOffline = Date.now() - lastSeenOf(cur, seen) > 20000;
      if (!isHost && !curOffline) throw new GameError("Only the host can skip a turn.");
      log(room, `${cur.name}'s turn was skipped`);
      nextTurn(room);
      break;
    }

    case "roll": {
      if (room.status !== "playing") throw new GameError("The game isn't running.");
      if (current(room).id !== me.id) throw new GameError("It's not your turn.");
      if (room.dice !== null) throw new GameError("Move a pin first.");
      const value = randomInt(1, 7);
      room.lastRoll = { by: me.id, value, n: (room.lastRoll?.n ?? 0) + 1 };
      const color = me.color!;
      if (value === 6) room.sixes++;
      if (room.sixes === 3) {
        log(room, `${me.name} rolled three 6s in a row and loses the turn`);
        nextTurn(room);
        break;
      }
      const options = movableTokens(room.tokens[color]!, value);
      if (options.length === 0) {
        log(room, `${me.name} rolled ${value}, no moves`);
        nextTurn(room);
      } else {
        room.dice = value;
        log(room, `${me.name} rolled ${value}`);
      }
      break;
    }

    case "move": {
      if (room.status !== "playing") throw new GameError("The game isn't running.");
      if (current(room).id !== me.id) throw new GameError("It's not your turn.");
      if (room.dice === null) throw new GameError("Roll the dice first.");
      const color = me.color!;
      const mine = room.tokens[color]!;
      const i = Number(action.token);
      const dice = room.dice;
      if (!movableTokens(mine, dice).includes(i)) throw new GameError("That pin can't move.");

      const to = mine[i] === BASE ? 0 : mine[i] + dice;
      mine[i] = to;
      room.lastMove = { color, token: i, n: (room.lastMove?.n ?? 0) + 1 };

      let captured = false;
      const square = trackIndex(color, to);
      if (square !== null && !SAFE.has(square)) {
        for (const other of room.players) {
          if (!other.color || other.color === color) continue;
          const theirs = room.tokens[other.color]!;
          theirs.forEach((p, j) => {
            if (p >= 0 && p <= LAST_TRACK && trackIndex(other.color!, p) === square) {
              theirs[j] = BASE;
              if (!captured) {
                room.lastCapture = {
                  n: (room.lastCapture?.n ?? 0) + 1,
                  by: color,
                  victim: other.color!,
                  byName: me.name,
                  victimName: other.name,
                  style: randomInt(3),
                };
              }
              captured = true;
              log(room, `💥 ${me.name} captured ${other.name}'s pin!`);
            }
          });
        }
      }

      const reachedHome = to === FINISH;
      if (reachedHome) log(room, `🏠 ${me.name} got a pin home`);

      if (mine.every((p) => p === FINISH)) {
        room.ranking.push(me.id);
        log(room, `🏆 ${me.name} finished in place ${room.ranking.length}!`);
        const left = stillPlaying(room);
        if (left.length <= 1) {
          if (left[0]) room.ranking.push(left[0].id);
          room.status = "finished";
          room.dice = null;
          break;
        }
        nextTurn(room);
        break;
      }

      if (dice === 6 || captured || reachedHome) {
        room.dice = null; // same player rolls again
      } else {
        nextTurn(room);
      }
      break;
    }

    default:
      throw new GameError("Unknown action.");
  }

  touch(room);
}

/* ---------- Emoji reactions (kept apart from the room so spamming never clashes with moves) ---------- */

export async function addReaction(code: string, playerId: unknown, secret: unknown, emoji: unknown, id: unknown) {
  const room = await getRoom(code);
  const p = room.players.find((x) => x.id === playerId && x.secret === secret);
  if (!p) throw new GameError("You are not in this game.", 403);
  if (!p.color) throw new GameError("Reactions work once the game has started.");
  if (!EMOJIS.includes(emoji as (typeof EMOJIS)[number])) throw new GameError("Unknown emoji.");
  const r: Reaction = {
    id: String(id ?? "").slice(0, 24) || randomBytes(6).toString("hex"),
    color: p.color,
    emoji: emoji as string,
    t: Date.now(),
  };
  await kvListPush(reactKey(code), JSON.stringify(r), 40, 600);
}

/** Reactions from the last few seconds, oldest first. */
export async function recentReactions(code: string): Promise<Reaction[]> {
  const since = Date.now() - 5000;
  const list = await kvListRange(reactKey(code), 40);
  return list
    .map((x) => JSON.parse(x) as Reaction)
    .filter((r) => r.t > since)
    .reverse();
}

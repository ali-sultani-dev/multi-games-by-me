// In-memory game rooms. Rooms live as long as the server process runs,
// so run this on one Node server (npm start), not on serverless hosting.
import { randomBytes, randomInt } from "crypto";
import {
  BASE,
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
  log: string[];
  version: number;
  updatedAt: number;
};

export type PublicPlayer = Omit<Player, "secret"> & { online: boolean };
export type PublicRoom = Omit<Room, "players"> & { players: PublicPlayer[] };

const MAX_PLAYERS = 4;
const ROOM_TTL = 6 * 60 * 60 * 1000;
const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ";

const g = globalThis as unknown as { __ludoRooms?: Map<string, Room> };
const rooms: Map<string, Room> = (g.__ludoRooms ??= new Map());

export class GameError extends Error {
  constructor(message: string, public status = 400) {
    super(message);
  }
}

function cleanup() {
  const now = Date.now();
  for (const [code, room] of rooms) if (now - room.updatedAt > ROOM_TTL) rooms.delete(code);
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

export function toPublic(room: Room): PublicRoom {
  const now = Date.now();
  return {
    ...room,
    players: room.players.map(({ secret: _s, ...p }) => ({ ...p, online: now - p.lastSeen < 12000 })),
  };
}

export function getRoom(code: string): Room {
  cleanup();
  const room = rooms.get(String(code).toUpperCase());
  if (!room) throw new GameError("Room not found. Check the code.", 404);
  return room;
}

export function seen(room: Room, playerId: string | null) {
  const p = room.players.find((x) => x.id === playerId);
  if (p) p.lastSeen = Date.now();
}

export function createRoom(name: unknown) {
  cleanup();
  const player = newPlayer(cleanName(name));
  let code = "";
  do {
    code = Array.from({ length: 4 }, () => CODE_CHARS[randomInt(CODE_CHARS.length)]).join("");
  } while (rooms.has(code));
  const room: Room = {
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
    log: [`${player.name} created the room`],
    version: 1,
    updatedAt: Date.now(),
  };
  rooms.set(code, room);
  return { room, player };
}

export function joinRoom(code: string, name: unknown) {
  const room = getRoom(code);
  const clean = cleanName(name);
  if (room.status !== "lobby") throw new GameError("This game has already started.");
  if (room.players.length >= MAX_PLAYERS) throw new GameError("This room is full (4 players max).");
  if (room.players.some((p) => p.name.toLowerCase() === clean.toLowerCase()))
    throw new GameError("Someone in this room already has that name.");
  const player = newPlayer(clean);
  room.players.push(player);
  log(room, `${player.name} joined`);
  touch(room);
  return { room, player };
}

function auth(room: Room, playerId: unknown, secret: unknown): Player {
  const p = room.players.find((x) => x.id === playerId && x.secret === secret);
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
  | { type: "leave" };

export function act(code: string, playerId: unknown, secret: unknown, action: Action): Room {
  const room = getRoom(code);
  const me = auth(room, playerId, secret);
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
      log(room, "Back to the lobby for a new game");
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
      if (room.status !== "lobby") throw new GameError("You can't leave in the middle of a game.");
      room.players = room.players.filter((p) => p.id !== me.id);
      log(room, `${me.name} left`);
      if (room.players.length === 0) {
        rooms.delete(room.code);
        return room;
      }
      if (isHost) room.hostId = room.players[0].id;
      break;
    }

    case "skip": {
      if (room.status !== "playing") throw new GameError("The game isn't running.");
      const cur = current(room);
      const curOffline = Date.now() - cur.lastSeen > 20000;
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
  return room;
}

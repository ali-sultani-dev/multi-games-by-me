// Tiny storage layer for game rooms.
// Uses Redis when REDIS_URL is set (needed on Vercel), otherwise keeps data in memory.
import { createClient } from "redis";

type Client = ReturnType<typeof createClient>;

const g = globalThis as unknown as {
  __ludoRedis?: Promise<Client>;
  __ludoMem?: Map<string, { value: string; expires: number }>;
  __ludoMemHash?: Map<string, Record<string, string>>;
};

const URL = process.env.REDIS_URL;

function redis(): Promise<Client> {
  if (!g.__ludoRedis) {
    const client = createClient({ url: URL });
    client.on("error", (err) => console.error("Redis error", err));
    g.__ludoRedis = client.connect().catch((err) => {
      g.__ludoRedis = undefined; // try again next request
      throw err;
    }) as Promise<Client>;
  }
  return g.__ludoRedis;
}

const mem = (g.__ludoMem ??= new Map());
const memHash = (g.__ludoMemHash ??= new Map());

function memGet(key: string) {
  const e = mem.get(key);
  if (!e) return null;
  if (e.expires < Date.now()) {
    mem.delete(key);
    return null;
  }
  return e.value;
}

export async function kvGet(key: string): Promise<string | null> {
  if (!URL) return memGet(key);
  return (await redis()).get(key);
}

/** Create only if the key doesn't exist yet. Returns true if it was created. */
export async function kvCreate(key: string, value: string, ttlSec: number): Promise<boolean> {
  if (!URL) {
    if (memGet(key) !== null) return false;
    mem.set(key, { value, expires: Date.now() + ttlSec * 1000 });
    return true;
  }
  const res = await (await redis()).set(key, value, { EX: ttlSec, NX: true });
  return res === "OK";
}

// Saves only if nobody else saved a newer version in the meantime.
const CAS_SCRIPT = `
local cur = redis.call('GET', KEYS[1])
if not cur then return -1 end
local v = cjson.decode(cur).version
if tonumber(v) ~= tonumber(ARGV[2]) then return 0 end
redis.call('SET', KEYS[1], ARGV[1], 'EX', tonumber(ARGV[3]))
return 1
`;

/** Compare-and-set on the JSON "version" field. 1 = saved, 0 = someone else saved first, -1 = gone. */
export async function kvSaveIfVersion(key: string, value: string, expectedVersion: number, ttlSec: number): Promise<number> {
  if (!URL) {
    const cur = memGet(key);
    if (cur === null) return -1;
    if (JSON.parse(cur).version !== expectedVersion) return 0;
    mem.set(key, { value, expires: Date.now() + ttlSec * 1000 });
    return 1;
  }
  const res = await (await redis()).eval(CAS_SCRIPT, {
    keys: [key],
    arguments: [value, String(expectedVersion), String(ttlSec)],
  });
  return Number(res);
}

export async function kvDel(key: string) {
  if (!URL) {
    mem.delete(key);
    memHash.delete(key);
    return;
  }
  await (await redis()).del(key);
}

export async function kvHashSet(key: string, field: string, value: string, ttlSec: number) {
  if (!URL) {
    memHash.set(key, { ...(memHash.get(key) ?? {}), [field]: value });
    return;
  }
  const c = await redis();
  await c.hSet(key, field, value);
  await c.expire(key, ttlSec);
}

export async function kvHashGetAll(key: string): Promise<Record<string, string>> {
  if (!URL) return memHash.get(key) ?? {};
  return (await redis()).hGetAll(key);
}

/** Push to the front of a list, keep only the newest `keep` items. */
export async function kvListPush(key: string, value: string, keep: number, ttlSec: number) {
  if (!URL) {
    const cur = memGet(key);
    const list: string[] = cur ? JSON.parse(cur) : [];
    list.unshift(value);
    mem.set(key, { value: JSON.stringify(list.slice(0, keep)), expires: Date.now() + ttlSec * 1000 });
    return;
  }
  const c = await redis();
  await c.lPush(key, value);
  await c.lTrim(key, 0, keep - 1);
  await c.expire(key, ttlSec);
}

export async function kvListRange(key: string, count: number): Promise<string[]> {
  if (!URL) {
    const cur = memGet(key);
    return cur ? (JSON.parse(cur) as string[]).slice(0, count) : [];
  }
  return (await redis()).lRange(key, 0, count - 1);
}

import "server-only";
import { Redis } from "@upstash/redis";
import { GameState } from "@/lib/engine";

/**
 * Stato condiviso su Upstash Redis.
 *   game:{code}   → JSON di GameState
 *   game:{code}:v → version
 * Scrittura con controllo di concorrenza (script Lua): salva solo se la
 * versione è ancora quella letta. Senza variabili d'ambiente usa una Map in
 * memoria (solo per lo sviluppo in locale).
 */

const TTL_SECONDS = 60 * 60 * 24 * 30; // le partite spariscono dopo 30 giorni

// Scrive solo se game:{code}:v vale ancora ARGV[1] ("" = la partita non esiste ancora).
const CAS = `
local cur = redis.call('GET', KEYS[2])
if cur == false then cur = '' end
if cur ~= ARGV[1] then return 0 end
redis.call('SET', KEYS[1], ARGV[2], 'EX', ARGV[4])
redis.call('SET', KEYS[2], ARGV[3], 'EX', ARGV[4])
return 1
`;

const key = (code: string) => `game:${code}`;
const vkey = (code: string) => `game:${code}:v`;

export interface Loaded {
  state: GameState;
  /** Versione letta (stringa, così com'è in Redis) */
  v: string;
}

interface Store {
  load(code: string): Promise<Loaded | null>;
  /** true se salvato, false se qualcun altro ha scritto nel frattempo */
  save(code: string, expectedV: string, next: GameState): Promise<boolean>;
}

function redisStore(url: string, token: string): Store {
  const redis = new Redis({ url, token, automaticDeserialization: false });
  return {
    async load(code) {
      const [raw, v] = await redis.mget<(string | null)[]>(key(code), vkey(code));
      if (!raw) return null;
      return { state: JSON.parse(raw) as GameState, v: v ?? "" };
    },
    async save(code, expectedV, next) {
      const r = await redis.eval(CAS, [key(code), vkey(code)], [
        expectedV,
        JSON.stringify(next),
        String(next.version),
        String(TTL_SECONDS),
      ]);
      return Number(r) === 1;
    },
  };
}

function memoryStore(): Store {
  const g = globalThis as unknown as { __fsMem?: Map<string, { json: string; v: string }> };
  const mem = (g.__fsMem ??= new Map());
  return {
    async load(code) {
      const e = mem.get(code);
      return e ? { state: JSON.parse(e.json) as GameState, v: e.v } : null;
    },
    async save(code, expectedV, next) {
      if ((mem.get(code)?.v ?? "") !== expectedV) return false;
      mem.set(code, { json: JSON.stringify(next), v: String(next.version) });
      return true;
    },
  };
}

let store: Store | undefined;

export function getStore(): Store {
  if (store) return store;
  const url = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
  if (url && token) store = redisStore(url, token);
  else if (process.env.VERCEL)
    throw new Error("Database non collegato: aggiungi Upstash Redis al progetto su Vercel e rifai il deploy");
  else {
    console.warn("[fanta-serata] Nessun Redis configurato: uso la memoria (solo sviluppo)");
    store = memoryStore();
  }
  return store;
}

export class ConflictError extends Error {}

/**
 * Legge, applica `fn`, salva solo se nessuno ha scritto nel frattempo.
 * Altrimenti rilegge e riprova (massimo 5 volte).
 */
export async function updateGame(code: string, fn: (s: GameState) => GameState): Promise<GameState | null> {
  const st = getStore();
  for (let i = 0; i < 5; i++) {
    const cur = await st.load(code);
    if (!cur) return null;
    const next = fn(cur.state);
    if (await st.save(code, cur.v, next)) return next;
    await new Promise((r) => setTimeout(r, 20 + Math.random() * 60 * (i + 1)));
  }
  throw new ConflictError("Troppe azioni insieme: riprova");
}

/** Salva una partita nuova; false se il codice è già usato. */
export async function createIfAbsent(s: GameState): Promise<boolean> {
  return getStore().save(s.code, "", s);
}

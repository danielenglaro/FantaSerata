import { NextRequest } from "next/server";
import { GameConfig, applyAction, createGame, newGameCode } from "@/lib/engine";
import { addSerataPack } from "@/lib/serata-pack";
import { createIfAbsent } from "@/server/store";
import { err, handleError, json } from "@/server/http";

export const dynamic = "force-dynamic";

const num = (v: unknown, min: number, max: number) => {
  const n = Math.floor(Number(v));
  return Number.isFinite(n) && n >= min && n <= max ? n : undefined;
};

/** Crea una partita: { players, guests, config?, loadPack? } → { code } */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const players: string[] = (Array.isArray(body.players) ? body.players : []).map((p: unknown) => String(p ?? "").trim()).filter(Boolean);
    const guests: string[] = (Array.isArray(body.guests) ? body.guests : []).map((g: unknown) => String(g ?? ""));
    if (players.length < 2) return err("Servono almeno 2 giocatori");
    if (players.length > 10) return err("Massimo 10 giocatori");

    const c = body.config ?? {};
    const config: Partial<GameConfig> = {};
    const start = num(c.startingBalance, 100, 1_000_000);
    const max = num(c.maxStakePerMarket, 10, 1_000_000);
    const seed = num(c.houseSeedPerOutcome, 0, 100_000);
    if (start !== undefined) config.startingBalance = start;
    if (max !== undefined) config.maxStakePerMarket = max;
    if (seed !== undefined) config.houseSeedPerOutcome = seed;
    if (typeof c.hiddenBets === "boolean") config.hiddenBets = c.hiddenBets;

    const now = Date.now();
    for (let attempt = 0; attempt < 5; attempt++) {
      let s = createGame(newGameCode(), config, guests);
      players.forEach((name, i) => {
        s = applyAction(s, { type: "join", at: now, playerId: `p${i + 1}`, name });
      });
      if (body.loadPack) s = addSerataPack(s, now);
      if (await createIfAbsent(s)) return json({ code: s.code });
    }
    return err("Non riesco a creare la partita, riprova", 500);
  } catch (e) {
    return handleError(e);
  }
}

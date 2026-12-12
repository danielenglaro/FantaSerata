import { NextRequest } from "next/server";
import { viewFor } from "@/lib/view";
import { getStore } from "@/server/store";
import { err, handleError, json, normCode, playerFor } from "@/server/http";

export const dynamic = "force-dynamic";

/** Stato filtrato per chi chiede. Senza login: solo un riassunto per la schermata d'accesso. */
export async function GET(_req: NextRequest, ctx: { params: Promise<{ code: string }> }) {
  try {
    const code = normCode((await ctx.params).code);
    const cur = await getStore().load(code);
    if (!cur) return err("Partita non trovata", 404);
    const me = await playerFor(code);
    const s = cur.state;
    if (!me || !s.players.some((p) => p.id === me))
      return json({ me: null, summary: { code: s.code, players: s.players.length, markets: s.markets.length } });
    return json(viewFor(s, me, Date.now()));
  } catch (e) {
    return handleError(e);
  }
}

import { NextRequest } from "next/server";
import { applyRemoteAction, sanitizeAction } from "@/lib/remote";
import { viewFor } from "@/lib/view";
import { updateGame } from "@/server/store";
import { err, handleError, json, normCode, playerFor } from "@/server/http";

export const dynamic = "force-dynamic";

/** Body { action }: chi agisce è sempre il giocatore del cookie. */
export async function POST(req: NextRequest, ctx: { params: Promise<{ code: string }> }) {
  try {
    const code = normCode((await ctx.params).code);
    const me = await playerFor(code);
    if (!me) return err("Devi entrare col tuo nome", 401);
    const body = await req.json().catch(() => ({}));
    const action = sanitizeAction(body.action, me); // una volta sola: gli id restano uguali nei tentativi
    const next = await updateGame(code, (s) => applyRemoteAction(s, action, me, Date.now()));
    if (!next) return err("Partita non trovata", 404);
    return json(viewFor(next, me, Date.now()));
  } catch (e) {
    return handleError(e);
  }
}

import { NextRequest } from "next/server";
import { findPlayerByName } from "@/lib/engine";
import { getStore } from "@/server/store";
import { COOKIE, err, handleError, json, normCode } from "@/server/http";

export const dynamic = "force-dynamic";

/** { code, name } → imposta il cookie fs_player = {code}:{playerId} */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const code = normCode(body.code);
    const cur = await getStore().load(code);
    if (!cur) return err("Partita non trovata", 404);
    const p = findPlayerByName(cur.state, String(body.name ?? ""));
    if (!p) return err("Nessun giocatore con questo nome", 404);
    const res = json({ ok: true, me: p.id, name: p.name });
    res.cookies.set(COOKIE, `${code}:${p.id}`, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 60 * 60 * 24 * 30,
    });
    return res;
  } catch (e) {
    return handleError(e);
  }
}

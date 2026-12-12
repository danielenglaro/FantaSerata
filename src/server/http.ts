import "server-only";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { GameError } from "@/lib/engine";
import { ConflictError } from "./store";

export const COOKIE = "fs_player";

export const normCode = (c: string) => String(c || "").trim().toUpperCase();

/** Id del giocatore loggato in questa partita, dal cookie `{code}:{playerId}`. */
export async function playerFor(code: string): Promise<string | null> {
  const raw = (await cookies()).get(COOKIE)?.value;
  if (!raw) return null;
  const i = raw.indexOf(":");
  if (i < 0 || raw.slice(0, i) !== code) return null;
  return raw.slice(i + 1) || null;
}

export const json = (data: unknown, status = 200) =>
  NextResponse.json(data, { status, headers: { "Cache-Control": "no-store" } });

export const err = (message: string, status = 400) => json({ error: message }, status);

export function handleError(e: unknown) {
  if (e instanceof GameError) return err(e.message, 400);
  if (e instanceof ConflictError) return err(e.message, 409);
  console.error(e);
  return err((e as Error)?.message || "Errore del server", 500);
}

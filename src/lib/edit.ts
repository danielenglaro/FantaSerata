/**
 * Modifica di un mercato esistente. Non cambia le regole del motore:
 *  - solo se nessuno ci ha ancora puntato (altrimenti cambierebbe il
 *    significato delle puntate già fatte);
 *  - un mercato scritto da un giocatore lo modifica solo chi l'ha scritto,
 *    quelli pronti dell'app ("system") chiunque.
 * Opzioni e linea vengono validate dal motore stesso (createMarket).
 */
import { GameError, GameState, MarketId, PlayerId, applyAction, syncClock } from "./engine";

export interface EditMarket {
  type: "editMarket";
  at: number;
  by: PlayerId;
  marketId: MarketId;
  title: string;
  /** Solo per "choice" */
  options?: string[];
  /** Solo per "overunder" */
  line?: number;
}

const fail = (msg: string): never => {
  throw new GameError(msg);
};

/** Modifica e cancellazione: solo senza puntate, e solo chi l'ha scritto (quelli pronti: chiunque). */
export function assertCanManage(s: GameState, marketId: MarketId, by: PlayerId, verb: "modificare" | "cancellare" = "modificare") {
  const m = s.markets.find((x) => x.id === marketId) ?? fail("Mercato sconosciuto");
  if (m.status === "resolved" || m.status === "void") fail("Mercato già chiuso");
  if (m.createdBy !== "system" && m.createdBy !== by) fail(`Solo chi ha scritto il mercato può ${verb.slice(0, -1)}lo`);
  if (s.bets.some((b) => b.marketId === m.id)) fail(`Ci sono già puntate: il mercato non si può più ${verb}`);
  return m;
}

export function editMarket(prev: GameState, a: EditMarket): GameState {
  const s: GameState = structuredClone(syncClock(prev, a.at));
  const who = s.players.find((p) => p.id === a.by) ?? fail("Giocatore sconosciuto");
  const m = assertCanManage(s, a.marketId, a.by);

  const title = String(a.title ?? "").trim();
  if (!title) fail("Serve una domanda");

  const cleanOpts = (a.options ?? []).map((o) => String(o).trim()).filter(Boolean);
  const optsChanged =
    m.kind === "choice" && a.options !== undefined &&
    cleanOpts.join("\n") !== m.outcomes.map((o) => o.label).join("\n");
  const lineChanged = m.kind === "overunder" && a.line !== undefined && a.line !== m.line;
  const titleChanged = title !== m.title;

  if (!titleChanged && !optsChanged && !lineChanged) fail("Niente da modificare");

  if (optsChanged || lineChanged) {
    // Il motore valida e costruisce gli esiti come per un mercato nuovo
    const tmp = applyAction(
      { ...s, markets: [], bets: [], log: [] },
      { type: "createMarket", at: a.at, by: a.by, marketId: m.id, title, kind: m.kind, options: cleanOpts, line: a.line },
    );
    const built = tmp.markets[0];
    m.outcomes = built.outcomes;
    m.line = built.line;
    m.proposal = undefined; // gli esiti sono cambiati: si rivota
  }

  const old = m.title;
  m.title = title;
  s.log.push({ at: a.at, text: titleChanged ? `${who.name} modifica: “${old}” → “${title}”` : `${who.name} modifica le opzioni — ${title}` });
  s.version += 1;
  return s;
}

export interface DeleteMarket {
  type: "deleteMarket";
  at: number;
  by: PlayerId;
  marketId: MarketId;
}

/**
 * Cancella un mercato senza puntate. Se è ancora aperto passa dal motore;
 * se le puntate sono già chiuse (orario, primo conteggio di un over/under)
 * lo toglie qui: senza puntate non c'è niente da rimborsare.
 */
export function deleteMarket(prev: GameState, a: DeleteMarket): GameState {
  const m = assertCanManage(syncClock(prev, a.at), a.marketId, a.by, "cancellare");
  if (m.status === "open") return applyAction(prev, a);
  const who = prev.players.find((p) => p.id === a.by) ?? fail("Giocatore sconosciuto");
  const s: GameState = structuredClone(prev);
  s.markets = s.markets.filter((x) => x.id !== m.id);
  s.log.push({ at: a.at, text: `${who.name} cancella: “${m.title}”` });
  s.version += 1;
  return s;
}

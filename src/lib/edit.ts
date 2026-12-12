/**
 * Modifica di un mercato esistente. Non cambia le regole del motore:
 *  - la domanda si può correggere finché il mercato non è deciso;
 *  - opzioni e linea solo se nessuno ha ancora puntato (altrimenti
 *    cambierebbe il significato delle puntate già fatte).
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

export function editMarket(prev: GameState, a: EditMarket): GameState {
  const s: GameState = structuredClone(syncClock(prev, a.at));
  const who = s.players.find((p) => p.id === a.by) ?? fail("Giocatore sconosciuto");
  const m = s.markets.find((x) => x.id === a.marketId) ?? fail("Mercato sconosciuto");
  if (m.status === "resolved" || m.status === "void") fail("Mercato già chiuso");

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
    if (s.bets.some((b) => b.marketId === m.id))
      fail("Ci sono già puntate: puoi cambiare solo la domanda");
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

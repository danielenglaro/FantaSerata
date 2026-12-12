/**
 * Mercati pronti per la cena a casa di Daniele (Englaro) con la famiglia di Ele.
 * Ospiti: Angela, Emidio, Alessandro, Daniela, Antonella. Giocatori: Daniele, Fra, Ele.
 * Elenco scelto da Daniele per la cena del 12/12/2026.
 */
import { Action, GameState, MarketKind, applyAction, newId } from "./engine";

export type PackItem =
  | { tag: string; kind: "yesno"; title: string }
  | { tag: string; kind: "choice"; title: string; options: string[] }
  | { tag: string; kind: "overunder"; title: string; line: number };

export const TAGS = ["Arrivo", "A tavola", "Argomenti", "Dolce e saluti", "Voto finale"] as const;

/**
 * @param guests  nomi degli ospiti (dallo stato della partita)
 * @param players nomi dei giocatori
 */
export function serataPack(guests: string[], players: string[]): PackItem[] {
  const G = guests;
  const GN = [...guests, "Nessuno"];
  const ALL = [...guests, ...players];
  const has = (n: string) => guests.includes(n);

  const items: (PackItem | false)[] = [
    // ── Arrivo
    { tag: "Arrivo", kind: "choice", title: "Chi entra per primo in casa?", options: G.filter((g) => !["Angela", "Emidio"].includes(g)) },
    { tag: "Arrivo", kind: "yesno", title: "Qualcuno commenta il quadro enorme di Monteporzio?" },

    // ── A tavola
    has("Antonella") && has("Daniela") && { tag: "A tavola", kind: "yesno", title: "Antonella e Daniela sono sedute vicine?" },
    { tag: "A tavola", kind: "choice", title: "Chi fa i complimenti al cibo per primo?", options: G },
    has("Angela") && { tag: "A tavola", kind: "overunder", title: "Quante volte Angela chiede “ne vuoi ancora?”", line: 4.5 },
    { tag: "A tavola", kind: "yesno", title: "Qualcuno chiede la ricetta?" },
    has("Emidio") && { tag: "A tavola", kind: "yesno", title: "Emidio dice di essere a dieta?" },
    { tag: "A tavola", kind: "choice", title: "Chi dice per primo di essere a dieta?", options: GN },
    { tag: "A tavola", kind: "yesno", title: "Si rovescia un bicchiere o si macchia la tovaglia?" },
    { tag: "A tavola", kind: "yesno", title: "Ci sarà un brindisi?" },

    // ── Argomenti
    { tag: "Argomenti", kind: "choice", title: "Primo argomento serio dopo i convenevoli", options: ["Lavoro", "Daniele ed Ele", "Casa e famiglia", "Viaggi", "Attualità o politica"] },
    has("Alessandro") && has("Emidio") && { tag: "Argomenti", kind: "yesno", title: "Alessandro ed Emidio scoprono una passione in comune?" },
    { tag: "Argomenti", kind: "yesno", title: "Si scopre una conoscenza in comune (una persona)?" },
    { tag: "Argomenti", kind: "yesno", title: "Esce l'argomento casa (andare a vivere insieme)?" },
    { tag: "Argomenti", kind: "yesno", title: "Si finisce a parlare di come vi siete conosciuti?" },
    { tag: "Argomenti", kind: "yesno", title: "Si parla di matrimonio (anche per scherzo)?" },
    { tag: "Argomenti", kind: "yesno", title: "Qualcuno chiede a Fra se è fidanzato?" },
    { tag: "Argomenti", kind: "yesno", title: "Si parla di Fra alle superiori, quando ha fatto fare la riunione per andare via da scuola (in realtà solo per farsi alzare i voti)?" },
    { tag: "Argomenti", kind: "choice", title: "Chi tira fuori per primo il telefono per mostrare delle foto?", options: GN },
    { tag: "Argomenti", kind: "yesno", title: "Escono foto di Daniele o Ele da piccoli?" },
    { tag: "Argomenti", kind: "choice", title: "Chi racconta per primo un aneddoto imbarazzante?", options: GN },
    { tag: "Argomenti", kind: "choice", title: "Su chi è il primo aneddoto imbarazzante?", options: [...players, "Nessuno"] },
    { tag: "Argomenti", kind: "yesno", title: "Si parla di calcio?" },
    { tag: "Argomenti", kind: "choice", title: "Chi inizia a parlare di calcio?", options: [...ALL, "Nessuno"] },
    { tag: "Argomenti", kind: "yesno", title: "Si parla di politica?" },
    { tag: "Argomenti", kind: "yesno", title: "Qualcuno cerca qualcosa su internet per risolvere una discussione?" },

    // ── Dolce e saluti
    { tag: "Dolce e saluti", kind: "choice", title: "Chi si offre per primo di aiutare a sparecchiare?", options: GN },
    { tag: "Dolce e saluti", kind: "choice", title: "Chi dice che Daniele deve suonare il piano?", options: [...ALL.filter((n) => n !== "Daniele"), "Nessuno"] },
    { tag: "Dolce e saluti", kind: "choice", title: "Chi propone per primo di andare a vedere la palestra?", options: [...ALL, "Nessuno"] },
    { tag: "Dolce e saluti", kind: "yesno", title: "Si propone di cantare?" },
    { tag: "Dolce e saluti", kind: "choice", title: "Chi propone di cantare?", options: [...ALL, "Nessuno"] },
    { tag: "Dolce e saluti", kind: "yesno", title: "Si fa una foto di gruppo?" },
    { tag: "Dolce e saluti", kind: "choice", title: "Chi fa per primo una foto?", options: [...ALL, "Nessuno"] },
    { tag: "Dolce e saluti", kind: "choice", title: "Chi dice per primo “dovremmo rifarlo”?", options: GN },
    { tag: "Dolce e saluti", kind: "yesno", title: "Qualcuno si scambia il numero di telefono?" },
    { tag: "Dolce e saluti", kind: "choice", title: "A che ora se ne vanno gli ospiti?", options: ["Prima delle 23", "Tra le 23 e mezzanotte", "Dopo mezzanotte"] },
    { tag: "Dolce e saluti", kind: "yesno", title: "Qualcuno torna indietro (anche in macchina) perché ha dimenticato qualcosa?" },

    // ── Voto finale (si decide a fine serata, a maggioranza tra voi)
    { tag: "Voto finale", kind: "choice", title: "Chi è l'ultimo ad alzarsi da tavola?", options: ALL },
  ];
  return items.filter((x): x is PackItem => !!x && (x.kind !== "choice" || x.options.length >= 2));
}

/** Mercati "live" da aprire al volo durante la cena (chiusura automatica). */
export function livePack(guests: string[]): (PackItem & { minutes: number })[] {
  return [
    { tag: "Live", kind: "yesno", title: "Questo aneddoto finisce con una risata generale?", minutes: 3 },
    { tag: "Live", kind: "yesno", title: "Questo argomento dura più di 10 minuti?", minutes: 2 },
    { tag: "Live", kind: "choice", title: "Chi cambia argomento per primo?", options: guests, minutes: 3 },
    { tag: "Live", kind: "yesno", title: "Questa discussione si chiude con “ognuno ha le sue idee”?", minutes: 3 },
    { tag: "Live", kind: "yesno", title: "Si parla di vacanze: qualcuno propone di farne una insieme?", minutes: 3 },
    { tag: "Live", kind: "yesno", title: "Qualcuno tira fuori il telefono entro 5 minuti?", minutes: 2 },
  ];
}

function toAction(item: PackItem, by: string, at: number, minutes?: number): Action {
  return {
    type: "createMarket",
    at,
    by,
    marketId: newId("m_"),
    title: item.title,
    kind: item.kind as MarketKind,
    tag: item.tag,
    options: item.kind === "choice" ? item.options : undefined,
    line: item.kind === "overunder" ? item.line : undefined,
    closesInMinutes: minutes,
  };
}

/**
 * Aggiunge i mercati pronti, creati dal banco. Si può chiamare anche a partita
 * iniziata: salta quelli già presenti (stesso titolo), quindi non crea doppioni.
 */
export function addSerataPack(state: GameState, at = Date.now()): GameState {
  const existing = new Set(state.markets.map((m) => m.title.toLowerCase()));
  const items = serataPack(state.guests, state.players.map((p) => p.name)).filter(
    (it) => !existing.has(it.title.toLowerCase()),
  );
  return items.reduce((s, it) => applyAction(s, toAction(it, "system", at)), state);
}

/** Apre un mercato live pronto. */
export function openLive(state: GameState, index: number, by: string, at = Date.now()): GameState {
  const item = livePack(state.guests)[index];
  if (!item) throw new Error("Mercato live sconosciuto");
  return applyAction(state, toAction(item, by, at, item.minutes));
}

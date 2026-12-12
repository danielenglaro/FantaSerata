/**
 * Mercati pronti per la cena a casa di Daniele (Englaro) con la famiglia di Ele.
 * Ospiti: Angela, Emidio, Alessandro, Daniela, Antonella. Giocatori: Daniele, Fra, Ele.
 * Sono tanti apposta: quelli che non piacciono si cancellano dall'app.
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
    { tag: "Arrivo", kind: "yesno", title: "Gli ospiti arrivano con più di 10 minuti di ritardo?" },
    { tag: "Arrivo", kind: "choice", title: "Cosa portano gli ospiti?", options: ["Dolce", "Vino o bottiglia", "Fiori o pianta", "Altro", "Niente"] },
    { tag: "Arrivo", kind: "choice", title: "Chi entra per primo in casa?", options: G.filter((g) => !["Angela", "Emidio"].includes(g)) },
    { tag: "Arrivo", kind: "yesno", title: "Ai saluti c'è almeno un abbraccio (non solo strette di mano)?" },
    has("Emidio") && { tag: "Arrivo", kind: "yesno", title: "Emidio fa fare il giro della casa?" },
    { tag: "Arrivo", kind: "yesno", title: "Qualcuno commenta l'arredamento, un quadro o un mobile?" },
    { tag: "Arrivo", kind: "yesno", title: "Qualcuno sbaglia il nome di qualcun altro?" },
    { tag: "Arrivo", kind: "yesno", title: "Qualcuno dà del Lei a qualcun altro?" },
    { tag: "Arrivo", kind: "yesno", title: "Si sta in piedi più di 20 minuti prima di sedersi a tavola?" },

    // ── A tavola
    { tag: "A tavola", kind: "choice", title: "Chi si siede a capotavola?", options: ["Emidio", "Angela", "Alessandro", "Un altro", "Nessuno (tavolo senza capo)"].filter((o) => !o.match(/^[A-Z][a-z]+$/) || has(o)) },
    { tag: "A tavola", kind: "yesno", title: "Antonella e Daniela sono sedute vicine?" },
    { tag: "A tavola", kind: "choice", title: "Chi fa i complimenti al cibo per primo?", options: GN },
    has("Angela") && { tag: "A tavola", kind: "yesno", title: "Angela si scusa per il cibo (“è venuto un po' così…”) anche se è buonissimo?" },
    has("Angela") && { tag: "A tavola", kind: "overunder", title: "Quante volte Angela chiede “ne vuoi ancora?”", line: 4.5 },
    { tag: "A tavola", kind: "yesno", title: "Qualcuno chiede la ricetta?" },
    { tag: "A tavola", kind: "yesno", title: "Qualcuno rifiuta il bis e poi lo prende lo stesso?" },
    { tag: "A tavola", kind: "yesno", title: "Qualcuno dice di essere a dieta?" },
    { tag: "A tavola", kind: "overunder", title: "Quanti piatti o vassoi passano di mano in mano?", line: 6.5 },
    { tag: "A tavola", kind: "overunder", title: "Quante bottiglie di vino si aprono?", line: 2.5 },
    { tag: "A tavola", kind: "yesno", title: "Si rovescia un bicchiere o si macchia la tovaglia?" },
    { tag: "A tavola", kind: "yesno", title: "Qualcuno si porta a casa gli avanzi?" },
    { tag: "A tavola", kind: "overunder", title: "Quanti brindisi?", line: 1.5 },
    { tag: "A tavola", kind: "choice", title: "Chi propone il primo brindisi?", options: ALL },

    // ── Argomenti
    { tag: "Argomenti", kind: "choice", title: "Primo argomento serio dopo i convenevoli", options: ["Lavoro", "Daniele ed Ele", "Casa e famiglia", "Viaggi", "Attualità o politica", "Cibo"] },
    { tag: "Argomenti", kind: "yesno", title: "Alessandro ed Emidio scoprono una passione in comune?" },
    { tag: "Argomenti", kind: "yesno", title: "Si scopre una conoscenza in comune (persona, paese, posto di lavoro)?" },
    { tag: "Argomenti", kind: "yesno", title: "Si parla di Daniele ed Ele come se non fossero a tavola?" },
    { tag: "Argomenti", kind: "yesno", title: "Qualcuno chiede “e voi due, progetti?”" },
    { tag: "Argomenti", kind: "yesno", title: "Esce l'argomento casa (andare a vivere insieme, affitti, mutui)?" },
    { tag: "Argomenti", kind: "yesno", title: "Si finisce a parlare di come vi siete conosciuti?" },
    { tag: "Argomenti", kind: "yesno", title: "Si parla di matrimonio (anche per scherzo)?" },
    { tag: "Argomenti", kind: "choice", title: "Chi nomina per primo il matrimonio?", options: GN },
    { tag: "Argomenti", kind: "yesno", title: "Si parla di nipoti?" },
    { tag: "Argomenti", kind: "yesno", title: "Qualcuno chiede a Fra se è fidanzato?" },
    { tag: "Argomenti", kind: "choice", title: "Chi tira fuori per primo il telefono per mostrare delle foto?", options: GN },
    { tag: "Argomenti", kind: "yesno", title: "Escono foto di Daniele o Ele da piccoli?" },
    { tag: "Argomenti", kind: "choice", title: "Chi racconta il primo aneddoto imbarazzante?", options: GN },
    { tag: "Argomenti", kind: "choice", title: "Su chi è il primo aneddoto imbarazzante?", options: [...players, "Nessuno"] },
    { tag: "Argomenti", kind: "overunder", title: "Quante volte si dice “che bravi ragazzi” o simili?", line: 1.5 },
    { tag: "Argomenti", kind: "overunder", title: "Quante volte qualcuno dice “a casa nostra invece…”?", line: 1.5 },
    { tag: "Argomenti", kind: "overunder", title: "Quante volte qualcuno dice “ai miei tempi” o “una volta…”?", line: 1.5 },
    { tag: "Argomenti", kind: "yesno", title: "Qualcuno parla del proprio lavoro per più di 5 minuti di fila?" },
    { tag: "Argomenti", kind: "yesno", title: "Si parla di calcio?" },
    { tag: "Argomenti", kind: "yesno", title: "Si parla di politica?" },
    { tag: "Argomenti", kind: "yesno", title: "C'è un silenzio imbarazzante di più di 5 secondi?" },
    { tag: "Argomenti", kind: "yesno", title: "Qualcuno cerca qualcosa su Google per risolvere una discussione?" },
    { tag: "Argomenti", kind: "yesno", title: "Qualcuno piange (di commozione o dal ridere)?" },

    // ── Dolce e saluti
    { tag: "Dolce e saluti", kind: "yesno", title: "Qualcuno dice “io non ce la faccio più” e poi mangia il dolce?" },
    { tag: "Dolce e saluti", kind: "yesno", title: "Qualcuno rifiuta il caffè perché “poi non dormo”?" },
    { tag: "Dolce e saluti", kind: "yesno", title: "Escono amaro, limoncello o grappa?" },
    { tag: "Dolce e saluti", kind: "choice", title: "Chi si offre per primo di aiutare a sparecchiare?", options: GN },
    { tag: "Dolce e saluti", kind: "yesno", title: "Si fa una foto di gruppo?" },
    { tag: "Dolce e saluti", kind: "choice", title: "Chi dice per primo “dovremmo rifarlo”?", options: GN },
    { tag: "Dolce e saluti", kind: "yesno", title: "Si dice “la prossima volta da noi”?" },
    { tag: "Dolce e saluti", kind: "yesno", title: "Si fissa già una data per la prossima volta?" },
    { tag: "Dolce e saluti", kind: "yesno", title: "Qualcuno propone una vacanza o una gita insieme?" },
    { tag: "Dolce e saluti", kind: "yesno", title: "Qualcuno si scambia il numero di telefono?" },
    { tag: "Dolce e saluti", kind: "choice", title: "A che ora se ne vanno gli ospiti?", options: ["Prima delle 23", "Tra le 23 e mezzanotte", "Dopo mezzanotte"] },
    { tag: "Dolce e saluti", kind: "overunder", title: "Quanti minuti dura il saluto sulla porta? (+1 ogni minuto)", line: 9.5 },
    { tag: "Dolce e saluti", kind: "yesno", title: "Qualcuno torna indietro perché ha dimenticato qualcosa?" },
    { tag: "Dolce e saluti", kind: "yesno", title: "Arriva un messaggio di ringraziamento entro un'ora dai saluti?" },

    // ── Voto finale (si decide a fine serata, a maggioranza tra voi)
    { tag: "Voto finale", kind: "choice", title: "Chi ha parlato di più?", options: G },
    { tag: "Voto finale", kind: "choice", title: "Chi ha parlato di meno?", options: G },
    { tag: "Voto finale", kind: "choice", title: "Chi ha fatto la battuta migliore?", options: ALL },
    { tag: "Voto finale", kind: "choice", title: "Chi è l'ultimo ad alzarsi da tavola?", options: ALL },
    { tag: "Voto finale", kind: "choice", title: "Chi è stato il più emozionato?", options: ALL },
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

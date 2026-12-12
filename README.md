# Fanta Serata

Gioco di scommesse a fiches finte per una cena: si punta su cosa diranno o faranno gli ospiti.

## Struttura

```
src/lib/engine.ts       motore di gioco (logica pura, zero dipendenze)
src/lib/serata-pack.ts  66 mercati pronti per la cena + 6 mercati live
src/lib/engine.test.ts  test (vitest)
CLAUDE.md               istruzioni e piano per la versione Next.js + Vercel
draft/                  bozza giocabile su un solo telefono (HTML unico)
```

```bash
npm install
npm test          # 26 test
npm run typecheck
```

## Regole del gioco

- **Fiches**: tutti partono con 1000 (configurabile).
- **Mercati scritti dai giocatori**: `yesno` (Sì/No), `choice` (2–10 opzioni, anche “Chi…?” con i nomi degli ospiti),
  `overunder` (contatore con linea x.5). Un mercato si può cancellare finché nessuno ci ha puntato.
- **Mercati pronti**: `addSerataPack(state)` li crea tutti (divisi per `tag`: Arrivo, A tavola,
  Argomenti, Dolce e saluti, Voto finale); `openLive(state, i, playerId)` apre un mercato live a tempo.
- **Ospiti**: `createGame(code, config, guests)` salva i nomi di chi è a cena (non gioca).
- **Totalizzatore (parimutuel)**: le puntate di un mercato vanno in un piatto unico;
  chi indovina se lo divide in proporzione alla puntata. Nessuno deve fare il bookmaker.
- **Seed del banco**: il banco mette N fiches su ogni esito → quote iniziali sensate e
  premio per chi va controcorrente.
- **Limite per mercato**: max 300 fiches a testa per mercato.
- **Chiusura puntate**: manuale, a tempo (`closesInMinutes`), al primo `bumpCounter`
  di un over/under, o quando qualcuno propone un esito.
- **Arbitraggio**: un esito vale solo con `quorum` conferme di giocatori diversi
  (default 2). Si può contestare o annullare (`VOID` = rimborso).
- **Accesso senza password**: si entra scrivendo il proprio nome (`findPlayerByName`,
  ignora maiuscole e accenti). Ognuno ha la sua area (`privateArea`): saldo, posizione,
  puntate aperte con incasso potenziale, risultati, esiti da confermare, mercati su cui non ha puntato.
- **Puntate segrete** (`hiddenBets`, default sì): `visibleBets` mostra solo le proprie finché il
  mercato non è deciso, poi tutte. Il diario non dice chi ha puntato cosa. Le quote restano visibili.
- **Arrotondamento**: per difetto, le briciole restano al banco.

## Come si usa il motore

Lo stato è un unico oggetto JSON. Ogni modifica è un'azione:

```ts
import { createGame, applyAction, newId } from "@/lib";

let s = createGame(undefined, {}, ["Angela", "Emidio", "Alessandro", "Daniela", "Antonella"]);
s = applyAction(s, { type: "join", at: Date.now(), playerId: "p1", name: "Daniele" });
s = applyAction(s, {
  type: "createMarket", at: Date.now(), by: "p1", marketId: newId("m_"),
  title: "Chi fa il primo brindisi?", kind: "choice", options: s.guests,
});
s = applyAction(s, {
  type: "placeBet", at: Date.now(), betId: newId("b_"),
  playerId: "p1", marketId: s.markets[0].id, outcomeId: "o0", stake: 100,
});
```

`applyAction` non modifica lo stato precedente e lancia `GameError` (messaggio in italiano,
mostrabile all'utente) se l'azione non è valida.

## App multi-telefono (Next.js + Upstash Redis)

```bash
npm run dev       # in locale, senza Redis usa la memoria
npm run build
```

- `src/app/` pagine (`/` crea la partita, `/g/[code]` gioca) e API (`/api/...`).
- `src/server/store.ts` stato su Upstash Redis (`game:{code}`, `game:{code}:v`) con scrittura
  condizionata via Lua e fino a 5 tentativi; fallback in memoria senza variabili d'ambiente.
- `src/lib/view.ts` stato filtrato per giocatore (quote e classifica calcolate sul server,
  le puntate segrete degli altri non escono mai). `src/lib/remote.ts` azioni dal telefono
  (`by`/`playerId` forzati dal cookie, `loadPack`, `openLive`).

### Messa online

1. Su Vercel importa la repo (Next.js viene riconosciuto da solo).
2. Progetto → **Storage** → **Upstash Redis** (Marketplace) → crea il database (piano Free) →
   collegalo al progetto. Le variabili `KV_REST_API_URL`/`KV_REST_API_TOKEN` (o `UPSTASH_REDIS_REST_*`)
   vengono aggiunte da sole.
3. **Deployments** → ultimo deploy → **Redeploy**, poi apri l'URL dal telefono.

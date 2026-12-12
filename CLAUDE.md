# Fanta Serata — istruzioni per Claude

## Contesto

Web app per giocare stasera a cena (a casa di Daniele). Tre giocatori — **Daniele, Fra, Ele** —
scommettono fiches finte (niente soldi veri) su cosa diranno o faranno gli ospiti:
**Angela, Emidio, Alessandro, Daniela, Antonella**. Andrea (fratello di Daniele) non va mai
incluso nei mercati.

Tutta l'interfaccia è in **italiano**. Si usa da **telefono**: mobile-first.

**C'è poco tempo (stasera).** Priorità: un flusso completo che funziona su 3 telefoni.
Rifiniture solo dopo. Se qualcosa è in dubbio, scegli la soluzione più semplice.

## Cosa c'è già

- `src/lib/engine.ts` — **motore di gioco completo e testato**. Logica pura, nessuna dipendenza.
  È la **fonte di verità**: non duplicare né riscrivere le regole nella UI o nelle API.
  - Stato = un unico oggetto JSON `GameState`; ogni modifica passa da
    `applyAction(state, action)`, che restituisce un nuovo stato o lancia `GameError`
    (messaggio in italiano, da mostrare così com'è in un toast).
  - Scommesse a totalizzatore (parimutuel) con seed del banco, limite per mercato,
    chiusura manuale, a tempo o al primo conteggio, esito valido con 2 conferme, `VOID` = rimborso.
  - `findPlayerByName` (login senza password), `privateArea` (la "mia area"),
    `visibleBets` (puntate segrete fino a mercato deciso), `leaderboard`, `oddsOf`,
    `previewPayout`, `suggestedResult`, `syncClock`.
- `src/lib/serata-pack.ts` — 66 mercati pronti (`addSerataPack`, idempotente) e 6 mercati live
  (`livePack`, `openLive`).
- `src/lib/engine.test.ts` — 26 test (vitest). `npm test` deve restare verde.
- `draft/template.html` — **riferimento per la UI**: bozza funzionante su un solo telefono.
  Riprendine schermate, testi, colori e comportamento. `draft/index.html` è la stessa bozza
  con il motore incluso: si apre direttamente nel browser per vederla.

## Cosa costruire

Un'app **Next.js (App Router, TypeScript)** da pubblicare su **Vercel**, con lo stato condiviso
su **Upstash Redis**: ognuno gioca dal proprio telefono.

### Setup del progetto

La cartella non è vuota, quindi **non** usare `create-next-app` direttamente qui. Installa le dipendenze:

```bash
npm install next@latest react@latest react-dom@latest @upstash/redis
npm install -D @types/react @types/react-dom @types/node
```

Aggiungi a `package.json` gli script `dev`, `build` e `start` di Next, mantenendo `test` e `typecheck`.
Alias `@/*` → `src/*`. Il codice dell'app va in `src/app/`.

### Storage (Upstash Redis)

- Su Vercel, Upstash Redis si aggiunge dal Marketplace (Vercel KV non esiste più).
  Le variabili d'ambiente possono chiamarsi `UPSTASH_REDIS_REST_URL`/`UPSTASH_REDIS_REST_TOKEN`
  oppure `KV_REST_API_URL`/`KV_REST_API_TOKEN`: supporta **entrambe** le coppie.
- Chiavi: `game:{code}` → JSON di `GameState`; `game:{code}:v` → `version` (numero).
- **Scrittura con controllo di concorrenza.** Leggi lo stato, applica l'azione, poi salva con uno
  script Lua (`EVAL`) che scrive solo se `game:{code}:v` è ancora la versione letta. Se è cambiata,
  ritenta (massimo 5 volte). Così due telefoni che puntano insieme non si sovrascrivono.
- Per lo sviluppo in locale senza Redis: fallback in memoria (una `Map`) se mancano le variabili.

### API (route handlers)

| Metodo e percorso | Cosa fa |
|---|---|
| `POST /api/game` | Crea una partita: `{ players: string[], guests: string[], config?, loadPack?: boolean }` → `{ code }`. Usa `createGame`, azioni `join` e, se richiesto, `addSerataPack`. |
| `POST /api/login` | `{ code, name }` → `findPlayerByName`. Se trova il giocatore, imposta il cookie httpOnly `fs_player` = `{code}:{playerId}` (30 giorni). Altrimenti 404 con "Nessun giocatore con questo nome". |
| `POST /api/logout` | Cancella il cookie. |
| `GET /api/game/[code]` | Stato **filtrato per chi chiede**: `syncClock(state, Date.now())`, poi in `bets` solo le puntate restituite da `visibleBets` per quel giocatore, mercato per mercato. **Mai** mandare al client le puntate segrete degli altri. Includi `me` (id del giocatore dal cookie). |
| `POST /api/game/[code]/action` | Body `{ action }`. Il server: (1) richiede il cookie; (2) imposta `at = Date.now()`; (3) **forza** `by`/`playerId` al giocatore del cookie (niente impersonificazioni); (4) gestisce due azioni extra non del motore: `{type:"loadPack"}` → `addSerataPack` e `{type:"openLive", index}` → `openLive`; (5) `applyAction`; (6) salva; (7) restituisce lo stato filtrato. Un `GameError` diventa 400 con `{ error: message }`. |

Generazione degli id (`betId`, `marketId`): sul server, con `newId`, se il client non li manda.

### Client

- Pagine: `/` → crea partita (form come nella bozza: giocatori precompilati Daniele/Fra/Ele,
  ospiti precompilati, interruttori "Carica i mercati pronti" e "Puntate segrete" attivi,
  regole avanzate). Dopo la creazione porta a `/g/[code]`.
- `/g/[code]`: se non c'è il cookie → schermata "Scrivi il tuo nome". Altrimenti l'app a schede:
  **La mia area · Mercati · Classifica · Nuovo · Diario**, più il pulsante **Esci**.
- Il link `/g/[code]` si condivide su WhatsApp con gli altri due giocatori.
- Aggiornamento: polling di `GET /api/game/[code]` ogni 2 secondi quando la pagina è visibile,
  e subito dopo ogni azione. Niente websocket.
- Non ridisegnare mentre l'utente scrive in un campo (vale lo stesso accorgimento della bozza).
- Niente "Annulla ultima azione" (con più telefoni è pericoloso): toglilo.
- Stile come la bozza: banda color vino `#7b1330`, accento oro `#f2b705`, titoli "Young Serif",
  testo "Figtree" (con `next/font/google`), tema chiaro e scuro, target touch da 44px,
  input a 16px (così iOS non zooma).

### Fuori dallo scopo

Password, account, più partite per utente, websocket, notifiche push.

## Pubblicazione

1. `git init`, commit, push su GitHub.
2. Su vercel.com: **Add New → Project** e importa la repo.
3. Nel progetto: **Storage**, poi Marketplace, poi **Upstash Redis**, poi collega il database al progetto.
   Le variabili d'ambiente vengono aggiunte da sole.
4. Fai il redeploy e apri l'URL dal telefono.

## Verifica finale (prima di dire che è pronto)

- `npm test` e `npm run build` passano.
- Prova con tre browser o profili diversi: crea la partita, ognuno entra col suo nome.
  Daniele punta, poi Fra vede la quota cambiare ma **non** la puntata di Daniele.
  Daniele propone un esito, Ele conferma e i saldi si aggiornano su tutti e tre i telefoni.
- Due puntate quasi contemporanee da due browser vengono registrate entrambe.
- Un mercato live si chiude da solo dopo il tempo indicato.

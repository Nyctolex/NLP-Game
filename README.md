<h1 align="center"> NLP-Game </h1>
<p align="center">
<img alt="GitHub repo size" src="https://img.shields.io/github/repo-size/Nyctolex/NLP-Game?logo=github">
<img alt="Cloudflare Workers" src="https://img.shields.io/badge/Cloudflare-Workers-orange?logo=cloudflare&style=flat-square">
<img alt="React" src="https://img.shields.io/badge/React-18-blue?logo=react&style=flat-square">
</p>

Let's play Codenames vs the computer using KNN, NLP and word vectors.
The players split into two teams, and each team has to make the computer guess their secret words.

**Play:** https://play.thealexden.com/codenames/

![image](https://github.com/Nyctolex/NLP-Game/assets/65441185/cfb7ab66-95bd-45c1-86af-30ddc21de307)

## How to play

One **big screen** (TV or laptop) shows the game to everyone, and each team has one
**representative** with a phone.

1. The host opens the room on the big screen (see Rooms below). It shows two QR codes,
   **Red rep** and **Blue rep**, plus a smaller **Scan to watch** code.
2. Each team picks a representative, who scans their team's code. No account is needed and
   the name is optional. That phone now shows the team's controls and the key (which words
   are whose), like a spymaster.
3. On your team's turn, talk it over looking at the big screen. Your representative types a
   one-word clue for the **computer** and a number (Association / Number of words with
   association), then presses **Submit**. Only the representative of the team whose turn it
   is can submit.
4. The computer finds the unrevealed words closest in meaning to the clue (cosine
   similarity of GloVe word vectors, i.e. K nearest neighbours) and reveals that many, one
   after another on the big screen. Then the turn passes to the other team.
5. A team wins when all of its words are revealed. Revealing the **assassin** loses the game
   for the team whose clue hit it.

Card colours: **red** and **blue** for the teams, **beige** for neutral, **black** for the
assassin. Revealed cards also carry a shape and a label (diamond, circle, ring, cross), so
the board never relies on colour alone. Click a card on the big screen to see its WordNet
definitions.

Every game is SFW: the deck is filtered offline (see Data pipeline) and there is no NSFW
option.

## Rooms

* **Host (the big screen):** on `/codenames/`, click **Host a game**. This goes to the
  portal's `/host/codenames`, which signs you in if needed and offers **Create room**. You
  land on `/codenames/room/<CODE>`. The host controls are **Join codes** (shows or hides the
  QR panel; so does the room-code badge), **Tutorial**, **New game**, and under ⋯ **Reset
  scores**, **Leave** (back to `/codenames/`, the room stays open) and **End room** (closes
  the room in the portal with `DELETE /api/rooms/<CODE>` and closes every screen). The same
  controls appear on any phone signed in as the host.
* **Representatives:** the QR code links to `/codenames/room/<CODE>#rep=<team>.<token>`. The
  token is random per room and team, made by the room when the host's screen asks for it,
  and only sent to the host's screens. Claiming it binds the phone: the room gives it a
  secret that the phone keeps in `localStorage`, so a refresh, sleep or network change keeps
  its rights. A second phone can't take a claimed slot. In the QR panel the host can
  **Replace** a representative, which revokes the old phone and shows a new code.
* **Host fallback:** if the current team has no representative, or that phone is offline,
  the big screen shows the clue form so the host can type the clue for them.
* **Watching:** anyone else who opens the room link (the **Scan to watch** code,
  `/join/<CODE>`, or **Watch a room** on `/codenames/`) gets a read-only live copy of the
  big screen. No account or nickname is needed.
* **Server rules:** representative clues are accepted only from the current team's
  representative and only on its turn; host controls only from the host; mirrors can only
  receive. Every clue carries the turn id, so a double Submit is applied once.
* **Refresh-safe:** the board, clue history, scores and representatives live in the room's
  Durable Object. The host is recognised by their portal session on every connection, so a
  host refresh restores everything. Phones and mirrors reconnect automatically (with a
  "Reconnecting…" banner) and get the current state. If the host's session has expired, the
  room page sends them to `/auth/refresh?return=<room path>` and brings them back.
* **Rooms clean themselves up.** A room closes when the host presses **End room**, after
  **15 minutes with nobody connected** (no big screen, representative or mirror; a refresh or
  a phone going to sleep reconnects well within that, and any reconnect cancels the timer),
  and at the latest **4 hours after it was created**, however active it is (the portal uses
  the same 4 h limit). Closing calls the portal's `POST /api/rooms/<CODE>/close` with the
  `X-Room-Close: $ROOM_CLOSE_SECRET` header (403/404 and network errors are treated as
  "already closed" and ignored), then wipes the room's Durable Object storage. Every open
  screen shows "This room has ended". **← All games** (top-left on every screen) only leaves:
  it never ends the room or drops a representative's rights.

## Architecture

```
client/            React UI (Vite): big-screen display, representative phone, mirror, landing
src/index.ts       Worker: /codenames/api/* (room lookup, session check, WebSocket upgrade,
                   legacy POST /codenames/api/association); SPA shell for other routes
src/room.ts        Room Durable Object (SQLite-backed): board, clue history, scores, team
                   representatives; host / representative / mirror roles; WebSocket
                   Hibernation API; alarm for the 15 min empty / 4 h closes
src/game.ts        rules (deal colours, apply a clue, win/bomb)
src/vectors.ts     int8 vector shards, cosine ranking (legacy get_k_nearest_neighbors)
src/deck.ts        dealing 25 words from the precomputed deck
src/auth.ts        portal session JWT (EdDSA via JWKS) and rooms API lookup
data/precompute.py offline data pipeline (output committed in data/out/)
legacy/            the original Flask + gensim server (reference only; see legacy/README.md)
```

Platform contract with the portal at `play.thealexden.com`:

* The Worker route is `play.thealexden.com/codenames/*`. Static assets and data are served from `dist/`.
* Session: cookie `alexden_session`, an EdDSA (Ed25519) JWT verified against `JWKS_URL`
  (`https://play.thealexden.com/auth/jwks.json`). It must have iss `https://play.thealexden.com` and aud `play`.
* Rooms: `GET ${ROOMS_API_BASE}/api/rooms/<CODE>` returns `{code, game, hostSub, createdAt}`.
  A 404 or a non-`codenames` game means "room not found". You are the host when the session's `sub` equals `hostSub`.
* Closing: the room Durable Object calls `POST ${ROOMS_API_BASE}/api/rooms/<CODE>/close` with
  `X-Room-Close: ${ROOM_CLOSE_SECRET}` (a Worker secret: `wrangler secret put ROOM_CLOSE_SECRET`)
  and body `{"reason": "ended" | "idle"}`.
* Host on a phone: a phone with the host's `alexden_session` cookie is the host, whichever
  code it scanned. A room page without a session asks the portal once, silently, to renew it
  (`POST /auth/refresh`, guarded per room in `sessionStorage`); a mirror that still isn't
  signed in shows "Are you the host? Sign in" (`/auth/login?return=/codenames/room/<CODE>`).
  On phone-size screens the host gets the phone view (status, fallback clue entry, host
  controls, key) with a switch to the big-screen view. The host can also be a team
  representative on the same phone.
* The `global_fetch_strictly_public` compatibility flag makes same-zone fetches reach the
  portal Worker instead of the origin.

### Data pipeline

Workers can't run Python/gensim, and the free plan allows about 10 ms of CPU per request,
so `data/precompute.py` builds everything offline:

* **Deck** (the words boards are dealt from). It uses the same selection as the legacy
  `WordHandler.get_frequent_words`: Brown-corpus tokens with frequency > 5, not an NLTK
  stopword, and with a WordNet definition. On top of that, words are lower-cased,
  alphabetic, at least 3 letters, and present in the embedding. A SFW filter removes the
  [LDNOOBW](https://github.com/LDNOOBW/List-of-Dirty-Naughty-Obscene-and-Otherwise-Bad-Words)
  list and words whose WordNet definitions are flagged offensive, vulgar or obscene.
  The result is 9,767 words, each with up to 3 definitions. Dealing also skips a short
  list of inflections of blocklisted words (`NEVER_DEAL` in `src/deck.ts`). The deck is
  stored as 611 JSON
  chunks of 16 words, and dealing fetches only the chunks it needs.
* **Embeddings**: `glove-wiki-gigaword-300`, restricted to the 30k most frequent
  alphabetic words plus every deck word (30,515 words). Each vector is quantised to int8
  with per-vector max-abs scaling. Cosine similarity ignores the scale, so it isn't
  stored. The vectors are sharded into 512 binary files (about 20 KB each) by FNV-1a hash,
  so a clue lookup reads one small file. Board-word vectors travel with the deck.
* Sizes: `data/out/vec` is 10 MB and `data/out/deck` is 7.2 MB. Every file is far below
  the 25 MiB static-asset limit, and the total is about 1,130 files.

To regenerate:

```sh
python3 -m venv .venv && .venv/bin/pip install nltk==3.9.1 numpy
curl -LO https://github.com/RaRe-Technologies/gensim-data/releases/download/glove-wiki-gigaword-300/glove-wiki-gigaword-300.gz
curl -L -o ldnoobw-en.txt https://raw.githubusercontent.com/LDNOOBW/List-of-Dirty-Naughty-Obscene-and-Otherwise-Bad-Words/master/en
.venv/bin/python -I data/precompute.py --glove glove-wiki-gigaword-300.gz --blocklist ldnoobw-en.txt --nltk-data ./nltk_data
```

#### Data licences

* GloVe vectors: Jeffrey Pennington, Richard Socher and Christopher D. Manning, 2014,
  *GloVe: Global Vectors for Word Representation*
  (https://nlp.stanford.edu/projects/glove/), released under the
  [Open Data Commons Public Domain Dedication and License (ODC-PDDL)](https://opendatacommons.org/licenses/pddl/1-0/).
* WordNet definitions: Princeton WordNet 3.0 licence (free use with attribution).
* Brown Corpus frequencies: via NLTK; only word frequencies are used.
* LDNOOBW word list (used only as a filter, not redistributed): CC BY 4.0.

## Development

```sh
npm install
npm test              # vitest: similarity ranking, dealing, host check, room lookup, room DO
npm run typecheck
npm run build         # client -> dist/codenames, data/out -> dist/codenames/data

# local stack with a mock portal (JWKS + rooms API; room ABCD has host sub "host-sub")
node scripts/mock-portal.mjs &
npx wrangler dev --env local --port 18787
open http://127.0.0.1:18788/mock/login?sub=host-sub   # host cookie (cookies ignore ports)
open http://127.0.0.1:18787/codenames/room/ABCD

# end-to-end WebSocket smoke test (mirror read-only, host clue, reps, host refresh, mirror reconnect)
node scripts/smoke.mjs http://127.0.0.1:18787 ABCD "$(curl -s 127.0.0.1:18788/mock/token | jq -r .token)"
```

`npm run dev:client` runs Vite with hot reload and proxies `/codenames/api` to wrangler dev.

## Deploy

GitHub Actions (`.github/workflows/deploy.yml`) runs on every push to `main`: `npm ci`, then
typecheck, test and build, then `wrangler deploy`. It needs the repository secret
`CLOUDFLARE_API_TOKEN` and the variable `CLOUDFLARE_ACCOUNT_ID`. To deploy manually, run `npm run deploy`.

The Worker uses only free-plan features: static assets, SQLite-backed Durable Objects and
WebSocket Hibernation. A clue lookup reads one ~20 KB vector shard, and ranking 25 board
words × 300 dims takes well under a millisecond of CPU.

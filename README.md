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

* The board has 25 words. The key map (bottom right) shows each card's colour: the
  starting team has 9 cards, the other team 8, plus 7 neutral cards and 1 bomb.
* On your team's turn, give the **computer** a one-word clue and a number.
* The computer finds the unrevealed words closest in meaning to your clue (cosine
  similarity of GloVe word vectors, i.e. K nearest neighbours) and reveals that many.
  Then the turn passes to the other team.
* A team wins when all of its cards are revealed. Revealing the bomb loses the game for
  the team whose clue hit it.
* Click a card to see its dictionary definitions (WordNet).

## Rooms

Everyone in a room sees the same board live.

* **Host:** on `/codenames/`, click **Host a game**. This goes to the portal's
  `/host/codenames`, which signs you in if needed and offers **Create room**. You land on
  `/codenames/room/<CODE>`. Share the code.
* **Guests:** click **Join with a code** on `/codenames/` (it goes to the portal's
  `/join/<CODE>`), use the join box on the portal, or open `/codenames/room/<CODE>`
  directly. No account is needed, just a nickname and a team (Red, Blue or Watch).
* Anyone on the team whose turn it is can **propose** a clue. Any team mate (or the
  host) clicks **Send to computer**, or **Cancel**s it.
* **Host controls** (Players panel): New board (keeps scores), Reset (scores to 0 and a new
  board), Kick a player, approve/deny seat reclaims, End room.
* **Refresh / phone sleep / network change never costs you your seat.** On joining, the
  server gives your browser a player id and secret token (stored in `localStorage` and
  `sessionStorage` for this room). When you come back you get the same seat, nickname,
  team and board automatically. A dropped connection only greys your name out; it never
  changes the game. Only **Leave** or a host **Kick** frees a seat.
* **New phone / cleared storage?** The join screen lists the room's disconnected seats.
  Tap yours to request it back and the host approves it.
* The host is always recognised by their portal session, so a host refresh brings the
  controls back and the board carries on. If the host's session has expired, the room
  page sends them to `/auth/refresh?return=<room path>` and brings them back. A signed-in
  visitor who isn't the host plays as a normal guest.
* Rooms are deleted after 12 hours without activity.

## Architecture

```
client/            React UI (Vite; the original components, fonts and images)
src/index.ts       Worker: /codenames/api/* (room lookup, session check, WebSocket upgrade,
                   legacy POST /codenames/api/association); SPA shell for other routes
src/room.ts        Room Durable Object (SQLite-backed): seats, board, clue history, scores;
                   WebSocket Hibernation API; 12 h idle alarm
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
  The result is 9,767 words, each with up to 3 definitions. It is stored as 611 JSON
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

# end-to-end WebSocket smoke test (join, clue, refresh-resume, reclaim, host refresh, kick)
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

# Legacy Flask server (not deployed)

The original implementation: `application.py` (Flask) served the React build and
`wordHandler.py` dealt words from the NLTK Brown corpus and (intended to) rank
board words with a gensim GloVe/word2vec model. It is kept here for reference.

The live game now runs on Cloudflare Workers (see the top-level README):

| Legacy                                   | Workers port                                       |
|------------------------------------------|----------------------------------------------------|
| `WordHandler.get_frequent_words` (runtime) | `data/precompute.py` builds the deck offline      |
| `WordHandler.get_defenition`             | definitions stored with each deck word             |
| `WordHandler.get_k_nearest_neighbors`    | `src/vectors.ts` `rankClosest` (cosine, int8 GloVe) |
| `GET /cards`, `POST /association`        | room Durable Object (`src/room.ts`); `POST /codenames/api/association` kept for compatibility |

Note: in the last legacy commit the model load was commented out and
`get_distance` returned a constant, so the server returned the first `num` words.
The port restores the intended cosine-similarity ranking.

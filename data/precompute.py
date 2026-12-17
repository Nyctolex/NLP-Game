#!/usr/bin/env python3
"""Offline data pipeline for the Cloudflare Workers port.

Workers cannot run gensim/nltk, so everything the old Flask server computed at
runtime is precomputed here and shipped as static assets:

  dist/codenames/data/deck/meta.json      {"count", "chunk", "chunks", "dim"}
  dist/codenames/data/deck/<n>.json       [{"w": word, "d": [definitions], "v": base64 int8 vector}, ...]
  dist/codenames/data/vec/meta.json       {"shards", "dim", "count"}
  dist/codenames/data/vec/<n>.bin         vocabulary shard (see format below)

(The script writes into data/out/; scripts/build.mjs copies it into dist/.)

Deck = the words the board deals from. Same selection as the legacy
WordHandler.get_frequent_words(): Brown-corpus tokens with frequency > 5, not an
NLTK stopword, with at least one WordNet synset. Additionally (new): lower-cased,
alphabetic only, at least 3 letters, present in the embedding vocabulary (so the
computer can actually guess it), and an SFW filter (LDNOOBW list + WordNet
definitions flagged as offensive/vulgar/obscene). Definitions = first three
WordNet synset definitions, exactly like WordHandler.get_defenition().

Vectors = GloVe (glove-wiki-gigaword-300, ODC-PDDL) restricted to the top
VOCAB alphabetic words plus every deck word, quantised to
int8 (round(x / max|x| * 127)). Cosine similarity is scale-free, so no
per-vector scale is stored. Vocabulary is sharded by FNV-1a(word) % SHARDS so a clue lookup
reads one ~20 KB file.

Shard format (little endian):
  u16 count
  count x (u8 len, len bytes utf-8 word)
  count x dim int8

Usage:
  python -I data/precompute.py --glove path/to/glove-wiki-gigaword-300.gz \
      --blocklist path/to/ldnoobw-en.txt [--nltk-data DIR]
The GloVe file is the gensim-data release asset (word2vec text format, gzip):
https://github.com/RaRe-Technologies/gensim-data/releases/download/glove-wiki-gigaword-300/glove-wiki-gigaword-300.gz
The blocklist is
https://raw.githubusercontent.com/LDNOOBW/List-of-Dirty-Naughty-Obscene-and-Otherwise-Bad-Words/master/en
"""
import argparse
import base64
import gzip
import json
import os
import random
import re
import shutil
import struct

import numpy as np

VOCAB = 30000
SHARDS = 512
CHUNK = 16
SEED = 1729
OFFENSIVE = re.compile(r"\b(offensive|vulgar|obscene|derogatory|disparaging|slur)\b", re.I)


def fnv1a(word: str) -> int:
    h = 0x811C9DC5
    for b in word.encode("utf-8"):
        h ^= b
        h = (h * 0x01000193) & 0xFFFFFFFF
    return h


def load_glove(path, wanted_extra, limit):
    """Return (words, matrix) for the first `limit` alphabetic words plus any in wanted_extra."""
    words, rows = [], []
    seen = set()
    opener = gzip.open if path.endswith(".gz") else open
    with opener(path, "rt", encoding="utf-8") as f:
        first = f.readline().split()
        if len(first) != 2:  # no word2vec header: plain GloVe text
            f.seek(0)
        for line in f:
            word, rest = line.split(" ", 1)
            if not word.isalpha() or not word.isascii() or word != word.lower() or word in seen:
                continue
            if len(words) < limit or word in wanted_extra:
                seen.add(word)
                words.append(word)
                rows.append(np.array(rest.split(), dtype=np.float32))
    return words, np.vstack(rows)


def quantize(mat):
    # Per-vector max-abs scaling keeps ~8 bits of precision per component.
    # The scale is not stored: cosine similarity divides it out anyway.
    peak = np.abs(mat).max(axis=1, keepdims=True)
    peak[peak == 0] = 1
    return np.clip(np.rint(mat / peak * 127), -127, 127).astype(np.int8)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--glove", required=True)
    ap.add_argument("--blocklist", required=True)
    ap.add_argument("--nltk-data", default=None)
    ap.add_argument("--out", default=os.path.join(os.path.dirname(os.path.abspath(__file__)), "out"))
    args = ap.parse_args()

    import nltk

    if args.nltk_data:
        nltk.data.path.insert(0, args.nltk_data)
        for pkg in ("brown", "stopwords", "wordnet"):
            nltk.download(pkg, download_dir=args.nltk_data, quiet=True)
    from nltk.corpus import brown, stopwords, wordnet

    blocked = {l.strip().lower() for l in open(args.blocklist, encoding="utf-8") if l.strip()}
    stop = set(stopwords.words("english"))
    freq = nltk.FreqDist(brown.words())

    # --- candidate deck (legacy get_frequent_words logic + cleanup) ---
    candidates = set()
    for word, n in freq.items():
        if n <= 5 or word in stop:
            continue
        w = word.lower()
        # The lower-case form itself must be common (drops proper nouns such as
        # "Molotov" that the legacy code dealt capitalised).
        if freq[w] <= 5:
            continue
        if len(w) < 3 or not w.isalpha() or not w.isascii() or w in stop or w in blocked:
            continue
        candidates.add(w)
    defs = {}
    for w in sorted(candidates):
        synsets = wordnet.synsets(w)
        if not synsets:
            continue
        d = [s.definition() for s in synsets[:3]]
        if any(OFFENSIVE.search(x) for x in d):
            continue
        defs[w] = d
    print(f"deck candidates with definitions: {len(defs)}")

    words, mat = load_glove(args.glove, set(defs), VOCAB)
    q = quantize(mat)
    index = {w: i for i, w in enumerate(words)}
    vocab = [w for w in words if w not in blocked]
    deck = sorted(w for w in defs if w in index)
    random.Random(SEED).shuffle(deck)
    dim = q.shape[1]
    print(f"vocab: {len(vocab)} words, dim {dim}; deck: {len(deck)} words")

    if os.path.isdir(args.out):
        shutil.rmtree(args.out)
    os.makedirs(os.path.join(args.out, "deck"))
    os.makedirs(os.path.join(args.out, "vec"))

    chunks = (len(deck) + CHUNK - 1) // CHUNK
    for c in range(chunks):
        part = [
            {"w": w, "d": defs[w], "v": base64.b64encode(q[index[w]].tobytes()).decode("ascii")}
            for w in deck[c * CHUNK:(c + 1) * CHUNK]
        ]
        with open(os.path.join(args.out, "deck", f"{c}.json"), "w") as f:
            json.dump(part, f, separators=(",", ":"))
    with open(os.path.join(args.out, "deck", "meta.json"), "w") as f:
        json.dump({"count": len(deck), "chunk": CHUNK, "chunks": chunks, "dim": dim}, f)

    buckets = [[] for _ in range(SHARDS)]
    for w in vocab:
        buckets[fnv1a(w) % SHARDS].append(w)
    for s, bucket in enumerate(buckets):
        out = bytearray(struct.pack("<H", len(bucket)))
        for w in bucket:
            b = w.encode("utf-8")
            out += struct.pack("<B", len(b)) + b
        for w in bucket:
            out += q[index[w]].tobytes()
        with open(os.path.join(args.out, "vec", f"{s}.bin"), "wb") as f:
            f.write(out)
    with open(os.path.join(args.out, "vec", "meta.json"), "w") as f:
        json.dump({"shards": SHARDS, "dim": dim, "count": len(vocab), "source": "glove-wiki-gigaword-300"}, f)
    print("done")


if __name__ == "__main__":
    main()

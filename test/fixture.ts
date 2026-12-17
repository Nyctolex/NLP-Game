// Tiny 4-dimensional "embedding" + deck served by a fake ASSETS binding.
import { fnv1a, vecToBase64 } from "../src/vectors";
import type { DeckEntry } from "../src/deck";

const q = (v: number[]) => {
  const peak = Math.max(...v.map(Math.abs)) || 1;
  return v.map((x) => Math.round((x / peak) * 127));
};

// Axes: [animals, food, vehicles, weather]
export const VOCAB: Record<string, number[]> = {
  dog: [1, 0, 0, 0.1], cat: [0.9, 0.1, 0, 0], horse: [0.8, 0, 0.3, 0], pet: [1, 0.05, 0, 0],
  apple: [0, 1, 0, 0], bread: [0.05, 0.9, 0, 0], cheese: [0.1, 0.95, 0, 0], food: [0, 1, 0, 0.05],
  car: [0, 0, 1, 0], truck: [0, 0.05, 0.95, 0], train: [0, 0, 0.9, 0.1], drive: [0, 0, 1, 0.05],
  rain: [0, 0, 0, 1], snow: [0, 0, 0.05, 0.95], storm: [0.05, 0, 0, 0.9], weather: [0, 0, 0, 1],
};
// 25 deck words that are not the clue words above
const DECK_WORDS = [
  "dog", "cat", "horse", "apple", "bread", "cheese", "car", "truck", "train", "rain", "snow", "storm",
  ...Array.from({ length: 13 }, (_, i) => `filler${"abcdefghijklm"[i]}`),
];
DECK_WORDS.slice(12).forEach((w, i) => (VOCAB[w] = [0.2, 0.2, 0.2, 0.2 + i * 0.01]));
export const SHARDS = 4;
export const DIM = 4;
export const CHUNK = 4;

export function shardBytes(shard: number): Uint8Array {
  const words = Object.keys(VOCAB).filter((w) => fnv1a(w) % SHARDS === shard);
  const out: number[] = [words.length & 0xff, words.length >> 8];
  for (const w of words) out.push(w.length, ...new TextEncoder().encode(w));
  for (const w of words) for (const x of q(VOCAB[w])) out.push(x & 0xff);
  return new Uint8Array(out);
}

export const DECK: DeckEntry[] = DECK_WORDS.map((w) => ({
  w, d: [`definition of ${w}`], v: vecToBase64(new Int8Array(q(VOCAB[w]))),
}));

export function fakeAssets() {
  const calls: string[] = [];
  return {
    calls,
    async fetch(req: Request | string): Promise<Response> {
      const path = new URL(typeof req === "string" ? req : req.url).pathname;
      calls.push(path);
      let m;
      if (path === "/codenames/data/vec/meta.json") return Response.json({ shards: SHARDS, dim: DIM, count: Object.keys(VOCAB).length });
      if (path === "/codenames/data/deck/meta.json")
        return Response.json({ count: DECK.length, chunk: CHUNK, chunks: Math.ceil(DECK.length / CHUNK), dim: DIM });
      if ((m = path.match(/^\/codenames\/data\/vec\/(\d+)\.bin$/))) return new Response(shardBytes(Number(m[1])));
      if ((m = path.match(/^\/codenames\/data\/deck\/(\d+)\.json$/)))
        return Response.json(DECK.slice(Number(m[1]) * CHUNK, (Number(m[1]) + 1) * CHUNK));
      return new Response("not found", { status: 404 });
    },
  };
}

// Word-vector lookup + cosine ranking over int8 vectors produced by data/precompute.py.
// Vectors are quantised per-vector (x / max|x| * 127); cosine similarity divides the
// unknown scale out, so ranking is unaffected.

export type Vec = Int8Array;

/** FNV-1a 32-bit over UTF-8 bytes; must match data/precompute.py. */
export function fnv1a(word: string): number {
  let h = 0x811c9dc5;
  for (const b of new TextEncoder().encode(word)) {
    h ^= b;
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

/** Parse a vocabulary shard: u16 count, count x (u8 len, bytes), count x dim int8. */
export function parseShard(buf: ArrayBuffer, dim: number): Map<string, Vec> {
  const view = new DataView(buf);
  const bytes = new Uint8Array(buf);
  const count = view.getUint16(0, true);
  const dec = new TextDecoder();
  let off = 2;
  const words: string[] = [];
  for (let i = 0; i < count; i++) {
    const len = bytes[off++];
    words.push(dec.decode(bytes.subarray(off, off + len)));
    off += len;
  }
  const map = new Map<string, Vec>();
  for (let i = 0; i < count; i++) {
    map.set(words[i], new Int8Array(buf, off + i * dim, dim));
  }
  return map;
}

export function encodeShard(entries: [string, number[]][]): ArrayBuffer {
  const enc = new TextEncoder();
  const parts: number[] = [entries.length & 0xff, entries.length >> 8];
  for (const [w] of entries) {
    const b = enc.encode(w);
    parts.push(b.length, ...b);
  }
  for (const [, v] of entries) for (const x of v) parts.push(x & 0xff);
  return new Uint8Array(parts).buffer;
}

export function vecFromBase64(b64: string): Vec {
  const bin = atob(b64);
  const out = new Int8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = (bin.charCodeAt(i) << 24) >> 24;
  return out;
}

export function vecToBase64(v: Vec): string {
  let s = "";
  for (const x of v) s += String.fromCharCode(x & 0xff);
  return btoa(s);
}

export function cosine(a: Vec, b: Vec): number {
  let dot = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return na && nb ? dot / Math.sqrt(na * nb) : 0;
}

/** Legacy get_k_nearest_neighbors: the `num` candidates most similar to the clue, best first. */
export function rankClosest(clue: Vec, candidates: { word: string; vec: Vec }[], num: number): string[] {
  return candidates
    .map((c) => ({ word: c.word, s: cosine(clue, c.vec) }))
    .sort((x, y) => y.s - x.s)
    .slice(0, Math.max(0, num))
    .map((c) => c.word);
}

/** Normalise user input into a vocabulary key (lower-case ASCII letters only). */
export function normaliseWord(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const w = raw.trim().toLowerCase();
  return /^[a-z]{1,32}$/.test(w) ? w : null;
}

export interface VecMeta { shards: number; dim: number }
export type FetchBin = (path: string) => Promise<ArrayBuffer | null>;

/** Lazily loads vocabulary shards; keeps a small per-isolate cache. */
export class VectorStore {
  private cache = new Map<number, Map<string, Vec>>();
  constructor(private meta: VecMeta, private fetchBin: FetchBin, private maxShards = 64) {}

  private inflight = new Map<number, Promise<Map<string, Vec> | null>>();

  async get(word: string): Promise<Vec | null> {
    const shard = fnv1a(word) % this.meta.shards;
    let map = this.cache.get(shard);
    if (!map) {
      // De-duplicate concurrent loads of the same shard.
      let p = this.inflight.get(shard);
      if (!p) {
        p = this.fetchBin(`/codenames/data/vec/${shard}.bin`).then((buf) => (buf ? parseShard(buf, this.meta.dim) : null));
        this.inflight.set(shard, p);
      }
      const loaded = await p.finally(() => this.inflight.delete(shard));
      if (!loaded) return null;
      map = loaded;
      if (this.cache.size >= this.maxShards) this.cache.delete(this.cache.keys().next().value!);
      this.cache.set(shard, map);
    }
    return map.get(word) ?? null;
  }
}

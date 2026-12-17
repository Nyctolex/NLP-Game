import { describe, expect, it } from "vitest";
import { cosine, fnv1a, normaliseWord, parseShard, rankClosest, vecFromBase64, vecToBase64, VectorStore } from "../src/vectors";
import { DIM, fakeAssets, shardBytes, SHARDS, VOCAB } from "./fixture";

describe("vectors", () => {
  it("fnv1a matches the Python implementation", () => {
    // values computed with data/precompute.py's fnv1a()
    expect(fnv1a("")).toBe(0x811c9dc5);
    expect(fnv1a("a")).toBe(0xe40c292c);
    expect(fnv1a("dog")).toBe(0xe668bd09);
    expect(fnv1a("codenames")).toBe(0xc957bd94);
  });

  it("parses shards and round-trips base64", () => {
    const all = new Map<string, Int8Array>();
    for (let s = 0; s < SHARDS; s++) for (const [w, v] of parseShard(shardBytes(s).buffer as ArrayBuffer, DIM)) all.set(w, v);
    expect([...all.keys()].sort()).toEqual(Object.keys(VOCAB).sort());
    const v = all.get("dog")!;
    expect(Array.from(vecFromBase64(vecToBase64(v)))).toEqual(Array.from(v));
    expect(Math.max(...Array.from(v).map(Math.abs))).toBe(127);
  });

  it("ranks board words by cosine similarity (legacy get_k_nearest_neighbors)", async () => {
    const store = new VectorStore({ shards: SHARDS, dim: DIM }, async (p) => (await fakeAssets().fetch(`https://x${p}`)).arrayBuffer());
    const board = ["car", "dog", "apple", "rain", "cat", "truck", "bread"];
    const cands = await Promise.all(board.map(async (w) => ({ word: w, vec: (await store.get(w))! })));
    expect(rankClosest((await store.get("pet"))!, cands, 2).sort()).toEqual(["cat", "dog"]);
    expect(rankClosest((await store.get("pet"))!, cands, 3)[2]).toBe("bread");
    expect(rankClosest((await store.get("drive"))!, cands, 2)).toEqual(["car", "truck"]);
    expect(rankClosest((await store.get("food"))!, cands, 1)).toEqual(["apple"]);
    expect(rankClosest((await store.get("weather"))!, cands, 0)).toEqual([]);
    expect(await store.get("unknownword")).toBeNull();
    const a = (await store.get("dog"))!;
    expect(cosine(a, a)).toBeCloseTo(1, 5);
  });

  it("normalises clue input", () => {
    expect(normaliseWord("  Dog ")).toBe("dog");
    expect(normaliseWord("two words")).toBeNull();
    expect(normaliseWord("x1")).toBeNull();
    expect(normaliseWord(42)).toBeNull();
  });
});

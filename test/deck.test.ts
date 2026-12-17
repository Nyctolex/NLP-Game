import { describe, expect, it } from "vitest";
import { boardColours, dealWords, NEVER_DEAL, sampleIndices } from "../src/deck";
import { newBoard } from "../src/game";
import { CHUNK, DECK, fakeAssets } from "./fixture";

const seeded = (seed: number) => () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);

describe("dealing", () => {
  it("samples distinct indices", () => {
    for (let s = 1; s < 20; s++) {
      const idx = sampleIndices(30, 25, seeded(s));
      expect(new Set(idx).size).toBe(25);
      expect(idx.every((i) => i >= 0 && i < 30)).toBe(true);
    }
    expect(() => sampleIndices(3, 4)).toThrow();
  });

  it("colours a board 9/8/7/1 with the starting team getting 9", () => {
    const c = boardColours("blue", seeded(3));
    const count = (t: string) => c.filter((x) => x === t).length;
    expect([count("blue"), count("red"), count("neutral"), count("bomb")]).toEqual([9, 8, 7, 1]);
  });

  it("deals 25 distinct deck words fetching only the needed chunks", async () => {
    const assets = fakeAssets();
    const fetchJson = async <T,>(p: string) => (await (await assets.fetch(`https://x${p}`)).json()) as T;
    const words = await dealWords({ count: DECK.length, chunk: CHUNK, chunks: Math.ceil(DECK.length / CHUNK), dim: 4 }, fetchJson, 25, seeded(7));
    expect(words).toHaveLength(25);
    expect(new Set(words.map((w) => w.w)).size).toBe(25);
    expect(assets.calls.every((p) => p.startsWith("/codenames/data/deck/"))).toBe(true);
    const board = newBoard(1, words, seeded(9));
    expect(board.cards.filter((c) => c.type === board.starting)).toHaveLength(9);
    expect(board.turn).toBe(board.starting);
  });

  it("never deals the SFW exclusions (there is no NSFW option)", async () => {
    const entries = Array.from({ length: 40 }, (_, i) => ({ w: i < 6 ? [...NEVER_DEAL][i] : `word${i}`, d: [], v: "" }));
    const fetchJson = async <T,>(p: string) => (p.endsWith("/0.json") ? entries : null) as T;
    for (let s = 1; s < 40; s++) {
      const words = await dealWords({ count: 40, chunk: 40, chunks: 1, dim: 4 }, fetchJson, 25, seeded(s));
      expect(words).toHaveLength(25);
      expect(new Set(words.map((w) => w.w)).size).toBe(25);
      expect(words.some((w) => NEVER_DEAL.has(w.w))).toBe(false);
    }
  });
});

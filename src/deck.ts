// Dealing board words from the precomputed deck (data/out/deck/*.json).

export interface DeckMeta { count: number; chunk: number; chunks: number; dim: number }
export interface DeckEntry { w: string; d: string[]; v: string }
export type FetchJson = <T>(path: string) => Promise<T | null>;

export const TEAMS = ["red", "blue"] as const;
export type Team = (typeof TEAMS)[number];
export type CardType = Team | "neutral" | "bomb";

/** Uniform random integer in [0, n). */
export function randInt(n: number, rand: () => number = Math.random): number {
  return Math.floor(rand() * n);
}

/** k distinct indices from [0, n), uniformly (like the legacy shuffle-then-take). */
export function sampleIndices(n: number, k: number, rand: () => number = Math.random): number[] {
  if (k > n) throw new Error(`cannot sample ${k} of ${n}`);
  const chosen = new Set<number>();
  while (chosen.size < k) chosen.add(randInt(n, rand));
  return [...chosen];
}

export function shuffle<T>(arr: T[], rand: () => number = Math.random): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = randInt(i + 1, rand);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/** Colours for a 25-card board, as in the legacy generateBoard(): starting team gets 9. */
export function boardColours(starting: Team, rand: () => number = Math.random): CardType[] {
  const other: Team = starting === "red" ? "blue" : "red";
  const colours: CardType[] = [
    ...Array(9).fill(starting),
    ...Array(8).fill(other),
    ...Array(7).fill("neutral"),
    "bomb",
  ];
  return shuffle(colours, rand);
}

/** Deal `n` distinct deck entries, fetching only the chunks that hold them. */
export async function dealWords(
  meta: DeckMeta,
  fetchJson: FetchJson,
  n = 25,
  rand: () => number = Math.random,
): Promise<DeckEntry[]> {
  const idx = sampleIndices(meta.count, n, rand);
  const byChunk = new Map<number, number[]>();
  for (const i of idx) {
    const c = Math.floor(i / meta.chunk);
    byChunk.set(c, [...(byChunk.get(c) ?? []), i % meta.chunk]);
  }
  const out: DeckEntry[] = [];
  await Promise.all(
    [...byChunk].map(async ([c, offsets]) => {
      const entries = await fetchJson<DeckEntry[]>(`/codenames/data/deck/${c}.json`);
      if (!entries) throw new Error(`deck chunk ${c} missing`);
      for (const o of offsets) out.push(entries[o]);
    }),
  );
  return shuffle(out, rand);
}

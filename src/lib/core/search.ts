// Finding Pieces and Performances by what a Singer types, misspelled or not.

/** `text` as searches compare it: without case, accents or apostrophes, so `noel` finds `Noël`. */
const searchable = (text: string): string =>
  text
    .normalize('NFD')
    .replace(/[\p{M}'‘’]/gu, '')
    .toLowerCase();

const wordsOf = (text: string): readonly string[] =>
  searchable(text)
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word !== '');

/** Whether every word of `search` is somewhere in `text`, in any order. No words match anything. */
const matches = (text: string, search: string): boolean => {
  const searched = searchable(text);
  return searchable(search)
    .split(/\s+/)
    .every((word) => searched.includes(word));
};

/** How many slips a word may hold: none in a short one, where a slip makes another word. */
const slipsAllowed = (word: string): number => {
  if (word.length < 4) return 0;
  return word.length < 8 ? 1 : 2;
};

type Row = readonly number[];
const at = (row: Row, index: number): number => row[index] ?? Infinity;

/**
 * The slips between `typed` and the nearest beginning of `word`, so a word still being typed counts.
 * A slip is a letter missing, added or wrong, or two neighbours swapped.
 */
const slipsBetween = (typed: string, word: string): number => {
  // Each row holds the slips from the letters typed so far to each beginning of `word`.
  const first: Row = Array.from({ length: word.length + 1 }, (_, index) => index);
  const { row } = Array.from(typed).reduce<{ readonly before: Row; readonly row: Row }>(
    ({ before, row: above }, letter, typedIndex) => ({
      before: above,
      row: Array.from(word).reduce<Row>(
        (row, other, index) => {
          const swapped =
            index > 0 && letter === word[index - 1] && typed[typedIndex - 1] === other;
          return [
            ...row,
            Math.min(
              at(above, index + 1) + 1,
              at(row, index) + 1,
              at(above, index) + (letter === other ? 0 : 1),
              swapped ? at(before, index - 1) + 1 : Infinity,
            ),
          ];
        },
        [typedIndex + 1],
      ),
    }),
    { before: [], row: first },
  );
  return Math.min(...row);
};

/** The words among `texts` that `typed` could be a slip of. Each is compared once: many repeat. */
const nearWords = (texts: readonly string[], typed: string): ReadonlySet<string> => {
  const allowed = slipsAllowed(typed);
  const words = new Set(allowed === 0 ? [] : texts.flatMap(wordsOf));
  return new Set(
    // Letters further on than the slips allow cannot bring a word nearer.
    [...words].filter(
      (word) => slipsBetween(typed, word.slice(0, typed.length + allowed)) <= allowed,
    ),
  );
};

/**
 * A test of whether every word of `search` is in a text, give or take a slip or two in the longer
 * ones. `texts` is every text that will be tested.
 */
const nearlyMatching = (texts: readonly string[], search: string): ((text: string) => boolean) => {
  const wanted = wordsOf(search).map((typed) => ({ typed, near: nearWords(texts, typed) }));
  return (text) => {
    const words = wordsOf(text);
    return wanted.every(
      ({ typed, near }) => matches(text, typed) || words.some((word) => near.has(word)),
    );
  };
};

type FindablePiece = { readonly title: string; readonly composer: string };
type FindablePerformance = { readonly name: string; readonly venue: string };

const pieceText = ({ title, composer }: FindablePiece): string => `${title} ${composer}`;
const performanceText = ({ name, venue }: FindablePerformance): string => `${name} ${venue}`;

export type Found<Performance, Piece> = {
  readonly performances: readonly Performance[];
  readonly pieces: readonly Piece[];
  /** Whether nothing matched as typed, so these are only close to it. */
  readonly nearly: boolean;
};

/**
 * The Performances whose name and venue, and the Pieces whose title and composer, match `search`,
 * each in the order given. Near misses are found only when nothing of either kind matches as typed.
 */
export const find = <Performance extends FindablePerformance, Piece extends FindablePiece>(
  among: { readonly performances: readonly Performance[]; readonly pieces: readonly Piece[] },
  search: string,
): Found<Performance, Piece> => {
  const by = (matching: (text: string) => boolean) => ({
    performances: among.performances.filter((one) => matching(performanceText(one))),
    pieces: among.pieces.filter((one) => matching(pieceText(one))),
  });
  const exact = by((text) => matches(text, search));
  if (exact.performances.length + exact.pieces.length > 0) return { ...exact, nearly: false };
  const texts = [...among.performances.map(performanceText), ...among.pieces.map(pieceText)];
  return { ...by(nearlyMatching(texts, search)), nearly: true };
};

/** The Pieces whose title and composer match `search`, or nearly do when none does. */
export const matchingPieces = <Piece extends FindablePiece>(
  pieces: readonly Piece[],
  search: string,
): readonly Piece[] => find({ performances: [], pieces }, search).pieces;

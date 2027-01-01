// Finding Pieces and Performances by what a Singer types.

/** `text` as searches compare it: without case, accents or apostrophes, so `noel` finds `Noël`. */
const searchable = (text: string): string =>
  text
    .normalize('NFD')
    .replace(/[\p{M}'‘’]/gu, '')
    .toLowerCase();

/** Whether every word of `search` is somewhere in `texts`, in any order. No words match anything. */
export const matchesSearch = (texts: readonly string[], search: string): boolean => {
  const searched = searchable(texts.join(' '));
  return searchable(search)
    .split(/\s+/)
    .every((word) => searched.includes(word));
};

type FindablePiece = { readonly title: string; readonly composer: string };
type FindablePerformance = { readonly name: string; readonly venue: string };

/** The Pieces whose title and composer match `search`, in the order given. */
export const matchingPieces = <Piece extends FindablePiece>(
  pieces: readonly Piece[],
  search: string,
): readonly Piece[] =>
  pieces.filter(({ title, composer }) => matchesSearch([title, composer], search));

/** The Performances whose name and venue match `search`, in the order given. */
export const matchingPerformances = <Performance extends FindablePerformance>(
  performances: readonly Performance[],
  search: string,
): readonly Performance[] =>
  performances.filter(({ name, venue }) => matchesSearch([name, venue], search));

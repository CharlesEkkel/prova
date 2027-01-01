// Which bytes of a file a request's `Range` header asks for. A player seeks with one.

/** The first and last byte to send. */
export type ByteRange = { readonly start: number; readonly end: number };

const rangePattern = /^bytes=(\d*)-(\d*)$/;

/**
 * The part of a file of `size` bytes that `header` asks for: null for the whole file, which is also
 * the answer to a header this does not understand, or `outside` when the file has no such part.
 */
export const byteRangeOf = (header: string | null, size: number): ByteRange | 'outside' | null => {
  const [, from = '', to = ''] = rangePattern.exec(header?.trim() ?? '') ?? [];
  if (from === '' && to === '') return null;
  const last = size - 1;
  // `bytes=-500` is the last 500 bytes.
  const range =
    from === ''
      ? { start: Math.max(0, size - Number(to)), end: last }
      : { start: Number(from), end: to === '' ? last : Math.min(Number(to), last) };
  if (from !== '' && to !== '' && Number(to) < Number(from)) return null;
  return range.start > last ? 'outside' : range;
};

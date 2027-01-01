// How the backend reads text a Singer typed.
import { tidyText } from '../lib/core/pieces';

/** `text` as names are compared: ignoring case, outer spaces and runs of spaces. */
export const foldText = (text: string): string => tidyText(text).normalize('NFC').toLowerCase();

/** How many characters `text` has, counting as the database's `length()` does. */
const lengthOf = (text: string): number => Array.from(text).length;

/** Whether `text` has from `least` to `most` characters. */
export const hasLength = (text: string, least: number, most: number): boolean => {
  const length = lengthOf(text);
  return length >= least && length <= most;
};

// Why a change to a Score was not made, and what the screens say about it.
import { scoreLabelMaxLength } from './scores';

export type ScoreProblem = 'not-allowed' | 'bad-label' | 'no-file' | 'gone' | 'invalid' | 'failed';

export const scoreMessages: Readonly<Record<ScoreProblem, string>> = {
  'not-allowed': 'You do not have permission to do that.',
  'bad-label': `A label is 1 to ${scoreLabelMaxLength.toString()} characters.`,
  'no-file': 'The file did not arrive. Try uploading it again.',
  gone: 'That Score no longer exists.',
  invalid: 'That Score could not be saved. Check the label and try again.',
  failed: 'That did not work. Try again in a moment.',
};

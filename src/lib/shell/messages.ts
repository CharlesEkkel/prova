// Shell: what the screens say about each refusal. This is the one place a typed error becomes a
// message; until then it stays what the backend raised. The wording itself is in the core.
import type { Refusal } from '../../backend/refusals';
import { adminProblemMessages, type AdminProblem } from '../core/admin-problems';
import { clashMessage, eventMessages, type EventProblem } from '../core/events';
import { pieceMessages, type PieceProblem } from '../core/pieces';
import { scoreMessages, type ScoreProblem } from '../core/score-problems';
import { trackMessages, type TrackProblem } from '../core/track-problems';
import {
  voicePartChoiceMessages,
  voicePartEditMessages,
  type VoicePartChoiceProblem,
  type VoicePartEditProblem,
} from '../core/voice-parts';

export type MessageFor = (refusal: Refusal) => string;

/** The refusals that mean the same whatever was being changed, or null for the rest. */
const commonProblem = ({ _tag }: Refusal): 'not-allowed' | 'failed' | null => {
  switch (_tag) {
    case 'NotAllowed':
    case 'NotSignedIn':
    case 'OwnerIsFixed':
      return 'not-allowed';
    case 'BackendFailed':
      return 'failed';
    default:
      return null;
  }
};

/** Roles, Singers and the site settings. */
export const adminMessage: MessageFor = (refusal) => {
  const problem: AdminProblem =
    commonProblem(refusal) ?? (refusal._tag === 'Taken' ? 'name-taken' : 'invalid');
  return adminProblemMessages[problem];
};

const voicePartProblemOf = (refusal: Refusal): VoicePartEditProblem => {
  if (refusal._tag === 'Taken') return refusal.by === 'label' ? 'label-taken' : 'name-taken';
  if (refusal._tag !== 'Invalid') return 'invalid';
  switch (refusal.rule) {
    case 'reserved':
    case 'has-tracks':
      return refusal.rule;
    case 'last-voice-part':
      return 'last-one';
    case 'stale-list':
      return 'list-changed';
    default:
      return 'invalid';
  }
};
export const voicePartMessage: MessageFor = (refusal) =>
  voicePartEditMessages[commonProblem(refusal) ?? voicePartProblemOf(refusal)];

/** A Singer's choice of their own Voice Part. */
export const voicePartChoiceMessage: MessageFor = ({ _tag }) => {
  const problem: VoicePartChoiceProblem = _tag === 'Invalid' ? 'none-chosen' : 'unavailable';
  return voicePartChoiceMessages[problem];
};

const pieceProblemOf = ({ _tag }: Refusal): PieceProblem => {
  if (_tag === 'Taken') return 'duplicate';
  return _tag === 'NotFound' ? 'gone' : 'invalid';
};
export const pieceMessage: MessageFor = (refusal) =>
  pieceMessages[commonProblem(refusal) ?? pieceProblemOf(refusal)];

const eventProblemOf = (refusal: Refusal): EventProblem => {
  if (refusal._tag === 'Taken') return refusal.by === 'already-in' ? 'already-in' : 'duplicate';
  if (refusal._tag === 'NotFound') return 'gone';
  if (refusal._tag !== 'Invalid') return 'invalid';
  switch (refusal.rule) {
    case 'stale-list':
      return 'list-changed';
    case 'not-a-performance':
    case 'note':
    case 'repeat':
      return refusal.rule;
    default:
      return 'invalid';
  }
};
export const eventMessage: MessageFor = (refusal) =>
  refusal._tag === 'Taken' && refusal.on !== undefined
    ? clashMessage(refusal.on)
    : eventMessages[commonProblem(refusal) ?? eventProblemOf(refusal)];

const trackProblemOf = (refusal: Refusal): TrackProblem => {
  // A Voice Part can go while the dialog is open; the track itself was never there to be gone.
  if (refusal._tag === 'NotFound') return refusal.what === 'Voice Part' ? 'invalid' : 'gone';
  if (refusal._tag !== 'Invalid') return 'invalid';
  switch (refusal.rule) {
    case 'kind':
      return 'no-kind';
    case 'label':
      return 'label-too-long';
    case 'incomplete':
      return 'no-file';
    default:
      return 'invalid';
  }
};
export const trackMessage: MessageFor = (refusal) =>
  trackMessages[commonProblem(refusal) ?? trackProblemOf(refusal)];

const scoreProblemOf = (refusal: Refusal): ScoreProblem => {
  if (refusal._tag === 'NotFound') return 'gone';
  if (refusal._tag !== 'Invalid') return 'invalid';
  if (refusal.rule === 'label') return 'bad-label';
  return refusal.rule === 'incomplete' ? 'no-file' : 'invalid';
};
export const scoreMessage: MessageFor = (refusal) =>
  scoreMessages[commonProblem(refusal) ?? scoreProblemOf(refusal)];

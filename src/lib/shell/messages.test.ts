import { describe, expect, it } from 'vitest';
import {
  BackendFailed,
  Invalid,
  NotAllowed,
  NotFound,
  NotSignedIn,
  OwnerIsFixed,
  Taken,
} from '../../backend/refusals';
import { adminProblemMessages } from '../core/admin-problems';
import { performanceMessages } from '../core/performances';
import { pieceMessages } from '../core/pieces';
import { scoreMessages } from '../core/score-problems';
import { trackMessages } from '../core/track-problems';
import { voicePartChoiceMessages, voicePartEditMessages } from '../core/voice-parts';
import {
  adminMessage,
  performanceMessage,
  pieceMessage,
  scoreMessage,
  trackMessage,
  voicePartChoiceMessage,
  voicePartMessage,
} from './messages';

const notAllowed = new NotAllowed({ needs: 'update' });
const failed = new BackendFailed();
const invalid = (rule: Invalid['rule']) => new Invalid({ rule });

describe('what the screens say about a refusal', () => {
  it.each([
    [adminMessage, adminProblemMessages],
    [voicePartMessage, voicePartEditMessages],
    [pieceMessage, pieceMessages],
    [performanceMessage, performanceMessages],
    [trackMessage, trackMessages],
    [scoreMessage, scoreMessages],
  ])('tells "not allowed" from "failed" and "invalid", on every screen', (messageFor, messages) => {
    expect(messageFor(notAllowed)).toBe(messages['not-allowed']);
    expect(messageFor(new NotSignedIn())).toBe(messages['not-allowed']);
    expect(messageFor(new OwnerIsFixed())).toBe(messages['not-allowed']);
    expect(messageFor(failed)).toBe(messages.failed);
    expect(messageFor(invalid('input'))).toBe(messages.invalid);
  });

  it('names a Role name that is taken', () => {
    expect(adminMessage(new Taken({ by: 'name' }))).toBe(adminProblemMessages['name-taken']);
  });

  it.each([
    [new Taken({ by: 'name' }), 'name-taken'],
    [new Taken({ by: 'label' }), 'label-taken'],
    [invalid('reserved'), 'reserved'],
    [invalid('last-voice-part'), 'last-one'],
    [invalid('has-tracks'), 'has-tracks'],
    [invalid('stale-list'), 'list-changed'],
  ] as const)('reads %j about a Voice Part as %s', (refusal, problem) => {
    expect(voicePartMessage(refusal)).toBe(voicePartEditMessages[problem]);
  });

  it.each([
    [invalid('input'), 'none-chosen'],
    [new NotFound({ what: 'Voice Part' }), 'unavailable'],
    [failed, 'unavailable'],
  ] as const)('reads %j about a Singer’s own Voice Part as %s', (refusal, problem) => {
    expect(voicePartChoiceMessage(refusal)).toBe(voicePartChoiceMessages[problem]);
  });

  it.each([
    [new Taken({ by: 'title-and-composer' }), 'duplicate'],
    [new NotFound({ what: 'Piece' }), 'gone'],
  ] as const)('reads %j about a Piece as %s', (refusal, problem) => {
    expect(pieceMessage(refusal)).toBe(pieceMessages[problem]);
  });

  it.each([
    [new Taken({ by: 'name' }), 'duplicate'],
    [new Taken({ by: 'already-in' }), 'already-in'],
    [new NotFound({ what: 'Performance' }), 'gone'],
    [invalid('stale-list'), 'list-changed'],
  ] as const)('reads %j about a Performance as %s', (refusal, problem) => {
    expect(performanceMessage(refusal)).toBe(performanceMessages[problem]);
  });

  it.each([
    [invalid('kind'), 'no-kind'],
    [invalid('label'), 'label-too-long'],
    [invalid('incomplete'), 'no-file'],
    [new NotFound({ what: 'Practice Track' }), 'gone'],
    [new NotFound({ what: 'Voice Part' }), 'invalid'],
  ] as const)('reads %j about a Practice Track as %s', (refusal, problem) => {
    expect(trackMessage(refusal)).toBe(trackMessages[problem]);
  });

  it.each([
    [invalid('label'), 'bad-label'],
    [invalid('incomplete'), 'no-file'],
    [new NotFound({ what: 'Score' }), 'gone'],
  ] as const)('reads %j about a Score as %s', (refusal, problem) => {
    expect(scoreMessage(refusal)).toBe(scoreMessages[problem]);
  });
});

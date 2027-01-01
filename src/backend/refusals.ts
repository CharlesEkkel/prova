// Why the backend did not do what it was asked. Each refusal is a schema-backed tagged error, so it
// can be sent between Workers as plain data and read back as the same class on the other side.
import { Schema } from 'effect';
import { permissions } from '../lib/core/permissions';

/** There is no session, or it has expired, been signed out or lost its Singer. */
export class NotSignedIn extends Schema.TaggedError<NotSignedIn>()('NotSignedIn', {}) {}

/** The Singer does not hold the Permission this needs. */
export class NotAllowed extends Schema.TaggedError<NotAllowed>()('NotAllowed', {
  needs: Schema.Literals(permissions),
}) {}

/** An Owner is never removed, or given other Roles, in the app. */
export class OwnerIsFixed extends Schema.TaggedError<OwnerIsFixed>()('OwnerIsFixed', {}) {}

const things = [
  'Singer',
  'Role',
  'Voice Part',
  'Piece',
  'Practice Track',
  'Score',
  'Event',
] as const;
export type Thing = (typeof things)[number];

/** What the change or the question is about does not exist (any more). */
export class NotFound extends Schema.TaggedError<NotFound>()('NotFound', {
  what: Schema.Literals(things),
}) {}

const invalidRules = [
  // The input does not have the shape the method takes.
  'input',
  // A name, title or other text is missing or too long, or an end is not after its start.
  'text',
  'times',
  'time-zone',
  'role-permissions',
  'built-in-role',
  'reserved',
  'last-voice-part',
  'has-tracks',
  // The list the Singer was looking at is out of date.
  'stale-list',
  // A Voice Part's track needs a kind, and the Combined Track has none.
  'kind',
  // Only a Performance can be major.
  'not-a-performance',
  // A note is too long, or is on a Performance's Piece.
  'note',
  // The day to repeat until is before the first, or makes too many.
  'repeat',
  'label',
  'wrong-type',
  'too-large',
  'empty',
  // The bytes that arrived are not the size that was announced.
  'incomplete',
  // The part of the file asked for lies outside it.
  'range',
] as const;
export type InvalidRule = (typeof invalidRules)[number];

/** The choir's rules do not allow it; `rule` says which one. */
export class Invalid extends Schema.TaggedError<Invalid>()('Invalid', {
  rule: Schema.Literals(invalidRules),
}) {}

const takenRules = ['name', 'label', 'title-and-composer', 'name-and-start', 'already-in'] as const;

/** Something else already has it; `by` says what clashes. */
export class Taken extends Schema.TaggedError<Taken>()('Taken', {
  by: Schema.Literals(takenRules),
  /** The day that clashes, such as `Tue 2 Mar 2027`, when several were asked for together. */
  on: Schema.optionalKey(Schema.String),
}) {}

/** It broke. The reason is logged where it happened and never sent to the app. */
export class BackendFailed extends Schema.TaggedError<BackendFailed>()('BackendFailed', {}) {}

export const Refusal = Schema.Union([
  NotSignedIn,
  NotAllowed,
  OwnerIsFixed,
  NotFound,
  Invalid,
  Taken,
  BackendFailed,
]);
export type Refusal = typeof Refusal.Type;

// Shell: who is asking, and how far through sign-in they are, as the backend says right now.
import { Effect } from 'effect';
import type { MethodOutput } from '../../backend/client';
import { accessOf, signedOut, type Access } from '../core/gate';
import { ask } from './backend';
import type { VoicePart } from './voice-parts';

export type SignedInSinger = Pick<
  NonNullable<MethodOutput<'whoAmI'>>,
  'id' | 'email' | 'displayName'
>;

/** Who is asking, and how far through sign-in they are. */
export type Visitor = Access<SignedInSinger, VoicePart>;

export const loadVisitor = ask('whoAmI').pipe(
  Effect.map((me): Visitor => {
    if (me === null) return signedOut;
    const { id, email, displayName, voicePart, permissions } = me;
    return accessOf({ singer: { id, email, displayName }, voicePart, permissions });
  }),
);

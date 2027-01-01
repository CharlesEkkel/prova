import { error, redirect } from '@sveltejs/kit';
import { safeNextPath } from '../../../lib/core/gate';
import { nextParam } from '../../../lib/core/paths';
import { ask } from '../../../lib/shell/backend';
import { action } from '../../../lib/shell/form';
import { voicePartChoiceMessage } from '../../../lib/shell/messages';
import { valueOrNull } from '../../../lib/shell/run';
import { saveVoicePartChoice } from '../../../lib/shell/voice-parts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) => {
  const { visitor } = locals;
  // The app layout already sends anyone who is not ready back through the gate.
  if (visitor.stage !== 'ready') error(403, 'Sign in to change your Voice Part.');
  const voiceParts = await valueOrNull(locals.services, ask('voiceParts'));
  if (voiceParts === null) {
    error(503, 'The Voice Parts could not be loaded. Try again in a moment.');
  }
  return { voiceParts, currentVoicePartId: visitor.voicePart.id };
};

export const actions: Actions = {
  default: (event) =>
    action(saveVoicePartChoice, voicePartChoiceMessage, () =>
      redirect(303, safeNextPath(event.url.searchParams.get(nextParam))),
    )(event),
};

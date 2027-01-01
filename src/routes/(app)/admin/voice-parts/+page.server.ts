import { error } from '@sveltejs/kit';
import { formActions } from '../../../../lib/core/paths';
import { ask } from '../../../../lib/shell/backend';
import { action } from '../../../../lib/shell/form';
import { voicePartMessage } from '../../../../lib/shell/messages';
import { valueOrNull } from '../../../../lib/shell/run';
import {
  addVoicePart,
  removeVoicePart,
  reorderVoiceParts,
  updateVoicePart,
} from '../../../../lib/shell/voice-parts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) => {
  const voiceParts = await valueOrNull(locals.services, ask('adminVoiceParts'));
  if (voiceParts === null) {
    error(503, 'The Voice Parts could not be loaded. Try again in a moment.');
  }
  return { voiceParts };
};

export const actions: Actions = {
  [formActions.voiceParts.add]: action(addVoicePart, voicePartMessage),
  [formActions.voiceParts.update]: action(updateVoicePart, voicePartMessage),
  [formActions.voiceParts.reorder]: action(reorderVoiceParts, voicePartMessage),
  [formActions.voiceParts.remove]: action(removeVoicePart, voicePartMessage),
};

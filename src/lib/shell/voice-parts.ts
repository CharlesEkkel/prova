// Shell: the choir's Voice Parts: a Singer's choice of their own, and an Admin's changes to the list.
import { Schema } from 'effect';
import type { MethodOutput } from '../../backend/client';
import { ask } from './backend';
import { command } from './form';

export type VoicePart = MethodOutput<'voiceParts'>[number];
/** A Voice Part as the admin portal lists it, with how many Singers have it as their default. */
export type AdminVoicePart = MethodOutput<'adminVoiceParts'>[number];

/** Saves the Voice Part picked on a picker form as the signed-in Singer's default. */
export const saveVoicePartChoice = command(
  Schema.Struct({ voice_part: Schema.String }),
  ({ voice_part }) => ask('chooseVoicePart', { voicePart: voice_part }),
);

export const addVoicePart = command(
  Schema.Struct({ name: Schema.String, label: Schema.String }),
  ({ name, label }) => ask('addVoicePart', { name, shortLabel: label }),
);

export const updateVoicePart = command(
  Schema.Struct({ part: Schema.String, name: Schema.String, label: Schema.String }),
  ({ part, name, label }) => ask('updateVoicePart', { id: part, name, shortLabel: label }),
);

/** The Voice Parts in the order the Admin dropped them, as one `part` field per Voice Part. */
export const reorderVoiceParts = command(
  Schema.Struct({ ordered: Schema.Array(Schema.String) }),
  (order) => ask('reorderVoiceParts', order),
  { ordered: 'part' },
);

export const removeVoicePart = command(Schema.Struct({ part: Schema.String }), ({ part }) =>
  ask('removeVoicePart', { id: part }),
);

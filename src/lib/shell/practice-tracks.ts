// Shell: the commands that change a Practice Track. Uploading one is in uploads.ts.
import { Schema } from 'effect';
import { isTrackId } from '../core/practice-tracks';
import { ask } from './backend';
import { command } from './form';

const TrackIdSchema = Schema.declare(isTrackId);

export const renameTrack = command(
  Schema.Struct({ track: TrackIdSchema, label: Schema.String }),
  ({ track, label }) => ask('renamePracticeTrack', { id: track, label }),
);

export const deleteTrack = command(Schema.Struct({ track: TrackIdSchema }), ({ track }) =>
  ask('deletePracticeTrack', { id: track }),
);

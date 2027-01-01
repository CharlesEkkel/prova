// Shell: uploading a Practice Track from the browser.
import { trackUploadPath } from '../core/paths';
import type { PieceId } from '../core/pieces';
import type { TrackKind } from '../core/practice-tracks';
import { trackMessages } from '../core/track-problems';
import type { AcceptedAudio } from '../core/upload-rules';
import { readDurationSeconds } from './audio-duration';
import { sendFile, type UploadOutcome } from './upload-file';

export type TrackUpload = {
  readonly pieceId: PieceId;
  readonly file: File;
  readonly accepted: AcceptedAudio;
  /** The Voice Part's id, or null for the Combined Track. */
  readonly voicePartId: string | null;
  readonly kind: TrackKind | '';
  readonly label: string;
};

/** Uploads the file as a new Practice Track. Answers whether it worked, or the message to show. */
export const uploadPracticeTrack = async (
  { pieceId, file, accepted, voicePartId, kind, label }: TrackUpload,
  onProgress: (fraction: number) => void,
): Promise<UploadOutcome> => {
  const seconds = await readDurationSeconds(file);
  return sendFile(
    trackUploadPath(pieceId, {
      voicePartId,
      kind: voicePartId === null || kind === '' ? null : kind,
      label,
      seconds,
    }),
    file,
    accepted.contentType,
    onProgress,
    trackMessages.failed,
  );
};

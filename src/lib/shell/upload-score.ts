// Shell: uploading a Score from the browser.
import { scoreUploadPath } from '../core/paths';
import type { PieceId } from '../core/pieces';
import { scoreMessages } from '../core/score-problems';
import type { AcceptedScore } from '../core/upload-rules';
import { sendFile, type UploadOutcome } from './upload-file';

export type ScoreUpload = {
  readonly pieceId: PieceId;
  readonly file: File;
  readonly accepted: AcceptedScore;
  readonly label: string;
  /** Whether to make this the choir score. */
  readonly makeChoirScore: boolean;
};

/** Uploads the PDF as a new Score. Answers whether it worked, or the message to show. */
export const uploadScore = (
  { pieceId, file, accepted, label, makeChoirScore }: ScoreUpload,
  onProgress: (fraction: number) => void,
): Promise<UploadOutcome> =>
  sendFile(
    scoreUploadPath(pieceId, { label, makeChoirScore }),
    file,
    accepted.contentType,
    onProgress,
    scoreMessages.failed,
  );

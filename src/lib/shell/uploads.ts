// Shell: the server's half of an upload. The request's body is the file and its address says what it
// is; the backend checks that the Singer may add it, then the bytes stream through to storage.
import { Effect, Schema } from 'effect';
import type { Uploads } from '../../backend/client';
import { Invalid, type Refusal } from '../../backend/refusals';
import type { PieceId } from '../core/pieces';
import { trackKinds } from '../core/practice-tracks';
import { scoreUploadRules, uploadRules, type UploadFileProblem } from '../core/upload-rules';
import { ask, StoredFiles } from './backend';
import { scoreMessage, trackMessage } from './messages';

const TrackQuery = Schema.Struct({
  upload: Schema.Literal('practice-track'),
  part: Schema.optionalKey(Schema.String),
  kind: Schema.optionalKey(Schema.Literals(trackKinds)),
  label: Schema.String,
  seconds: Schema.optionalKey(Schema.FiniteFromString),
});
const ScoreQuery = Schema.Struct({
  upload: Schema.Literal('score'),
  label: Schema.String,
  choir: Schema.optionalKey(Schema.String),
});
const decodeQuery = Schema.decodeUnknownEffect(Schema.Union([TrackQuery, ScoreQuery]));

/** Stores the file in `request` as a new Practice Track or Score of the Piece. */
export const receiveUpload = (piece: PieceId, query: URLSearchParams, request: Request) =>
  Effect.gen(function* () {
    const { upload } = yield* StoredFiles;
    const about = yield* decodeQuery(Object.fromEntries(query)).pipe(
      Effect.mapError(() => new Invalid({ rule: 'input' })),
    );
    const { body } = request;
    const size = Number(request.headers.get('content-length') ?? Number.NaN);
    if (body === null || !Number.isInteger(size)) return yield* new Invalid({ rule: 'empty' });
    const file = { piece, size, contentType: request.headers.get('content-type') ?? '' };
    if (about.upload === 'score') {
      const score: Uploads['score'] = {
        ...file,
        label: about.label,
        makeChoirScore: about.choir !== undefined,
      };
      return yield* upload('score', score, body);
    }
    const track: Uploads['practice-track'] = {
      ...file,
      voicePart: about.part ?? null,
      kind: about.kind ?? null,
      label: about.label,
      durationSeconds: about.seconds ?? null,
    };
    return yield* upload('practice-track', track, body);
  });

const fileProblems: readonly string[] = [
  'wrong-type',
  'too-large',
  'empty',
] satisfies UploadFileProblem[];
const isFileProblem = (rule: string): rule is UploadFileProblem => fileProblems.includes(rule);

/** What to say about a refused upload: in the rules' words when the file itself was turned down. */
export const uploadMessage = (query: URLSearchParams, refusal: Refusal) =>
  Effect.gen(function* () {
    const isScore = query.get('upload') === 'score';
    if (refusal._tag !== 'Invalid' || !isFileProblem(refusal.rule)) {
      return isScore ? scoreMessage(refusal) : trackMessage(refusal);
    }
    const { trackMiB, scoreMiB } = yield* ask('uploadLimits');
    const rules = isScore ? scoreUploadRules(scoreMiB) : uploadRules(trackMiB);
    return rules.messages[refusal.rule];
  }).pipe(
    // The limits could not be asked for, so say it in general terms.
    Effect.orElseSucceed(() =>
      (query.get('upload') === 'score' ? scoreMessage : trackMessage)(refusal),
    ),
  );

// Where a new Practice Track or Score is posted: the body is the file, and the address says what it
// is. The backend checks the Permission before any of it is read. See ADR 0003.
import { Effect, Result } from 'effect';
import { NotFound } from '../../../../../backend/refusals';
import { pieceIdOf } from '../../../../../lib/core/pieces';
import { receiveUpload, uploadMessage } from '../../../../../lib/shell/uploads';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ locals: { services }, params, request, url }) => {
  const piece = pieceIdOf(params.pieceId);
  const outcome = await Effect.runPromise(
    (piece === null
      ? Effect.fail(new NotFound({ what: 'Piece' }))
      : receiveUpload(piece, url.searchParams, request)
    ).pipe(Effect.result, Effect.provide(services)),
  );
  if (Result.isSuccess(outcome)) return Response.json({ id: outcome.success }, { status: 201 });
  const problem = await Effect.runPromise(
    uploadMessage(url.searchParams, outcome.failure).pipe(Effect.provide(services)),
  );
  return Response.json({ problem }, { status: 400 });
};

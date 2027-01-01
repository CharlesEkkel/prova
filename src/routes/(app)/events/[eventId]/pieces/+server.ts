// The Pieces of one Event, in order, for New Event to copy.
import { eventIdOf } from '../../../../../lib/core/events';
import { ask } from '../../../../../lib/shell/backend';
import { valueOrNull } from '../../../../../lib/shell/run';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ locals: { services }, params }) => {
  const id = eventIdOf(params.eventId);
  const event = id === null ? null : await valueOrNull(services, ask('event', { id }));
  if (event === null) return new Response(null, { status: 404 });
  return Response.json(event.pieces.map((piece) => piece.id));
};

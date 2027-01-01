// Shell: fetches the Pieces of an Event in the browser, for New Event to copy.
import { Schema } from 'effect';
import type { EventId } from '../core/events';
import { eventPiecesPath } from '../core/paths';
import { isPieceId, type PieceId } from '../core/pieces';

const isPieceIds = Schema.is(Schema.Array(Schema.declare(isPieceId)));

/** The ids of an Event's Pieces, in order, or null when they could not be loaded. */
export const fetchPiecesOf = async (event: EventId): Promise<readonly PieceId[] | null> => {
  try {
    const response = await fetch(eventPiecesPath(event));
    const pieces: unknown = response.ok ? await response.json() : null;
    return isPieceIds(pieces) ? pieces : null;
  } catch {
    return null;
  }
};

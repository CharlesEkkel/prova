// Passes a restore on to the deployed backend: POST /?at=2027-01-01T09:30:00Z, or /?bookmark=… with
// the bookmark an earlier restore answered with, which undoes it.
import type { Operations } from '../worker';

type Env = { readonly OPERATIONS: Service<Operations> };

const restore: ExportedHandler<Env> = {
  fetch: async (request, { OPERATIONS }) => {
    const query = new URL(request.url).searchParams;
    const at = new Date(query.get('at') ?? Number.NaN);
    const point = query.get('bookmark') ?? (Number.isFinite(at.getTime()) ? at : null);
    if (request.method !== 'POST' || point === null) {
      return new Response('POST /?at=<a time> or /?bookmark=<a bookmark>\n', { status: 400 });
    }
    const undo = await OPERATIONS.restore(point);
    return new Response(`Restored. To undo it, restore this bookmark:\n${undo}\n`);
  },
};
export default restore;

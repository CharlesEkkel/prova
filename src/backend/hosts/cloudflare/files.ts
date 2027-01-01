// Stored files in a private R2 bucket.
import { Effect, Layer } from 'effect';
import { Files, filesFailed } from '../../files';

const attempt = <A>(work: () => Promise<A>) => Effect.tryPromise({ try: work, catch: filesFailed });

export const bucketFiles = (bucket: R2Bucket): Layer.Layer<Files> =>
  Layer.succeed(Files, {
    save: (path, { body, size, contentType }) =>
      attempt(async () => {
        // R2 must know the length first. This fails the upload if the body is not exactly that long.
        const whole = new FixedLengthStream(size);
        const sent = body.pipeTo(whole.writable);
        const stored = bucket.put(path, whole.readable, { httpMetadata: { contentType } });
        await Promise.all([sent, stored]);
      }),
    read: (path, range) => attempt(async () => (await bucket.get(path, { range }))?.body ?? null),
    remove: (paths) => attempt(() => bucket.delete([...paths])),
  });

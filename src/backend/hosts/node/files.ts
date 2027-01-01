// Stored files in a folder.
import { createReadStream } from 'node:fs';
import { mkdir, rename, rm, stat } from 'node:fs/promises';
import { createWriteStream } from 'node:fs';
import { dirname, resolve, sep } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { Effect, Layer } from 'effect';
import { Files, filesFailed, type NewFile } from '../../files';

const attempt = <A>(work: () => Promise<A>) => Effect.tryPromise({ try: work, catch: filesFailed });

/** Writes beside the file's place and moves it there once it is whole. */
const saveWhole = async (target: string, { body, size }: NewFile): Promise<void> => {
  const partial = `${target}.partial`;
  await mkdir(dirname(target), { recursive: true });
  let received = 0;
  const counted = async function* (chunks: AsyncIterable<Uint8Array>) {
    for await (const chunk of chunks) {
      received += chunk.byteLength;
      if (received > size) throw new Error(`more than the ${size.toString()} bytes announced`);
      yield chunk;
    }
    if (received < size) throw new Error(`fewer than the ${size.toString()} bytes announced`);
  };
  try {
    await pipeline(body, counted, createWriteStream(partial));
    await rename(partial, target);
  } catch (error) {
    await rm(partial, { force: true });
    throw error;
  }
};

const exists = (file: string): Promise<boolean> =>
  stat(file).then(
    () => true,
    () => false,
  );

export const folderFiles = (folder: string): Layer.Layer<Files> => {
  const root = resolve(folder);
  const placeOf = (path: string): string => {
    const place = resolve(root, path);
    if (!place.startsWith(root + sep)) throw new Error(`outside the files folder: ${path}`);
    return place;
  };
  return Layer.succeed(Files, {
    save: (path, file) => attempt(() => saveWhole(placeOf(path), file)),
    read: (path, { offset, length }) =>
      attempt(async () => {
        const place = placeOf(path);
        if (!(await exists(place))) return null;
        const bytes = createReadStream(place, { start: offset, end: offset + length - 1 });
        // eslint-disable-next-line @typescript-eslint/consistent-type-assertions -- Node types its own web streams apart from the DOM's; they are the same class
        return Readable.toWeb(bytes) as ReadableStream<Uint8Array>;
      }),
    remove: (paths) =>
      attempt(async () => {
        await Promise.all(paths.map((path) => rm(placeOf(path), { force: true })));
      }),
  });
};

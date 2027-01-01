// Practice Tracks and Scores: uploading, opening, renaming and deleting them, and their files.
import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { byteRangeOf } from '../../src/backend/byte-range';
import type { BackendClient } from '../../src/backend/client';
import { pieceIdOf } from '../../src/lib/core/pieces';
import { trackIdOf, trackLabelMaxLength } from '../../src/lib/core/practice-tracks';
import { scoreIdOf, scoreLabelMaxLength } from '../../src/lib/core/scores';
import { uploadLimitBytes } from '../../src/lib/core/upload-rules';
import { bytesOfSize, silentMp3 } from '../audio-fixtures';
import { pdfOfSize, samplePdf } from '../pdf-fixtures';
import { newChoir, refusalOf, uploadScore, uploadTrack, valueOf, type Choir } from './support';

type PieceId = Awaited<ReturnType<Choir['addPiece']>>;

const gonePiece = () => pieceIdOf(randomUUID()) ?? expect.fail('not a Piece id');
const trackId = (id: string) => trackIdOf(id) ?? expect.fail('not a track id');
const scoreId = (id: string) => scoreIdOf(id) ?? expect.fail('not a Score id');

const bytesOf = async (body: ReadableStream<Uint8Array>) =>
  new Uint8Array(Buffer.concat(await Array.fromAsync(body)));

const opened = async (
  singer: BackendClient,
  kind: 'practice-track' | 'score',
  piece: PieceId,
  id: string,
  range: string | null = null,
) => {
  const { body, ...file } = await valueOf(singer.openFile({ kind, piece, id }, range));
  return { ...file, bytes: await bytesOf(body) };
};

describe('uploading a Practice Track', () => {
  it('adds a Combined Track and a part track, which a Singer with read can list and play', async () => {
    const choir = await newChoir();
    const reader = await choir.singerHolding('read');
    const adder = await choir.singerHolding('append');
    const piece = await choir.addPiece();
    const alto = await choir.voicePartNamed('Alto');

    const combined = await valueOf(
      uploadTrack(adder, piece, { label: '  Full   choir ', durationSeconds: 61.4 }),
    );
    const part = await valueOf(
      uploadTrack(adder, piece, {
        voicePart: alto,
        kind: 'part-predominant',
        contentType: 'audio/mp4',
      }),
    );

    expect(await valueOf(reader.call('practiceTracks', { piece }))).toEqual([
      { id: combined, source: { type: 'combined' }, label: 'Full choir', durationSeconds: 61 },
      {
        id: part,
        source: { type: 'part', voicePartId: alto, kind: 'part-predominant' },
        label: '',
        durationSeconds: null,
      },
    ]);
    expect(await opened(reader, 'practice-track', piece, combined)).toEqual({
      bytes: silentMp3(1),
      contentType: 'audio/mpeg',
      size: silentMp3(1).byteLength,
      range: null,
      etag: `"${combined}"`,
    });
    expect((await opened(reader, 'practice-track', piece, part)).contentType).toBe('audio/mp4');
  });

  it('forgets a length that cannot be right', async () => {
    const choir = await newChoir();
    const piece = await choir.addPiece();
    for (const durationSeconds of [0, -5, 86_401]) {
      await valueOf(uploadTrack(choir.librarian, piece, { durationSeconds }));
    }

    const tracks = await valueOf(choir.librarian.call('practiceTracks', { piece }));

    expect(tracks.map((track) => track.durationSeconds)).toEqual([null, null, null]);
  });

  it('is refused, and stores nothing, when it breaks a rule', async () => {
    const choir = await newChoir();
    const piece = await choir.addPiece();
    const voicePart = await choir.voicePartNamed('Alto');
    const refused = (extra: Parameters<typeof uploadTrack>[2], target = piece) =>
      refusalOf(uploadTrack(choir.librarian, target, extra));

    expect(await refused({}, gonePiece())).toBe('NotFound: Piece');
    expect(await refused({ voicePart })).toBe('Invalid: kind');
    expect(await refused({ kind: 'part-only' })).toBe('Invalid: kind');
    expect(await refused({ voicePart: randomUUID(), kind: 'part-only' })).toBe(
      'NotFound: Voice Part',
    );
    expect(await refused({ label: 'x'.repeat(trackLabelMaxLength + 1) })).toBe('Invalid: label');
    for (const contentType of ['audio/wav', 'application/pdf', 'text/plain', '']) {
      expect(await refused({ contentType }), contentType).toBe('Invalid: wrong-type');
    }
    expect(await refused({ bytes: new Uint8Array(0) })).toBe('Invalid: empty');
    expect(await choir.storedFiles()).toEqual([]);
    expect(await refused({ label: 'x'.repeat(trackLabelMaxLength) })).toBeNull();
  });

  it('needs append, whatever else the Singer holds', async () => {
    const choir = await newChoir();
    const piece = await choir.addPiece();
    const editor = await choir.singerHolding('read', 'update', 'delete');

    expect(await refusalOf(uploadTrack(editor, piece))).toBe('NotAllowed: append');
    expect(await refusalOf(uploadScore(editor, piece))).toBe('NotAllowed: append');
    expect(await refusalOf(uploadTrack(choir.visitor, piece))).toBe('NotSignedIn');
    expect(await choir.storedFiles()).toEqual([]);
  });
});

describe('the size of an upload', () => {
  it('may be exactly the limit but no more, and each kind has its own limit', async () => {
    const choir = await newChoir({ uploadLimits: { track: '1', score: '2' } });
    const piece = await choir.addPiece();
    const [one, two] = [uploadLimitBytes(1), uploadLimitBytes(2)];
    const track = (size: number) =>
      uploadTrack(choir.librarian, piece, { bytes: bytesOfSize(size) });
    const score = (size: number) => uploadScore(choir.librarian, piece, { bytes: pdfOfSize(size) });

    expect(await refusalOf(track(one))).toBeNull();
    expect(await refusalOf(track(one + 1))).toBe('Invalid: too-large');
    expect(await refusalOf(score(one + 1))).toBeNull();
    expect(await refusalOf(score(two))).toBeNull();
    expect(await refusalOf(score(two + 1))).toBe('Invalid: too-large');
  });

  it.each([undefined, '', '0', '-2', '2.5', 'ten'])(
    'is limited to 10 MB for tracks and 20 MB for Scores when the setting is %j',
    async (setting) => {
      const choir = await newChoir({ uploadLimits: { track: setting, score: setting } });
      const piece = await choir.addPiece();
      // Refused on the announced size alone, so the body need not be that big.
      const track = (size: number) => refusalOf(uploadTrack(choir.librarian, piece, { size }));
      const score = (size: number) => refusalOf(uploadScore(choir.librarian, piece, { size }));

      expect(await track(uploadLimitBytes(10) + 1)).toBe('Invalid: too-large');
      expect(await score(uploadLimitBytes(20) + 1)).toBe('Invalid: too-large');
      expect(await track(uploadLimitBytes(10))).toBe('Invalid: incomplete');
      expect(await score(uploadLimitBytes(20))).toBe('Invalid: incomplete');
    },
  );

  it('must be what was announced, or nothing is stored', async () => {
    const choir = await newChoir();
    const piece = await choir.addPiece();
    const { byteLength } = silentMp3(1);

    for (const size of [byteLength - 1, byteLength + 1]) {
      expect(await refusalOf(uploadTrack(choir.librarian, piece, { size }))).toBe(
        'Invalid: incomplete',
      );
    }
    expect(await choir.storedFiles()).toEqual([]);
    expect(await valueOf(choir.librarian.call('practiceTracks', { piece }))).toEqual([]);
  });
});

describe('an upload the choir changes under', () => {
  /** A body that does `change` after the upload was checked but before it has arrived. */
  const interrupted = (bytes: Uint8Array<ArrayBuffer>, change: () => Promise<unknown>) =>
    new ReadableStream<Uint8Array>(
      {
        pull: async (controller) => {
          await change();
          controller.enqueue(bytes);
          controller.close();
        },
      },
      { highWaterMark: 0 },
    );

  it('is checked again when it arrives, and its file is removed if it is now refused', async () => {
    const choir = await newChoir();
    const piece = await choir.addPiece();
    const bytes = samplePdf(1);

    const refused = await refusalOf(
      choir.librarian.upload(
        'score',
        {
          piece,
          label: 'Late',
          makeChoirScore: false,
          contentType: 'application/pdf',
          size: bytes.byteLength,
        },
        interrupted(bytes, () => valueOf(choir.librarian.call('deletePiece', { id: piece }))),
      ),
    );

    expect(refused).toBe('NotFound: Piece');
    expect(await choir.storedFiles()).toEqual([]);
  });
});

describe('opening a file', () => {
  it('needs read, and the right Piece', async () => {
    const choir = await newChoir();
    const [piece, other] = [await choir.addPiece(), await choir.addPiece()];
    const id = await valueOf(uploadTrack(choir.librarian, piece));
    const file = { kind: 'practice-track', piece, id } as const;
    const everythingElse = await choir.singerHolding('append', 'update', 'delete');

    expect(await refusalOf(choir.visitor.openFile(file, null))).toBe('NotSignedIn');
    expect(await refusalOf(everythingElse.openFile(file, null))).toBe('NotAllowed: read');
    expect(await refusalOf(choir.librarian.openFile({ ...file, piece: other }, null))).toBe(
      'NotFound: Practice Track',
    );
    expect(await refusalOf(choir.librarian.openFile({ ...file, kind: 'score' }, null))).toBe(
      'NotFound: Score',
    );
  });

  it('sends only the part that was asked for', async () => {
    const choir = await newChoir();
    const piece = await choir.addPiece();
    const id = await valueOf(uploadScore(choir.librarian, piece));
    const open = (range: string) => opened(choir.librarian, 'score', piece, id, range);

    const start = await open('bytes=0-4');
    expect(new TextDecoder().decode(start.bytes)).toBe('%PDF-');
    expect(start).toMatchObject({ range: { start: 0, end: 4 }, size: samplePdf(1).byteLength });
    expect((await open('bytes=-3')).bytes).toEqual(samplePdf(1).slice(-3));
    const beyond = choir.librarian.openFile({ kind: 'score', piece, id }, 'bytes=999999-');
    expect(await refusalOf(beyond)).toBe('Invalid: range');
  });

  it.each([
    [null, null],
    ['bytes=0-', { start: 0, end: 99 }],
    ['bytes=10-19', { start: 10, end: 19 }],
    ['bytes=90-500', { start: 90, end: 99 }],
    ['bytes=-10', { start: 90, end: 99 }],
    ['bytes=-500', { start: 0, end: 99 }],
    ['bytes=100-', 'outside'],
    ['bytes=-0', 'outside'],
    ['bytes=20-10', null],
    ['bytes=0-1,5-6', null],
    ['bytes=-', null],
    ['lines=1-2', null],
  ])('reads the header %j of a 100-byte file as %j', (header, range) => {
    expect(byteRangeOf(header, 100)).toEqual(range);
  });
});

describe('changing a Practice Track', () => {
  it('renames its label and nothing else', async () => {
    const choir = await newChoir();
    const editor = await choir.singerHolding('update');
    const piece = await choir.addPiece();
    const id = trackId(await valueOf(uploadTrack(choir.librarian, piece)));
    const rename = (label: string, target = id) =>
      refusalOf(editor.call('renamePracticeTrack', { id: target, label }));

    expect(await rename('  Rehearsal   3 ')).toBeNull();
    expect(await rename('x'.repeat(trackLabelMaxLength + 1))).toBe('Invalid: label');
    expect(await rename('x', trackId(randomUUID()))).toBe('NotFound: Practice Track');
    const [track] = await valueOf(choir.librarian.call('practiceTracks', { piece }));
    expect(track).toMatchObject({ id, label: 'Rehearsal 3' });
  });

  it('deletes it with its file, once', async () => {
    const choir = await newChoir();
    const piece = await choir.addPiece();
    const id = trackId(await valueOf(uploadTrack(choir.librarian, piece)));
    const remove = () => refusalOf(choir.librarian.call('deletePracticeTrack', { id }));

    expect(await remove()).toBeNull();
    expect(await choir.storedFiles()).toEqual([]);
    expect(await remove()).toBe('NotFound: Practice Track');
  });
});

describe('a Score', () => {
  it('is added with a label, listed in order and may only be a PDF', async () => {
    const choir = await newChoir();
    const piece = await choir.addPiece();
    const add = (extra: Parameters<typeof uploadScore>[2]) =>
      uploadScore(choir.librarian, piece, extra);

    const full = await valueOf(add({ label: '  Full   score ' }));
    const piano = await valueOf(add({ label: 'x'.repeat(scoreLabelMaxLength) }));

    expect(await refusalOf(add({ label: '   ' }))).toBe('Invalid: label');
    expect(await refusalOf(add({ label: 'x'.repeat(scoreLabelMaxLength + 1) }))).toBe(
      'Invalid: label',
    );
    for (const contentType of ['audio/mpeg', 'image/png', 'text/plain']) {
      expect(await refusalOf(add({ contentType })), contentType).toBe('Invalid: wrong-type');
    }
    expect(await refusalOf(uploadScore(choir.librarian, gonePiece()))).toBe('NotFound: Piece');
    expect(await valueOf(choir.librarian.call('scores', { piece }))).toEqual([
      { id: full, label: 'Full score', isChoirScore: false },
      { id: piano, label: 'x'.repeat(scoreLabelMaxLength), isChoirScore: false },
    ]);
  });

  it('is renamed, and deleted with its file', async () => {
    const choir = await newChoir();
    const piece = await choir.addPiece();
    const id = scoreId(await valueOf(uploadScore(choir.librarian, piece)));
    const rename = (label: string, target = id) =>
      refusalOf(choir.librarian.call('renameScore', { id: target, label }));

    expect(await rename(' Piano   reduction ')).toBeNull();
    expect(await rename(' ')).toBe('Invalid: label');
    expect(await rename('x', scoreId(randomUUID()))).toBe('NotFound: Score');
    expect((await valueOf(choir.librarian.call('scores', { piece })))[0]?.label).toBe(
      'Piano reduction',
    );
    expect(await refusalOf(choir.librarian.call('deleteScore', { id }))).toBeNull();
    expect(await choir.storedFiles()).toEqual([]);
    expect(await refusalOf(choir.librarian.call('deleteScore', { id }))).toBe('NotFound: Score');
  });
});

describe('the choir score', () => {
  const choirScores = async ({ librarian }: Choir, piece: PieceId) =>
    (await valueOf(librarian.call('scores', { piece })))
      .filter(({ isChoirScore }) => isChoirScore)
      .map(({ id }) => id);

  it('may be marked with append while there is none, but replaced only with update', async () => {
    const choir = await newChoir();
    const piece = await choir.addPiece();
    const adder = await choir.singerHolding('append');

    const first = await valueOf(uploadScore(adder, piece, { makeChoirScore: true }));
    expect(await refusalOf(uploadScore(adder, piece, { makeChoirScore: true }))).toBe(
      'NotAllowed: update',
    );
    expect(await choir.storedFiles()).toHaveLength(1);
    await valueOf(uploadScore(adder, piece));
    expect(await choirScores(choir, piece)).toEqual([first]);

    const editor = await choir.singerHolding('append', 'update');
    const second = await valueOf(uploadScore(editor, piece, { makeChoirScore: true }));
    expect(await choirScores(choir, piece)).toEqual([second]);
  });

  it('can be chosen afterwards, in place of the current one, and only on its own Piece', async () => {
    const choir = await newChoir();
    const [piece, other] = [await choir.addPiece(), await choir.addPiece()];
    const elsewhere = await valueOf(uploadScore(choir.librarian, other, { makeChoirScore: true }));
    await valueOf(uploadScore(choir.librarian, piece, { makeChoirScore: true }));
    const id = scoreId(await valueOf(uploadScore(choir.librarian, piece)));

    await valueOf(choir.librarian.call('makeChoirScore', { id }));
    await valueOf(choir.librarian.call('makeChoirScore', { id }));

    expect(await choirScores(choir, piece)).toEqual([id]);
    expect(await choirScores(choir, other)).toEqual([elsewhere]);
    expect(
      await refusalOf(choir.librarian.call('makeChoirScore', { id: scoreId(randomUUID()) })),
    ).toBe('NotFound: Score');
  });

  it('is left empty when it is deleted: no other Score takes its place', async () => {
    const choir = await newChoir();
    const piece = await choir.addPiece();
    const id = scoreId(
      await valueOf(uploadScore(choir.librarian, piece, { makeChoirScore: true })),
    );
    await valueOf(uploadScore(choir.librarian, piece));

    await valueOf(choir.librarian.call('deleteScore', { id }));

    expect(await choirScores(choir, piece)).toEqual([]);
  });

  it('is at most one for a Piece in the database too, whoever writes to it', async () => {
    const choir = await newChoir();
    const piece = await choir.addPiece();
    await valueOf(uploadScore(choir.librarian, piece, { makeChoirScore: true }));

    await expect(
      choir.sql`insert into scores values ('s', ${piece}, 'Another', 1, 'path', 1, 0)`,
    ).rejects.toThrow();
  });
});

import { expect, test, type Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { request } from 'node:http';
import { Readable } from 'node:stream';
import { text } from 'node:stream/consumers';
import { setTimeout } from 'node:timers/promises';
import { defaultUploadLimitMiB, uploadLimitBytes } from '../../src/lib/core/upload-rules';
import { trackMessages } from '../../src/lib/core/track-problems';
import { bytesOfSize, silentMp3 } from '../audio-fixtures';
import { addPiece, addTrack, removePiecesTitled } from './choir';
import type { PieceId } from '../../src/lib/core/pieces';
import { sessionCookie } from '../../src/lib/shell/session-cookie';
import { appOrigin } from './origins';
import { signInAsApprovedSinger, signInAsSingerWith } from './support';

/** The titles of the Pieces a test arranges, removed at the end with all they hold. */
const pieces: string[] = [];

test.afterAll(async () => {
  await removePiecesTitled(pieces);
});

const newPiece = async (): Promise<{ readonly id: PieceId; readonly title: string }> => {
  const title = `Piece ${randomUUID().slice(0, 8)}`;
  pieces.push(title);
  return { id: await addPiece(title), title };
};

const openPiece = async (page: Page, id: string): Promise<void> => {
  await page.goto(`/repertoire/${id}`);
  // Interacting before the page has hydrated loses the click.
  await page.waitForLoadState('networkidle');
};

const positionSeconds = async (page: Page): Promise<number> => {
  const [minutes = '0', seconds = '0'] = ((await page.getByTestId('position').textContent()) ?? '')
    .trim()
    .split(':');
  return Number(minutes) * 60 + Number(seconds);
};

test.describe('uploading a Practice Track', () => {
  test('states the types and the limit first, uploads a part track with its kind and label, and plays it', async ({
    page,
    context,
  }) => {
    const piece = await newPiece();
    await signInAsSingerWith(context, ['append']);
    await openPiece(page, piece.id);

    await page.getByTestId('tracks-panel-trigger').click();
    await page.getByRole('button', { name: 'Upload Practice Track' }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByTestId('upload-rules')).toHaveText('MP3 or M4A, up to 10 MB.');
    await expect(dialog.getByRole('button', { name: 'Upload', exact: true })).toBeDisabled();

    await dialog.getByLabel('Audio file').setInputFiles({
      name: 'alto.mp3',
      mimeType: 'audio/mpeg',
      buffer: Buffer.from(silentMp3(30)),
    });
    // A part track needs its kind before it can be sent.
    await expect(dialog.getByRole('button', { name: 'Upload', exact: true })).toBeDisabled();
    await dialog.getByRole('radio', { name: /Part \+ mix/ }).click();
    await dialog.getByLabel(/^Label/).fill('slow tempo');
    await dialog.getByRole('button', { name: 'Upload', exact: true }).click();

    await expect(dialog).toBeHidden();
    const row = page.getByTestId('track');
    await expect(row).toHaveCount(1);
    await expect(row).toContainText('slow tempo');
    await expect(row.getByTestId('kind-badge')).toHaveText('Part + mix');
    await expect(row).toContainText(/\d:\d\d/);

    // Alto is the Singer's part and the Piece has no Combined Track, so it plays by default.
    await expect(page.getByTestId('part-indicator')).toContainText('Alto + mix');
    await page.getByRole('button', { name: 'Start' }).click();
    await expect(page.getByRole('button', { name: 'Pause' })).toBeVisible();
    await expect.poll(() => positionSeconds(page)).toBeGreaterThan(0);
    await page.getByRole('button', { name: 'Forward 10 seconds' }).click();
    await expect.poll(() => positionSeconds(page)).toBeGreaterThanOrEqual(10);
    await page.getByRole('slider', { name: 'Seek' }).fill('25');
    await expect.poll(() => positionSeconds(page)).toBeGreaterThanOrEqual(25);
    await page.getByRole('button', { name: 'Back 10 seconds' }).click();
    await expect.poll(() => positionSeconds(page)).toBeLessThan(25);
    await page.getByRole('button', { name: 'Pause' }).click();
    await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible();
  });

  test('uploads a Combined Track', async ({ page, context }) => {
    const piece = await newPiece();
    await signInAsSingerWith(context, ['append']);
    await openPiece(page, piece.id);

    await page.getByTestId('tracks-panel-trigger').click();
    await page.getByRole('button', { name: 'Upload Practice Track' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('radio', { name: /^All parts/ }).click();
    await dialog.getByLabel('Audio file').setInputFiles({
      name: 'everyone.m4a',
      mimeType: 'audio/mp4',
      buffer: Buffer.from(silentMp3(5)),
    });
    await dialog.getByRole('button', { name: 'Upload', exact: true }).click();

    await expect(dialog).toBeHidden();
    await expect(page.getByTestId('track').getByTestId('kind-badge')).toHaveText('Combined');
    await expect(page.getByTestId('part-indicator')).toContainText('All');
  });

  test('refuses a wrong type and a file over the limit before sending, with a clear message', async ({
    page,
    context,
  }) => {
    const piece = await newPiece();
    await signInAsSingerWith(context, ['append']);
    await openPiece(page, piece.id);

    await page.getByTestId('tracks-panel-trigger').click();
    await page.getByRole('button', { name: 'Upload Practice Track' }).click();
    const dialog = page.getByRole('dialog');
    const upload = dialog.getByRole('button', { name: 'Upload', exact: true });
    await dialog.getByRole('radio', { name: /^All parts/ }).click();

    await dialog.getByLabel('Audio file').setInputFiles({
      name: 'take.wav',
      mimeType: 'audio/wav',
      buffer: Buffer.from(silentMp3(1)),
    });
    await expect(dialog.getByTestId('file-problem')).toContainText('not an MP3 or M4A file');
    await expect(upload).toBeDisabled();

    await dialog.getByLabel('Audio file').setInputFiles({
      name: 'huge.mp3',
      mimeType: 'audio/mpeg',
      buffer: Buffer.from(bytesOfSize(uploadLimitBytes(defaultUploadLimitMiB) + 1)),
    });
    await expect(dialog.getByTestId('file-problem')).toContainText('over 10 MB');
    await expect(upload).toBeDisabled();

    await dialog.getByLabel('Audio file').setInputFiles({
      name: 'fine.mp3',
      mimeType: 'audio/mpeg',
      buffer: Buffer.from(silentMp3(1)),
    });
    await expect(dialog.getByTestId('file-problem')).toHaveCount(0);
    await expect(upload).toBeEnabled();
  });

  test('shows a Singer holding only read no upload button and no row actions, but lets them play', async ({
    page,
    context,
  }) => {
    const piece = await newPiece();
    await addTrack(piece.id, { label: 'everyone' });
    await signInAsApprovedSinger(context);
    await openPiece(page, piece.id);

    await page.getByTestId('tracks-panel-trigger').click();
    await expect(page.getByTestId('track')).toHaveCount(1);
    await expect(page.getByRole('button', { name: 'Upload Practice Track' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /^Actions for/ })).toHaveCount(0);

    await page.getByRole('button', { name: 'Start' }).click();
    await expect(page.getByRole('button', { name: 'Pause' })).toBeVisible();
    await expect.poll(() => positionSeconds(page)).toBeGreaterThan(0);
  });
});

test.describe('which track plays', () => {
  test('plays the Combined Track first, and any other track once from the part indicator', async ({
    page,
    context,
  }) => {
    const piece = await newPiece();
    await addTrack(piece.id, { part: 'Alto', kind: 'part-only' });
    await addTrack(piece.id, { part: 'Bass', kind: 'part-predominant' });
    await addTrack(piece.id, { label: 'everyone' });
    await signInAsApprovedSinger(context);
    await openPiece(page, piece.id);

    const indicator = page.getByTestId('part-indicator');
    await expect(indicator).toContainText('All');

    await indicator.click();
    await page.getByRole('radio', { name: 'Alto', exact: true }).click();
    await expect(indicator).toContainText('Alto only');
    await page.getByRole('radio', { name: 'Bass', exact: true }).click();
    await expect(indicator).toContainText('Bass + mix');
    await page.getByRole('radio', { name: /^All parts/ }).click();
    await expect(indicator).toContainText('All');
    // Tenor has no track on this Piece.
    await expect(page.getByRole('radio', { name: 'Tenor', exact: true })).toBeDisabled();
  });

  test('falls back to the Singer’s own part when there is no Combined Track', async ({
    page,
    context,
  }) => {
    const piece = await newPiece();
    await addTrack(piece.id, { part: 'Tenor', kind: 'part-only' });
    await addTrack(piece.id, { part: 'Alto', kind: 'part-predominant' });
    await signInAsApprovedSinger(context);
    await openPiece(page, piece.id);

    await expect(page.getByTestId('part-indicator')).toContainText('Alto + mix');
  });

  test('plays the first uploaded when a Piece has several tracks for the same part', async ({
    page,
    context,
  }) => {
    const piece = await newPiece();
    const alto = 'Alto';
    await addTrack(piece.id, { part: alto, kind: 'part-only', label: 'first' });
    await addTrack(piece.id, { part: alto, kind: 'part-predominant', label: 'second' });
    await signInAsApprovedSinger(context);
    await openPiece(page, piece.id);

    await expect(page.getByTestId('part-indicator')).toContainText('Alto only');
  });

  test('never starts by itself', async ({ page, context }) => {
    const piece = await newPiece();
    await addTrack(piece.id);
    await signInAsApprovedSinger(context);
    await openPiece(page, piece.id);

    await expect(page.getByRole('button', { name: 'Start' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Pause' })).toHaveCount(0);
    await expect(page.getByTestId('player')).not.toContainText('Running order');
  });
});

test.describe('managing Practice Tracks', () => {
  test('lets a Singer with update rename a label', async ({ page, context }) => {
    const piece = await newPiece();
    await addTrack(piece.id, { label: 'old name' });
    await signInAsSingerWith(context, ['update']);
    await openPiece(page, piece.id);

    await page.getByTestId('tracks-panel-trigger').click();
    await page.getByRole('button', { name: /^Actions for old name/ }).click();
    await page.getByRole('menuitem', { name: 'Rename label…' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Label').fill('new name');
    await dialog.getByRole('button', { name: 'Save label' }).click();

    await expect(dialog).toBeHidden();
    await expect(page.getByTestId('track')).toContainText('new name');
    await expect(page.getByRole('menuitem', { name: 'Delete…' })).toHaveCount(0);
  });

  test('lets a Singer with delete remove a track, and shows only the action they may use', async ({
    page,
    context,
  }) => {
    const piece = await newPiece();
    await addTrack(piece.id, { label: 'wrong one' });
    await signInAsSingerWith(context, ['delete']);
    await openPiece(page, piece.id);

    await page.getByTestId('tracks-panel-trigger').click();
    await page.getByRole('button', { name: /^Actions for wrong one/ }).click();
    await expect(page.getByRole('menuitem', { name: 'Rename label…' })).toHaveCount(0);
    await page.getByRole('menuitem', { name: 'Delete…' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Delete track' }).click();

    await expect(page.getByTestId('track')).toHaveCount(0);
    await expect(page.getByText('No Practice Track for this Piece yet.')).toBeVisible();
  });
});

test.describe('the audio address', () => {
  test('serves a signed-in Singer with seeking and a one-hour private cache, and nobody else', async ({
    context,
    playwright,
    baseURL,
  }) => {
    const piece = await newPiece();
    const track = await addTrack(piece.id);
    await signInAsApprovedSinger(context);
    const path = `/repertoire/${piece.id}/tracks/${track}/audio`;

    const signedIn = await context.request.get(path, { headers: { range: 'bytes=0-99' } });
    expect(signedIn.status()).toBe(206);
    expect(signedIn.headers()['content-range']).toMatch(/^bytes 0-99\//);
    expect(signedIn.headers()['accept-ranges']).toBe('bytes');
    expect(signedIn.headers()['cache-control']).toBe('private, max-age=3600');
    expect((await signedIn.body()).byteLength).toBe(100);

    const whole = await context.request.get(path);
    expect(whole.status()).toBe(200);

    const stranger = await playwright.request.newContext({ baseURL: baseURL ?? '' });
    const refused = await stranger.get(path, { maxRedirects: 0 });
    expect(refused.status()).toBe(303);
    expect(refused.headers()['content-type'] ?? '').not.toContain('audio');
    await stranger.dispose();
  });

  test('is not found for a track on another Piece', async ({ context }) => {
    const piece = await newPiece();
    const other = await newPiece();
    const track = await addTrack(piece.id);
    await signInAsApprovedSinger(context);

    const missing = await context.request.get(`/repertoire/${other.id}/tracks/${track}/audio`);

    expect(missing.status()).toBe(404);
  });
});

test.describe('the upload address', () => {
  const upload = (path: string, body: Uint8Array, contentType = 'audio/mpeg') => ({
    path: `${path}/uploads?upload=practice-track&label=`,
    options: { headers: { 'content-type': contentType }, data: Buffer.from(body) },
  });

  test('refuses a Singer without append, whatever the page offers', async ({ context }) => {
    const piece = await newPiece();
    await signInAsApprovedSinger(context);
    const { path, options } = upload(`/repertoire/${piece.id}`, silentMp3(1));

    const refused = await context.request.post(path, options);

    expect(refused.status()).toBe(400);
    expect(await refused.json()).toEqual({ problem: trackMessages['not-allowed'] });
  });

  test('refuses a wrong type and a file over the limit, in the words the dialog uses', async ({
    context,
  }) => {
    const piece = await newPiece();
    await signInAsSingerWith(context, ['append']);
    const page = `/repertoire/${piece.id}`;

    const wrong = upload(page, silentMp3(1), 'audio/wav');
    const wrongType = await context.request.post(wrong.path, wrong.options);
    expect(await wrongType.text()).toContain('not an MP3 or M4A file');

    const huge = upload(page, bytesOfSize(uploadLimitBytes(defaultUploadLimitMiB) + 1));
    const tooLarge = await context.request.post(huge.path, huge.options);
    expect(tooLarge.status()).toBe(400);
    expect(await tooLarge.text()).toContain('over 10 MB');
  });

  // Answering sooner cuts the connection under a file still on its way, and the reason can be lost.
  test('takes the whole of a refused file before saying why', async ({ context }) => {
    const piece = await newPiece();
    const singer = await signInAsSingerWith(context, ['append']);
    const { path } = upload(`/repertoire/${piece.id}`, silentMp3(1));

    const size = uploadLimitBytes(defaultUploadLimitMiB) + 1;
    const answer = await sendSlowly(path, singer.token, size);

    expect(answer).toEqual({
      status: 400,
      body: expect.stringContaining('over 10 MB'),
      sentFirst: size,
    });
  });
});

/** Posts this many bytes over a second or so, and says how many had gone when the answer came. */
const sendSlowly = (
  path: string,
  token: string,
  size: number,
): Promise<{
  readonly status: number | undefined;
  readonly body: string;
  readonly sentFirst: number;
}> =>
  new Promise((resolve, reject) => {
    let sent = 0;
    const sending = request(
      `${appOrigin}${path}`,
      {
        method: 'POST',
        headers: {
          cookie: `${sessionCookie}=${token}`,
          origin: appOrigin,
          'content-type': 'audio/mpeg',
          'content-length': size,
        },
      },
      (response) => {
        const sentFirst = sent;
        text(response).then((body) => {
          resolve({ status: response.statusCode, body, sentFirst });
        }, reject);
      },
    );
    sending.on('error', reject);
    const chunks = async function* () {
      const chunk = 256 * 1024;
      while (sent < size) {
        const next = Math.min(chunk, size - sent);
        sent += next;
        yield Buffer.alloc(next);
        await setTimeout(25);
      }
    };
    Readable.from(chunks()).pipe(sending);
  });

import { expect, test, type Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import {
  addPerformance,
  addPiece,
  addTrack,
  removePerformancesNamed,
  removePiecesTitled,
} from './choir';
import type { PieceId } from '../../src/lib/core/pieces';
import { signInAsApprovedSinger } from './support';

const unique = (): string => randomUUID().slice(0, 8);

/** What a test adds, removed afterwards so the shared database is left as it was found. */
const made: { performances: string[]; pieces: string[] } = { performances: [], pieces: [] };

test.afterEach(async () => {
  await removePerformancesNamed(made.performances);
  await removePiecesTitled(made.pieces);
  made.performances = [];
  made.pieces = [];
});

/** A Practice Track for a Voice Part, or the Combined Track when no part is given. */
type Track = { readonly part?: string };

/** A Piece with these Practice Tracks listed. */
const newPiece = async (title: string, tracks: readonly Track[] = []): Promise<PieceId> => {
  made.pieces.push(title);
  const id = await addPiece(title);
  for (const track of tracks) await addTrack(id, track);
  return id;
};

/** A Performance holding these Pieces in this order. */
const newPerformance = (name: string, pieceIds: readonly PieceId[] = []): Promise<string> => {
  made.performances.push(name);
  return addPerformance(name, pieceIds);
};

const openOverview = async (page: Page, id: string) => {
  await page.goto(`/?overview=${id}`);
  // Interacting before the page has hydrated loses the click.
  await page.waitForLoadState('networkidle');
};

/** A Performance whose three Pieces an Alto hears differently: All, nothing at all, and no Alto track. */
const mixedPerformance = async () => {
  const name = `Spring ${unique()}`;
  const [both, empty, tenor] = [`Both ${unique()}`, `Empty ${unique()}`, `Tenor ${unique()}`];
  const id = await newPerformance(name, [
    await newPiece(both, [{ part: 'Alto' }, {}]),
    await newPiece(empty),
    await newPiece(tenor, [{ part: 'Tenor' }]),
  ]);
  return { id, name, both, empty, tenor };
};

test.describe('the Play-through options in the Overview', () => {
  test('change what each Piece plays, which are skipped and the count, live, and Play starts with them', async ({
    page,
    context,
  }) => {
    const { id, name, both, empty, tenor } = await mixedPerformance();
    await signInAsApprovedSinger(context);
    await openOverview(page, id);

    const overview = page.getByRole('dialog', { name });
    const row = (title: string) => overview.getByRole('listitem').filter({ hasText: title });
    const skipEmpty = overview.getByRole('switch', { name: 'Skip Pieces with nothing to play' });
    const preferVoicePart = overview.getByRole('switch', { name: 'Prefer my Voice Part' });
    const play = overview.getByRole('link', { name: /^Play through/ });

    // Both start off on a device that has never changed them.
    await expect(skipEmpty).not.toBeChecked();
    await expect(preferVoicePart).not.toBeChecked();
    await expect(row(both)).toContainText('All');
    await expect(row(empty)).toContainText('No tracks yet');
    await expect(row(tenor)).toContainText('No Alto track');
    await expect(play).toHaveText('Play through · 3 Pieces');

    await preferVoicePart.click();
    await expect(row(both)).toContainText('Alto only');
    await expect(play).toHaveText('Play through · 3 Pieces');

    await skipEmpty.click();
    await expect(row(empty)).toContainText('Skipped · No tracks yet');
    await expect(row(tenor)).toContainText('Skipped · No Alto track');
    await expect(row(both)).not.toContainText('Skipped');
    await expect(play).toHaveText('Play through · 1 Piece');

    await play.click();

    await expect(page).toHaveURL(`/performances/${id}/play?skip-empty=1&prefer-voice-part=1`);
    // The player starts at the first Piece it stops at, with the options the address carries.
    await expect(page.getByTestId('player').getByRole('heading', { level: 1 })).toHaveText(both);
    await expect(page.getByTestId('player')).toContainText('Alto only');

    await page.getByRole('link', { name: 'Back to the Overview' }).first().click();
    await expect(page.getByRole('dialog', { name })).toBeVisible();
  });

  test('are remembered on this device, for every Performance', async ({ page, context }) => {
    const { id, name } = await mixedPerformance();
    const other = `Autumn ${unique()}`;
    const otherId = await newPerformance(other, [await newPiece(`Solo ${unique()}`, [{}])]);
    await signInAsApprovedSinger(context);
    await openOverview(page, id);

    await page
      .getByRole('dialog', { name })
      .getByRole('switch', { name: 'Skip Pieces with nothing to play' })
      .click();
    await page.keyboard.press('Escape');
    await openOverview(page, otherId);

    const overview = page.getByRole('dialog', { name: other });
    await expect(
      overview.getByRole('switch', { name: 'Skip Pieces with nothing to play' }),
    ).toBeChecked();
    await expect(overview.getByRole('switch', { name: 'Prefer my Voice Part' })).not.toBeChecked();
  });

  test('start off when what the device remembers cannot be read', async ({ page, context }) => {
    const { id, name } = await mixedPerformance();
    await signInAsApprovedSinger(context);
    await context.addInitScript(() => {
      localStorage.setItem('prova-playthrough-options', 'not options');
    });
    await openOverview(page, id);

    const overview = page.getByRole('dialog', { name });
    await expect(
      overview.getByRole('switch', { name: 'Skip Pieces with nothing to play' }),
    ).not.toBeChecked();
    await expect(overview.getByRole('switch', { name: 'Prefer my Voice Part' })).not.toBeChecked();
  });

  test('leave Play disabled only when there is nothing to stop at', async ({ page, context }) => {
    const name = `Empty ${unique()}`;
    const id = await newPerformance(name, [await newPiece(`Nothing ${unique()}`)]);
    await signInAsApprovedSinger(context);
    await openOverview(page, id);

    const overview = page.getByRole('dialog', { name });
    // With skip-empty off, a Play-through still starts and pauses at the empty Piece.
    await expect(overview.getByRole('link', { name: 'Play through · 1 Piece' })).toBeVisible();

    await overview.getByRole('switch', { name: 'Skip Pieces with nothing to play' }).click();

    await expect(overview.getByRole('button', { name: 'Play through · 0 Pieces' })).toBeDisabled();
  });
});

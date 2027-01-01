import { expect, test, type Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { addEvent, addPiece, addTrack, removeEventsNamed, removePiecesTitled } from './choir';
import type { PieceId } from '../../src/lib/core/pieces';
import { signInAsApprovedSinger, signInAsSingerWith } from './support';

const unique = (): string => randomUUID().slice(0, 8);

/** What a test adds, removed afterwards so the shared database is left as it was found. */
const made: { events: string[]; pieces: string[] } = { events: [], pieces: [] };

test.afterEach(async () => {
  await removeEventsNamed(made.events);
  await removePiecesTitled(made.pieces);
  made.events = [];
  made.pieces = [];
});

type Track = { readonly part?: string; readonly kind?: 'part-only' | 'part-predominant' };

/** A Piece with these Practice Tracks listed. */
const newPiece = async (title: string, tracks: readonly Track[] = []): Promise<PieceId> => {
  made.pieces.push(title);
  const id = await addPiece(title);
  for (const track of tracks) await addTrack(id, track);
  return id;
};

/** An Event holding these Pieces in this order. */
const newEvent = (
  name: string,
  startsAt: string,
  endsAt: string,
  pieceIds: readonly PieceId[] = [],
): Promise<string> => {
  made.events.push(name);
  return addEvent(name, pieceIds, startsAt, endsAt);
};

const openHome = async (page: Page): Promise<void> => {
  await page.goto('/');
  // Interacting before the page has hydrated loses the click.
  await page.waitForLoadState('networkidle');
};

// Far in the future, so it is never the next Event whatever else the shared database holds.
const later = ['2090-06-01T18:00:00Z', '2090-06-01T20:00:00Z'] as const;

test.describe('Home', () => {
  test('lists each Event’s Pieces with what the Singer would hear, and opens its Overview', async ({
    page,
    context,
  }) => {
    const name = `Gala ${unique()}`;
    const [combined, mine, empty] = [`All ${unique()}`, `Mine ${unique()}`, `Bare ${unique()}`];
    await newEvent(name, ...later, [
      await newPiece(combined, [{ part: 'Alto', kind: 'part-only' }, {}]),
      await newPiece(mine, [{ part: 'Alto', kind: 'part-predominant' }]),
      await newPiece(empty),
    ]);
    await signInAsApprovedSinger(context);

    await openHome(page);

    const tile = page.getByRole('main').getByRole('link', { name: new RegExp(name) });
    await expect(tile.getByRole('listitem')).toHaveText([
      new RegExp(`1\\s*${combined}\\s*All`),
      new RegExp(`2\\s*${mine}\\s*Alto \\+ mix`),
      new RegExp(`3\\s*${empty}\\s*No tracks yet`),
    ]);

    await expect(page.getByRole('main').getByRole('button', { name: /^Actions for/ })).toHaveCount(
      0,
    );
    await tile.click();
    await expect(page.getByRole('dialog', { name })).toBeVisible();
  });

  test('offers New Event only to a Singer with append', async ({ page, context }) => {
    await signInAsApprovedSinger(context);
    await openHome(page);
    const newEventButton = page.getByRole('main').getByRole('button', { name: 'New Event' });
    await expect(newEventButton).toHaveCount(0);

    await context.clearCookies();
    await signInAsSingerWith(context, ['append']);
    await openHome(page);
    await newEventButton.click();
    await expect(page.getByRole('dialog', { name: 'New Event' })).toBeVisible();
  });

  test('gives a Singer with update and delete a menu on each Event', async ({ page, context }) => {
    const name = `Managed ${unique()}`;
    await newEvent(name, ...later);
    await signInAsSingerWith(context, ['update', 'delete']);

    await openHome(page);

    await page
      .getByRole('main')
      .getByRole('button', { name: `Actions for ${name}` })
      .click();
    await expect(page.getByRole('menuitem')).toHaveText([
      'Edit Event…',
      'Mark as major',
      'Delete Event…',
    ]);
    await page.getByRole('menuitem', { name: 'Edit Event…' }).click();
    await expect(page.getByRole('dialog', { name: 'Edit Event' }).getByLabel('Name')).toHaveValue(
      name,
    );
  });

  test('deletes an Event from its menu and leaves Home usable', async ({ page, context }) => {
    const [name, other] = [`Doomed ${unique()}`, `Stays ${unique()}`];
    await newEvent(name, ...later);
    await newEvent(other, ...later);
    await signInAsSingerWith(context, ['delete']);
    await openHome(page);

    const main = page.getByRole('main');
    await main.getByRole('button', { name: `Actions for ${name}` }).click();
    await page.getByRole('menuitem', { name: 'Delete Event…' }).click();
    await page.getByRole('button', { name: 'Delete Event' }).click();

    await expect(main.getByRole('link', { name: new RegExp(name) })).toHaveCount(0);
    await expect(page.getByRole('alertdialog')).toHaveCount(0);
    await main.getByRole('link', { name: new RegExp(other) }).click();
    await expect(page.getByRole('dialog', { name: other })).toBeVisible();
  });

  test('shows an Event in progress as the next one, largest', async ({ page, context }) => {
    // Only one Event can be the next, and both layouts share the database, so this runs once.
    test.skip(test.info().project.name !== 'desktop', 'the next Event is shared state');
    const name = `Under way ${unique()}`;
    const hour = 60 * 60 * 1000;
    await newEvent(
      name,
      new Date(Date.now() - hour).toISOString(),
      new Date(Date.now() + hour).toISOString(),
    );
    await signInAsApprovedSinger(context);

    await openHome(page);

    await expect(
      page.getByRole('main').getByRole('link', { name: `Open ${name} overview` }),
    ).toContainText(/^Next Event · On now/);
  });

  test('keeps past Events collapsed above the Today marker until asked', async ({
    page,
    context,
  }) => {
    const name = `Old ${unique()}`;
    await newEvent(name, '1990-06-01T18:00:00Z', '1990-06-01T20:00:00Z');
    await signInAsApprovedSinger(context);

    await openHome(page);

    const main = page.getByRole('main');
    await expect(main.getByText(/^Today/)).toBeVisible();
    const tile = main.getByRole('link', { name: new RegExp(name) });
    await expect(tile).toBeHidden();

    await main.getByRole('button', { name: /^\d+ past Events?$/ }).click();
    await tile.click();
    await expect(page.getByRole('dialog', { name })).toBeVisible();
  });
});

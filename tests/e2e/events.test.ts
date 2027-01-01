import { expect, test, type Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { addEvent, addPiece, owner, removeEventsNamed, removePiecesTitled, valueOf } from './choir';
import type { PieceId } from '../../src/lib/core/pieces';
import {
  isDesktopLayout,
  openNavigation,
  signInAsApprovedSinger,
  signInAsSingerWith,
} from './support';

const unique = (): string => randomUUID().slice(0, 8);

/** What a test adds, removed afterwards so the shared database is left as it was found. */
const made: { events: string[]; pieces: string[] } = { events: [], pieces: [] };

test.afterEach(async () => {
  await removeEventsNamed(made.events);
  await removePiecesTitled(made.pieces);
  made.events = [];
  made.pieces = [];
});

const newPiece = (title: string): Promise<PieceId> => {
  made.pieces.push(title);
  return addPiece(title);
};

/** An Event holding these Pieces in this order. */
const newEvent = (
  name: string,
  pieceIds: readonly PieceId[] = [],
  startsAt?: string,
  endsAt?: string,
): Promise<string> => {
  made.events.push(name);
  return addEvent(name, pieceIds, startsAt, endsAt);
};

const settle = async (page: Page): Promise<void> => {
  // Interacting before the page has hydrated loses the click.
  await page.waitForLoadState('networkidle');
};

test.describe('creating an Event', () => {
  test('lets a Singer with append create one from the sidebar, with its first Pieces', async ({
    page,
    context,
  }) => {
    const name = `Spring ${unique()}`;
    made.events.push(name);
    const [first, second] = [`Ave ${unique()}`, `Gloria ${unique()}`];
    await newPiece(first);
    await newPiece(second);
    await signInAsSingerWith(context, ['append']);
    await page.goto('/repertoire');
    await settle(page);

    const navigation = await openNavigation(page);
    await navigation.getByRole('button', { name: 'New Event' }).click();
    const dialog = page.getByRole('dialog', { name: 'New Event' });
    await dialog.getByRole('button', { name: /^Performance/ }).click();
    await dialog.getByLabel('Name').fill(name);
    await dialog.getByLabel('Starts').fill('2030-05-01T19:00');
    await dialog.getByLabel('Ends').fill('2030-05-01T21:00');
    await dialog.getByLabel('Venue (optional)').fill('Town Hall');
    await dialog.getByLabel('Find Pieces').fill(second);
    await dialog.getByRole('checkbox', { name: new RegExp(second) }).click();
    await dialog.getByLabel('Find Pieces').fill(first);
    await dialog.getByRole('checkbox', { name: new RegExp(first) }).click();
    await dialog.getByRole('button', { name: 'Add Event' }).click();

    await expect(dialog).toBeHidden();
    const overview = page.getByRole('dialog', { name });
    await expect(overview.getByText('Wed 1 May 2030, 19:00–21:00 · Town Hall')).toBeVisible();
    await expect(overview.getByRole('listitem')).toHaveText([
      new RegExp(`1.*${second}`),
      new RegExp(`2.*${first}`),
    ]);
  });
});

const openOverview = async (page: Page, id: string) => {
  await page.goto(`/repertoire?overview=${id}`);
  await settle(page);
};

test.describe('the Event Overview', () => {
  test('lists the Pieces in order, with no menus for a Singer with only read', async ({
    page,
    context,
  }) => {
    const name = `Read only ${unique()}`;
    const [first, second] = [`One ${unique()}`, `Two ${unique()}`];
    const id = await newEvent(name, [await newPiece(first), await newPiece(second)]);
    await signInAsApprovedSinger(context);

    await openOverview(page, id);

    const overview = page.getByRole('dialog', { name });
    await expect(overview.getByRole('listitem')).toHaveText([
      new RegExp(`1.*${first}`),
      new RegExp(`2.*${second}`),
    ]);
    await expect(overview.getByRole('button', { name: /^Actions for/ })).toHaveCount(0);
  });

  test('opens a Piece from its row', async ({ page, context }) => {
    const name = `Rows ${unique()}`;
    const title = `Opened ${unique()}`;
    const id = await newEvent(name, [await newPiece(title)]);
    await signInAsApprovedSinger(context);
    await openOverview(page, id);

    await page
      .getByRole('dialog', { name })
      .getByRole('link', { name: new RegExp(title) })
      .click();

    await expect(page.getByRole('heading', { level: 1 })).toHaveText(title);
    await expect(page.getByRole('dialog')).toBeHidden();
  });

  test('lets a Singer with update remove a Piece from this Event', async ({ page, context }) => {
    const name = `Remove ${unique()}`;
    const [kept, gone] = [`Kept ${unique()}`, `Gone ${unique()}`];
    const id = await newEvent(name, [await newPiece(kept), await newPiece(gone)]);
    await signInAsSingerWith(context, ['update']);
    await openOverview(page, id);

    const overview = page.getByRole('dialog', { name });
    await overview.getByRole('button', { name: `Actions for ${gone}` }).click();
    await page.getByRole('menuitem', { name: 'Remove from this Event' }).click();

    await expect(overview.getByRole('listitem')).toHaveText([new RegExp(`1.*${kept}`)]);
  });

  test('lets a Singer with update reorder the Pieces from the keyboard, and keeps the order', async ({
    page,
    context,
  }) => {
    const name = `Order ${unique()}`;
    const [first, second] = [`First ${unique()}`, `Second ${unique()}`];
    const id = await newEvent(name, [await newPiece(first), await newPiece(second)]);
    await signInAsSingerWith(context, ['update']);
    await openOverview(page, id);

    const saved = page.waitForResponse(
      (response) => response.url().includes('?/reorder') && response.request().method() === 'POST',
    );
    await page.getByLabel(`Drag to reorder ${second}`).focus();
    await page.keyboard.press('Enter');
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('Enter');
    expect((await saved).ok()).toBe(true);

    await page.reload();
    await settle(page);
    await expect(page.getByRole('dialog', { name }).getByRole('listitem')).toHaveText([
      new RegExp(`1.*${second}`),
      new RegExp(`2.*${first}`),
    ]);
  });

  test('lets a Singer with update edit a past Event', async ({ page, context }) => {
    const name = `Past ${unique()}`;
    const renamed = `Renamed ${unique()}`;
    made.events.push(renamed);
    const id = await newEvent(name, [], '2020-06-01T18:00:00Z', '2020-06-01T20:00:00Z');
    await signInAsSingerWith(context, ['update']);
    await openOverview(page, id);

    await page.getByRole('button', { name: `Actions for ${name}` }).click();
    await page.getByRole('menuitem', { name: 'Edit Event…' }).click();
    const dialog = page.getByRole('dialog', { name: 'Edit Event' });
    await dialog.getByLabel('Name').fill(renamed);
    // Entered and shown in the Choir Time Zone, whichever it is.
    await dialog.getByLabel('Starts').fill('2020-06-01T18:00');
    await dialog.getByLabel('Ends').fill('2020-06-01T20:00');
    await dialog.getByLabel('Venue (optional)').fill('Chapel');
    await dialog.getByRole('button', { name: 'Save Event' }).click();

    await expect(dialog).toBeHidden();
    const overview = page.getByRole('dialog', { name: renamed });
    await expect(overview.getByText('Mon 1 Jun 2020, 18:00–20:00 · Chapel')).toBeVisible();
  });

  test('shows an end before the start inside the edit dialog', async ({ page, context }) => {
    const name = `Backwards ${unique()}`;
    const id = await newEvent(name);
    await signInAsSingerWith(context, ['update']);
    await openOverview(page, id);

    await page.getByRole('button', { name: `Actions for ${name}` }).click();
    await page.getByRole('menuitem', { name: 'Edit Event…' }).click();
    const dialog = page.getByRole('dialog', { name: 'Edit Event' });
    await dialog.getByLabel('Ends').fill('2030-06-01T17:00');
    await dialog.getByRole('button', { name: 'Save Event' }).click();

    await expect(dialog.getByRole('alert')).toHaveText(/end must come after its start/);
  });

  test('lets a Singer with delete delete it, after saying its Pieces stay', async ({
    page,
    context,
  }) => {
    const name = `Doomed ${unique()}`;
    const title = `Survivor ${unique()}`;
    const id = await newEvent(name, [await newPiece(title)]);
    await signInAsSingerWith(context, ['delete']);
    await openOverview(page, id);

    await page.getByRole('button', { name: `Actions for ${name}` }).click();
    await page.getByRole('menuitem', { name: 'Delete Event…' }).click();
    const confirm = page.getByRole('alertdialog', { name: `Delete ${name}?` });
    await expect(confirm).toContainText('Its Pieces stay in the Repertoire.');
    await confirm.getByRole('button', { name: 'Delete Event' }).click();

    await expect(page.getByRole('dialog')).toBeHidden();
    await expect(page).toHaveURL(/\/repertoire$/);
    await expect(page.getByRole('link', { name: new RegExp(title) })).toBeVisible();
  });
});

const openPiece = async (page: Page, id: string) => {
  await page.goto(`/repertoire/${id}`);
  await settle(page);
};

test.describe('a Piece and its Events', () => {
  test('lets a Singer with update add a Piece to several Events, at the end of each', async ({
    page,
    context,
  }) => {
    const title = `Added ${unique()}`;
    const held = `Held ${unique()}`;
    const piece = await newPiece(title);
    const [soon, later, past, already] = [
      `Soon ${unique()}`,
      `Later ${unique()}`,
      `Past ${unique()}`,
      `Already ${unique()}`,
    ];
    const soonId = await newEvent(
      soon,
      [await newPiece(held)],
      '2030-01-01T18:00:00Z',
      '2030-01-01T20:00:00Z',
    );
    await newEvent(later, [], '2030-02-01T18:00:00Z', '2030-02-01T20:00:00Z');
    await newEvent(past, [], '2020-01-01T18:00:00Z', '2020-01-01T20:00:00Z');
    await newEvent(already, [piece], '2030-03-01T18:00:00Z', '2030-03-01T20:00:00Z');
    await signInAsSingerWith(context, ['update']);
    await openPiece(page, piece);

    await page.getByRole('button', { name: `Actions for ${title}` }).click();
    await page.getByRole('menuitem', { name: 'Add to an Event…' }).click();
    const dialog = page.getByRole('dialog', { name: 'Add to an Event' });
    // Upcoming first, soonest first, then past ones.
    const offered = dialog
      .locator('label')
      .filter({ hasText: new RegExp(`${soon}|${later}|${already}|${past}`) });
    await expect(offered).toHaveText([
      new RegExp(soon),
      new RegExp(later),
      new RegExp(already),
      new RegExp(past),
    ]);
    await expect(dialog.getByRole('checkbox', { name: new RegExp(already) })).toBeChecked();
    await expect(dialog.getByRole('checkbox', { name: new RegExp(already) })).toBeDisabled();
    await dialog.getByRole('checkbox', { name: new RegExp(soon) }).click();
    await dialog.getByRole('checkbox', { name: new RegExp(past) }).click();
    await dialog.getByRole('button', { name: 'Add' }).click();

    await expect(dialog).toBeHidden();
    const listed = page.getByRole('region', { name: 'In Events' }).getByRole('link');
    await expect(listed).toHaveText([soon, already, past]);

    await openPieceOverview(page, soonId);
    await expect(page.getByRole('dialog', { name: soon }).getByRole('listitem')).toHaveText([
      new RegExp(`1.*${held}`),
      new RegExp(`2.*${title}`),
    ]);
  });

  test('offers Add to an Event from the Piece’s row in the Repertoire too', async ({
    page,
    context,
  }) => {
    const title = `From the list ${unique()}`;
    const name = `Listed in ${unique()}`;
    const piece = await newPiece(title);
    await newEvent(name);
    await signInAsSingerWith(context, ['update']);
    await page.goto('/repertoire');
    await settle(page);

    await page.getByRole('button', { name: `Actions for ${title}` }).click();
    await page.getByRole('menuitem', { name: 'Add to an Event…' }).click();
    const dialog = page.getByRole('dialog', { name: 'Add to an Event' });
    await dialog.getByRole('checkbox', { name: new RegExp(name) }).click();
    await dialog.getByRole('button', { name: 'Add' }).click();
    await expect(dialog).toBeHidden();

    await openPiece(page, piece);
    await expect(page.getByRole('region', { name: 'In Events' }).getByRole('link')).toHaveText([
      name,
    ]);
  });

  test('does not offer Add to an Event without update', async ({ page, context }) => {
    const title = `Not mine ${unique()}`;
    const piece = await newPiece(title);
    await signInAsSingerWith(context, ['append']);
    await openPiece(page, piece);

    await expect(page.getByRole('button', { name: `Actions for ${title}` })).toHaveCount(0);
  });

  test('lists the Events a Piece is in on its page, each opening its Overview', async ({
    page,
    context,
  }) => {
    const title = `Listed ${unique()}`;
    const name = `Gala ${unique()}`;
    const piece = await newPiece(title);
    await newEvent(name, [piece]);
    await signInAsApprovedSinger(context);
    await openPiece(page, piece);

    await page.getByRole('region', { name: 'In Events' }).getByRole('link', { name }).click();

    await expect(page.getByRole('dialog', { name })).toBeVisible();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(title);
  });
});

const openPieceOverview = async (page: Page, id: string) => {
  await page.goto(`${new URL(page.url()).pathname}?overview=${id}`);
  await settle(page);
};

test.describe('the sidebar', () => {
  test('lists upcoming Events and leaves out past ones', async ({ page, context }) => {
    const [past, upcoming] = [`Was ${unique()}`, `Will ${unique()}`];
    await newEvent(past, [], '2020-01-01T18:00:00Z', '2020-01-01T20:00:00Z');
    await newEvent(upcoming, [], '2030-01-01T18:00:00Z', '2030-01-01T20:00:00Z');
    await signInAsApprovedSinger(context);
    await page.goto('/repertoire');

    const navigation = await openNavigation(page);
    const links = navigation
      .getByRole('link')
      .filter({ hasText: new RegExp(`${past}|${upcoming}`) });
    await expect(links).toHaveText([new RegExp(upcoming)]);
    await expect(navigation.getByRole('button', { name: 'New Event' })).toHaveCount(0);
  });
});

test.describe('the Choir Time Zone', () => {
  // Every test file shares the one setting, so only one project changes it, and puts it back.
  test.skip(({ page }) => !isDesktopLayout(page), 'one project changes the shared setting');

  test.afterEach(async () => {
    await valueOf((await owner()).call('setChoirTimeZone', { choirTimeZone: 'UTC' }));
  });

  test('is set in Appearance by a Singer with manage-users, and Event times follow it', async ({
    page,
    context,
  }) => {
    const name = `Sydney ${unique()}`;
    const id = await newEvent(name, [], '2030-06-01T18:00:00Z', '2030-06-01T20:00:00Z');
    await signInAsSingerWith(context, ['manage-users']);
    await page.goto('/admin/appearance');
    await settle(page);

    await page.getByLabel('Choir Time Zone').selectOption('Australia/Sydney');
    const saved = page.waitForResponse(
      (response) => response.url().includes('?/timeZone') && response.request().method() === 'POST',
    );
    await page.getByRole('button', { name: 'Save time zone' }).click();
    expect((await saved).ok()).toBe(true);
    await page.reload();
    await expect(page.getByLabel('Choir Time Zone')).toHaveValue('Australia/Sydney');

    await openOverview(page, id);
    await expect(
      page.getByRole('dialog', { name }).getByText('Sun 2 Jun 2030, 04:00–06:00'),
    ).toBeVisible();
  });
});

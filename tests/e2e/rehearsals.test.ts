import { expect, test, type Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { addEvent, addPiece, addTrack, removeEventsNamed, removePiecesTitled } from './choir';
import { openNavigation, signInAsSingerWith } from './support';

// The lists show only the next Rehearsal of the whole choir, which the tests share, so this is the
// only file that makes any, and it runs once: at both sizes, not once for each.
test.describe('Rehearsals', () => {
  test.skip(({ viewport }) => viewport?.width !== 1920, 'covers both sizes in one run');
  test.describe.configure({ mode: 'serial' });

  const phone = { width: 390, height: 844 };
  const word = randomUUID().slice(0, 8);
  const concert = `Concert ${word}`;
  const practice = `Practice ${word}`;
  const [first, second] = [`Ave ${word}`, `Gloria ${word}`];

  test.beforeAll(async () => {
    const pieces = [await addPiece(first), await addPiece(second)] as const;
    await addTrack(pieces[0]);
    await addTrack(pieces[1]);
    await addEvent(concert, [pieces[1], pieces[0]], '2044-09-01T18:00:00Z', '2044-09-01T20:00:00Z');
  });

  test.afterAll(async () => {
    await removeEventsNamed([concert, practice]);
    await removePiecesTitled([first, second]);
  });

  const open = async (page: Page, path: string) => {
    await page.goto(path);
    await page.waitForLoadState('networkidle');
  };

  const startNew = async (page: Page) => {
    await page.getByRole('main').getByRole('button', { name: 'New Event' }).click();
    const dialog = page.getByRole('dialog', { name: 'New Event' });
    await dialog.getByRole('button', { name: /^Rehearsal/ }).click();
    return dialog;
  };

  test('are made weekly, on a phone, with Pieces copied from an Event and notes', async ({
    page,
    context,
  }) => {
    await page.setViewportSize(phone);
    await signInAsSingerWith(context, ['append']);
    await open(page, '/');

    const dialog = await startNew(page);
    await expect(dialog.getByLabel('Name')).toHaveValue('Rehearsal');
    await expect(dialog.getByText('Major Performance')).toHaveCount(0);
    await dialog.getByLabel('Name').fill(practice);
    await dialog.getByLabel('Starts').fill('2044-06-07T19:00');
    await dialog.getByLabel('Ends').fill('2044-06-07T21:00');
    await dialog
      .getByLabel('Notes (optional)', { exact: true })
      .fill('Bring a pencil.\nTea at eight.');
    await dialog.getByLabel('Repeat weekly until').fill('2044-06-21');
    await dialog
      .getByLabel('Copy Pieces from')
      .selectOption({ label: `${concert}, Thu 1 Sept 2044` });
    await dialog.getByLabel(`Note for ${second}`).fill('From memory');
    await dialog.getByRole('button', { name: 'Add Event' }).click();

    const overview = page.getByRole('dialog', { name: practice });
    await expect(overview.getByText('Tue 7 Jun 2044, 19:00–21:00')).toBeVisible();
    await expect(overview.getByTestId('event-notes')).toHaveText('Bring a pencil.\nTea at eight.', {
      useInnerText: true,
    });
    await expect(overview.getByRole('heading', { name: 'Practice list' })).toBeVisible();
    await expect(overview.getByRole('listitem')).toHaveText([
      new RegExp(`1.*${second}.*From memory`),
      new RegExp(`2.*${first}`),
    ]);
  });

  test('are refused together, naming the day one clashes', async ({ page, context }) => {
    await signInAsSingerWith(context, ['append']);
    await open(page, '/');

    const dialog = await startNew(page);
    await dialog.getByLabel('Name').fill(practice);
    await dialog.getByLabel('Starts').fill('2044-05-31T19:00');
    await dialog.getByLabel('Ends').fill('2044-05-31T20:00');
    await dialog.getByLabel('Repeat weekly until').fill('2044-06-14');
    await dialog.getByRole('button', { name: 'Add Event' }).click();

    await expect(dialog.getByRole('alert')).toContainText('Tue 7 Jun 2044');
  });

  test('show only the next one in the sidebar and the Repertoire, and every one in search', async ({
    page,
    context,
  }) => {
    await signInAsSingerWith(context, ['read']);
    await open(page, '/repertoire');

    const navigation = await openNavigation(page);
    await expect(navigation.getByRole('link', { name: practice })).toHaveCount(1);
    await expect(navigation.getByRole('link', { name: concert })).toHaveCount(1);
    const row = page.getByTestId('piece').filter({ hasText: first });
    await expect(row.getByText(practice)).toHaveCount(1);
    await expect(row.getByText(concert)).toHaveCount(1);

    await page.keyboard.press('Control+k');
    const search = page.getByRole('dialog', { name: 'Search' });
    await search.getByRole('combobox').fill(practice);
    await expect(search.getByRole('option')).toHaveText([
      /Tue 7 Jun 2044/,
      /Tue 14 Jun 2044/,
      /Tue 21 Jun 2044/,
    ]);
  });

  test('have a note changed by a Singer with update, and shown while its Piece plays', async ({
    page,
    context,
  }) => {
    await signInAsSingerWith(context, ['update']);
    await open(page, '/');
    await page
      .getByRole('main')
      .getByRole('link', { name: `Open ${practice} overview` })
      .first()
      .click();
    const overview = page.getByRole('dialog', { name: practice });
    await overview.getByRole('button', { name: `Actions for ${practice}` }).click();
    await expect(page.getByRole('menuitem')).toHaveText(['Edit Event…']);
    await page.getByRole('menuitem').click();
    const edit = page.getByRole('dialog', { name: 'Edit Event' });
    await expect(edit.getByLabel('Notes (optional)')).toHaveValue('Bring a pencil.\nTea at eight.');
    await edit.getByLabel('Notes (optional)').fill('No tea this week.');
    await edit.getByRole('button', { name: 'Save Event' }).click();
    await expect(edit).toBeHidden();
    await expect(overview.getByTestId('event-notes')).toHaveText('No tea this week.');

    await overview.getByRole('button', { name: `Actions for ${second}` }).click();
    await page.getByRole('menuitem', { name: 'Edit note…' }).click();
    const dialog = page.getByRole('dialog', { name: `Note for ${second}` });
    await expect(dialog.getByLabel('Note', { exact: true })).toHaveValue('From memory');
    await dialog.getByLabel('Note', { exact: true }).fill('Bars 20–48');
    await dialog.getByRole('button', { name: 'Save note' }).click();
    await expect(dialog).toBeHidden();
    await expect(overview.getByText('Bars 20–48')).toBeVisible();

    await overview.getByRole('link', { name: /^Play/ }).click();
    await expect(page.getByTestId('note')).toHaveText('Bars 20–48');
    await expect(page.getByRole('region', { name: 'Practice list' })).toBeVisible();

    await open(page, '/repertoire');
    await page.getByRole('link', { name: new RegExp(second) }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(second);
    await expect(page.getByText('Bars 20–48')).toHaveCount(0);
  });
});

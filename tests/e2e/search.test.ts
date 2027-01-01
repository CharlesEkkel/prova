import { expect, test, type Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { addPerformance, addPiece, removePerformancesNamed, removePiecesTitled } from './choir';
import {
  chooseVoicePart,
  isDesktopLayout,
  signInAsApprovedSinger,
  signInAsNewSinger,
  signInAsSingerWith,
} from './support';

// A word of this run's own, so that other tests' Pieces and Performances never match.
const word = `zq${randomUUID().slice(0, 8)}`;
const concert = `${word} Concert`;
const anthem = `${word} Anthem`;
const ballad = `${word} Bállad`;
const ids = { concert: '', anthem: '', ballad: '' };

test.beforeAll(async () => {
  ids.anthem = await addPiece(anthem, 'Composer One');
  ids.ballad = await addPiece(ballad, 'Composer Two');
  ids.concert = await addPerformance(concert, [], undefined, undefined, 'Town Hall');
});

test.afterAll(async () => {
  await removePerformancesNamed([concert]);
  await removePiecesTitled([anthem, ballad]);
});

const palette = (page: Page) => page.getByRole('dialog', { name: 'Search' });
const field = (page: Page) =>
  page.getByRole('combobox', { name: 'Search Performances and Pieces' });
const results = (page: Page) => palette(page).getByRole('option');

const openHome = async (page: Page, path = '/') => {
  await page.goto(path);
  await page.waitForLoadState('networkidle');
};

test.describe('global search', () => {
  test('opens from its button and from the keyboard, and closes with Esc', async ({
    page,
    context,
  }) => {
    await signInAsApprovedSinger(context);
    await openHome(page);

    // In the sidebar on desktop, in the header on phones.
    await page.getByRole('button', { name: 'Search', exact: true }).click();
    await expect(field(page)).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(palette(page)).toBeHidden();

    for (const keys of ['Control+k', 'Meta+k']) {
      await page.keyboard.press(keys);
      await expect(field(page)).toBeFocused();
      await page.keyboard.press(keys);
      await expect(palette(page)).toBeHidden();
    }
  });

  test('can be opened from the drawer and closed by touch on a phone', async ({
    page,
    context,
  }) => {
    test.skip(isDesktopLayout(page), 'the drawer is only on phones');
    await signInAsApprovedSinger(context);
    await openHome(page);

    await page.getByRole('button', { name: 'Open menu' }).click();
    const drawer = page.getByRole('dialog', { name: 'Menu' });
    await drawer.getByRole('button', { name: 'Search' }).click();
    await expect(drawer).toBeHidden();
    await expect(field(page)).toBeFocused();

    await page.getByRole('button', { name: 'Close search' }).click();
    await expect(palette(page)).toBeHidden();
  });

  test('filters as you type, Performances before Pieces, and says when nothing matches', async ({
    page,
    context,
  }) => {
    await signInAsApprovedSinger(context);
    await openHome(page);
    await page.keyboard.press('Control+k');

    await field(page).fill(word);
    await expect(results(page)).toHaveText([
      new RegExp(`${concert}\\s*Town Hall`),
      new RegExp(`${anthem}\\s*Composer One`),
      new RegExp(`${ballad}\\s*Composer Two`),
    ]);
    await expect(palette(page).getByRole('group')).toHaveCount(2);

    await field(page).fill(`two ${word} ballad`);
    await expect(results(page)).toHaveText([new RegExp(ballad)]);

    await field(page).fill(`${word} balald`);
    await expect(results(page)).toHaveText([new RegExp(ballad)]);
    await expect(palette(page).getByRole('status')).toHaveText('No exact match. These are close:');

    await field(page).fill(`${word} nowhere`);
    await expect(palette(page).getByText('Nothing matches')).toBeVisible();
    await expect(results(page)).toHaveCount(0);

    // It starts afresh next time.
    await page.keyboard.press('Escape');
    await page.keyboard.press('Control+k');
    await expect(field(page)).toHaveValue('');
  });

  test('opens a Piece with the arrow keys and Enter, and a Performance’s Overview', async ({
    page,
    context,
  }) => {
    await signInAsApprovedSinger(context);
    await openHome(page);

    await page.keyboard.press('Control+k');
    await field(page).fill(word);
    await expect(results(page)).toHaveCount(3);
    await page.keyboard.press('ArrowDown');
    await expect(results(page).nth(1)).toHaveAttribute('aria-selected', 'true');
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(`/repertoire/${ids.anthem}`);
    await expect(palette(page)).toBeHidden();

    // The first result is chosen already, and the Overview opens over the page being looked at.
    await page.keyboard.press('Control+k');
    await field(page).fill(concert);
    await expect(results(page)).toHaveCount(1);
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(`/repertoire/${ids.anthem}?overview=${ids.concert}`);
    await expect(page.getByRole('dialog', { name: concert })).toBeVisible();
    await expect(palette(page)).toBeHidden();

    // It opens over an Overview too; Esc closes only the search, and a tapped Piece replaces both.
    await page.keyboard.press('Control+k');
    await expect(field(page)).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(palette(page)).toBeHidden();
    await expect(page.getByRole('dialog', { name: concert })).toBeVisible();
    await page.keyboard.press('Control+k');
    await field(page).fill(ballad);
    await results(page).click();
    await expect(page).toHaveURL(`/repertoire/${ids.ballad}`);
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });

  test('does not open over a form, whose contents would be lost', async ({ page, context }) => {
    await signInAsSingerWith(context, ['append']);
    await openHome(page);
    await page.getByRole('button', { name: 'New Performance' }).first().click();
    const form = page.getByRole('dialog', { name: 'New Performance' });
    await expect(form).toBeVisible();

    await page.keyboard.press('Control+k');

    await expect(palette(page)).toHaveCount(0);
    await expect(form).toBeVisible();
  });

  test('gives a Singer with no Roles nothing to search', async ({ page, context }) => {
    await signInAsNewSinger(context);
    await chooseVoicePart(page, /Soprano/);
    await expect(page).toHaveURL('/waiting');
    await page.waitForLoadState('networkidle');
    await page.keyboard.press('Control+k');

    await expect(palette(page)).toHaveCount(0);
    expect(await page.content()).not.toContain(word);
  });
});

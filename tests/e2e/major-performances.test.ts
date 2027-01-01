import { expect, test, type Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import {
  addPerformance,
  addPiece,
  owner,
  removePerformancesNamed,
  removePiecesTitled,
  valueOf,
} from './choir';
import { signInAsApprovedSinger, signInAsSingerWith } from './support';

// The banner shows the closest Major Performance of the whole choir, which the tests share, so this
// is the only file that makes any, and it runs once: at both sizes, not once for each.
test.describe('Major Performances', () => {
  test.skip(({ viewport }) => viewport?.width !== 1920, 'covers both sizes in one run');
  test.describe.configure({ mode: 'serial' });

  const phone = { width: 390, height: 844 };
  const desktop = { width: 1920, height: 1080 };
  const word = randomUUID().slice(0, 8);
  const closer = `Closer ${word}`;
  const further = `Further ${word}`;
  const over = `Over ${word}`;
  const title = `Motet ${word}`;
  const ids = { closer: '', piece: '' };

  test.beforeAll(async () => {
    const piece = await addPiece(title);
    ids.piece = piece;
    const year = (when: number) =>
      [`${when.toString()}-06-01T18:00:00Z`, `${when.toString()}-06-01T20:00:00Z`] as const;
    await addPerformance(further, [piece], ...year(2042), '', true);
    await addPerformance(over, [piece], ...year(2001), '', true);
    ids.closer = await addPerformance(closer, [piece], ...year(2041));
  });

  test.afterAll(async () => {
    await valueOf((await owner()).call('setMajorBannerDays', { days: 14 }));
    await removePerformancesNamed([closer, further, over]);
    await removePiecesTitled([title]);
  });

  const banner = (page: Page) => page.getByTestId('major-banner');

  const open = async (page: Page, path: string) => {
    await page.goto(path);
    await page.waitForLoadState('networkidle');
  };

  test('an Admin chooses how long before it the banner starts, or to always show it', async ({
    page,
    context,
  }) => {
    await signInAsSingerWith(context, ['manage-users']);
    await open(page, '/admin/appearance');
    const days = page.getByLabel('Days before a Major Performance to show its banner');
    const always = page.getByRole('checkbox', { name: /Always show it/ });
    await expect(days).toHaveValue('14');
    await expect(banner(page)).toHaveCount(0);

    // The ones here are years away, so only Always shows them.
    await always.click();
    await expect(days).toBeDisabled();
    await page.getByRole('button', { name: 'Save banner' }).click();
    await expect(banner(page)).toContainText(further);

    await open(page, '/admin/appearance');
    await expect(always).toBeChecked();
    await always.click();
    await days.fill('30');
    await page.getByRole('button', { name: 'Save banner' }).click();
    await expect(banner(page)).toHaveCount(0);
    await open(page, '/admin/appearance');
    await expect(days).toHaveValue('30');

    await always.click();
    await page.getByRole('button', { name: 'Save banner' }).click();
    await expect(banner(page)).toContainText(further);
  });

  test('a Singer with update marks and unmarks one, and the banner follows', async ({
    page,
    context,
  }) => {
    await signInAsSingerWith(context, ['update']);
    await open(page, '/');
    await expect(banner(page)).toContainText(further);

    const choose = async (action: string) => {
      await page
        .getByRole('main')
        .getByRole('button', { name: `Actions for ${closer}` })
        .click();
      await page.getByRole('menuitem', { name: action }).click();
    };
    await choose('Mark as major');
    await expect(banner(page)).toContainText(closer);
    const entry = page
      .getByRole('navigation', { name: 'Main' })
      .getByRole('link', { name: closer });
    await expect(entry.getByRole('img', { name: 'Major Performance' })).toBeVisible();

    await choose('Unmark as major');
    await expect(banner(page)).toContainText(further);
    await choose('Mark as major');
    await expect(banner(page)).toContainText(closer);
  });

  test('the banner is on every screen, at both sizes, and opens the Overview there', async ({
    page,
    context,
  }) => {
    await signInAsSingerWith(context, ['manage-users']);
    for (const size of [phone, desktop]) {
      await page.setViewportSize(size);
      for (const path of ['/repertoire', `/repertoire/${ids.piece}`, '/profile', '/admin']) {
        await open(page, path);
        await expect(banner(page)).toContainText(closer);
        const box = await banner(page).boundingBox();
        expect(box?.y).toBe(0);
        expect(box?.height).toBeGreaterThanOrEqual(44);
        expect((box?.x ?? 0) + (box?.width ?? 0)).toBe(size.width);
      }
      await open(page, '/repertoire');
      await banner(page).click();
      await expect(page).toHaveURL(`/repertoire?overview=${ids.closer}`);
      await expect(page.getByRole('dialog', { name: closer })).toBeVisible();
    }
  });

  test('is badged on the Repertoire and offers no marking without update', async ({
    page,
    context,
  }) => {
    await signInAsApprovedSinger(context);
    await open(page, '/repertoire');

    const row = page.getByTestId('piece').filter({ hasText: title });
    await expect(row.getByText('Major', { exact: true })).toHaveCount(2);
    await expect(row).toContainText(closer);
    await expect(row).toContainText(further);
    // Past Performances are left off the row.
    await expect(row).not.toContainText(over);
    await expect(page.getByRole('button', { name: /^Actions for/ })).toHaveCount(0);
  });

  test('there is no banner when none to come is major', async ({ page, context }) => {
    await removePerformancesNamed([closer, further]);
    await signInAsApprovedSinger(context);

    await open(page, '/');

    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(banner(page)).toHaveCount(0);
  });
});

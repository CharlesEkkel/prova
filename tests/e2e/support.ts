// Browser-test support: real people with real sessions, without going through Google.
import type { BrowserContext, Locator, Page } from '@playwright/test';
import type { Permission } from '../../src/lib/core/permissions';
import { sessionCookie } from '../../src/lib/shell/session-cookie';
import { grantRole, signInNewSinger, valueOf, voicePartId, type TestSinger } from './choir';
import { appOrigin } from './origins';

/** Signs a brand-new person in: no Voice Part chosen, no Roles. */
export const signInAsNewSinger = async (context: BrowserContext): Promise<TestSinger> => {
  const singer = await signInNewSinger();
  // The cookie the app itself would have set after Google sent this person back.
  await context.addCookies([{ name: sessionCookie, value: singer.token, url: appOrigin }]);
  return singer;
};

/** Signs in a Singer who has chosen a Voice Part and been approved with `read`. */
export const signInAsApprovedSinger = async (context: BrowserContext): Promise<TestSinger> => {
  const singer = await signInAsNewSinger(context);
  await grantRole(singer, ['read']);
  await valueOf(singer.call('chooseVoicePart', { voicePart: await voicePartId('Alto') }));
  return singer;
};

/** Signs in an approved Singer who also holds the given Permissions. */
export const signInAsSingerWith = async (
  context: BrowserContext,
  extra: readonly Permission[],
): Promise<TestSinger> => {
  const singer = await signInAsApprovedSinger(context);
  await grantRole(singer, extra);
  return singer;
};

/** The desktop layout starts at `lg`, 1024 px. */
export const isDesktopLayout = (page: Page): boolean => (page.viewportSize()?.width ?? 0) >= 1024;

/**
 * The main navigation, opening the drawer first on a phone. On desktop the sidebar is always there.
 */
export const openNavigation = async (page: Page): Promise<Locator> => {
  // A click before the page has hydrated is lost, so let it settle first.
  await page.waitForLoadState('networkidle');
  if (!isDesktopLayout(page)) {
    await page.getByRole('button', { name: 'Open menu' }).click();
  }
  return page.getByRole('navigation', { name: 'Main' });
};

/** Signs out through the user menu, in the sidebar or the drawer. */
export const signOutFromMenu = async (page: Page): Promise<void> => {
  await openNavigation(page);
  await page.getByRole('button', { name: /^User menu for/ }).click();
  await page.getByRole('menuitem', { name: 'Sign out' }).click();
};

/**
 * Picks a Voice Part on the choose-part screen and continues. It waits for the page to hydrate
 * first: before that the radio does nothing, so Continue would submit with no part chosen.
 */
export const chooseVoicePart = async (page: Page, name: RegExp): Promise<void> => {
  await page.goto('/choose-part');
  await page.waitForLoadState('networkidle');
  await page.getByRole('radio', { name }).click();
  await page.getByRole('button', { name: 'Continue' }).click();
};

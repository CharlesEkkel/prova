import { expect, test } from '@playwright/test';
import { destinationCookie } from '../../src/lib/shell/destination-cookie';
import { grantRole, valueOf } from './choir';
import {
  chooseVoicePart,
  signInAsApprovedSinger,
  signInAsNewSinger,
  signOutFromMenu,
} from './support';

const googleScreen = 'https://accounts.google.com/o/oauth2/v2/auth';

test.describe('signed out', () => {
  test('a visitor to any page is sent to sign-in, remembering where they were headed', async ({
    page,
  }) => {
    await page.goto('/piece/3?tab=score');

    await expect(page).toHaveURL('/sign-in?next=%2Fpiece%2F3%3Ftab%3Dscore');
    await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Continue with Google' })).toBeVisible();
  });

  test('Continue with Google goes to Google’s own sign-in screen and remembers the destination', async ({
    page,
    context,
  }) => {
    // Stop at the hand-off: Google itself is never involved in these tests.
    await page.route(`${googleScreen}**`, (route) => route.abort());
    const handOff = page.waitForRequest((request) => request.url().startsWith(googleScreen));

    await page.goto('/sign-in?next=%2Fpiece%2F3');
    await page.getByRole('button', { name: 'Continue with Google' }).click();

    const authorize = new URL((await handOff).url());
    expect(Object.fromEntries(authorize.searchParams)).toMatchObject({
      // Whichever client this computer has in .dev.vars, if any.
      client_id: expect.stringMatching(/./),
      redirect_uri: 'http://localhost:4173/auth/callback',
      response_type: 'code',
      scope: 'openid email profile',
      code_challenge_method: 'S256',
      code_challenge: expect.stringMatching(/^[\w-]{43}$/),
      state: expect.stringMatching(/^[\w-]{43}$/),
      nonce: expect.stringMatching(/^[\w-]{43}$/),
    });
    const cookies = await context.cookies();
    // What the sign-in must be finished with stays out of the page's reach.
    const attempts = await context.cookies('http://localhost:4173/auth/callback');
    expect(attempts.find(({ name }) => name === 'prova-sign-in')).toMatchObject({
      httpOnly: true,
      secure: true,
      sameSite: 'Lax',
    });
    expect(cookies.find(({ name }) => name === 'prova-next')?.value).toBe('/piece/3');
  });

  test('a hostile next address is never remembered as the destination', async ({
    page,
    context,
  }) => {
    await page.route(`${googleScreen}**`, (route) => route.abort());
    const handOff = page.waitForRequest((request) => request.url().startsWith(googleScreen));

    await page.goto('/sign-in?next=https%3A%2F%2Fevil.example%2Fsteal');
    await page.getByRole('button', { name: 'Continue with Google' }).click();
    await handOff;

    const cookies = await context.cookies();
    expect(cookies.find(({ name }) => name === 'prova-next')?.value).toBe('/');
  });

  test('a cancelled Google sign-in says so and offers to try again', async ({ page }) => {
    await page.goto('/auth/callback?error=access_denied');

    await expect(page).toHaveURL('/sign-in?error=cancelled');
    await expect(page.getByRole('alert')).toContainText('Sign-in was cancelled');
    await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
  });

  test('a failed Google sign-in shows a plain message, not the provider error', async ({
    page,
  }) => {
    await page.goto('/auth/callback?error=server_error&error_description=secret+details');

    await expect(page.getByRole('alert')).toContainText('We could not sign you in with Google');
    await expect(page.getByText('secret details')).toHaveCount(0);
  });

  test('a cancelled sign-in still remembers where they were headed', async ({ page, context }) => {
    await context.addCookies([
      { name: destinationCookie, value: '/piece/3', url: 'http://localhost:4173' },
    ]);

    await page.goto('/auth/callback?error=access_denied');

    await expect(page).toHaveURL('/sign-in?error=cancelled&next=%2Fpiece%2F3');
    await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
  });

  test('a callback with no code does not sign anyone in', async ({ page }) => {
    await page.goto('/auth/callback');

    await expect(page).toHaveURL('/sign-in?error=failed');
  });

  test('the sign-in screen uses the Display Mode saved on this device', async ({ page }) => {
    await page.goto('/sign-in');
    await page.evaluate(() => {
      localStorage.setItem('prova-display-mode', 'dark');
    });
    await page.reload();

    await expect(page.locator('html')).toHaveClass(/dark/);
  });
});

test.describe('a new Singer', () => {
  test('chooses their Voice Part before anything else, then lands where they were headed', async ({
    page,
    context,
  }) => {
    const singer = await signInAsNewSinger(context);
    await grantRole(singer, ['read']);

    await page.goto('/anywhere');
    await expect(page).toHaveURL('/choose-part?next=%2Fanywhere');
    await expect(page.getByRole('heading', { name: 'Which part do you sing?' })).toBeVisible();
    // Another test may have added a part of its own meanwhile.
    for (const name of [/Soprano/, /Alto/, /Tenor/, /Bass/]) {
      await expect(page.getByRole('radio', { name })).toBeVisible();
    }

    await page.getByRole('button', { name: 'Continue' }).click();
    await expect(page.getByRole('alert')).toContainText('Choose your Voice Part');

    await page.getByRole('radio', { name: /Tenor/ }).click();
    await page.getByRole('button', { name: 'Continue' }).click();
    await expect(page).toHaveURL('/anywhere');

    const me = await valueOf(singer.call('whoAmI'));
    expect(me?.voicePart).toMatchObject({ name: 'Tenor', shortLabel: 'T' });
  });

  test('cannot skip the choice by opening another page', async ({ page, context }) => {
    await signInAsNewSinger(context);

    await page.goto('/waiting');

    await expect(page).toHaveURL('/choose-part');
  });
});

test.describe('a Pending Singer', () => {
  test('sees only the waiting screen, with their name, email and part', async ({
    page,
    context,
  }) => {
    const singer = await signInAsNewSinger(context);
    await chooseVoicePart(page, /Bass/);

    await expect(page).toHaveURL('/waiting');
    await expect(page.getByRole('heading', { name: 'Waiting for approval' })).toBeVisible();
    await expect(page.getByText('contact an Admin')).toBeVisible();
    await expect(page.getByText('Test Singer')).toBeVisible();
    await expect(page.getByText(singer.email)).toBeVisible();
    await expect(page.getByText('Bass', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Check again' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible();
    await expect(page.getByRole('navigation')).toHaveCount(0);

    await page.goto('/');
    await expect(page).toHaveURL('/waiting');
  });

  test('is taken into the app by Check again once an Admin has approved them', async ({
    page,
    context,
  }) => {
    const singer = await signInAsNewSinger(context);
    await chooseVoicePart(page, /Alto/);
    await expect(page).toHaveURL('/waiting');

    await page.getByRole('button', { name: 'Check again' }).click();
    // Let that check finish, so the approval below is only seen by the next one.
    await expect(page.getByRole('button', { name: 'Check again' })).toBeEnabled();
    await expect(page).toHaveURL('/waiting');

    await grantRole(singer, ['read']);
    await page.getByRole('button', { name: 'Check again' }).click();

    await expect(page).toHaveURL('/');
    await expect(page.getByRole('heading', { name: /^Hi / })).toBeVisible();
  });

  test('re-checks by itself when the Singer comes back to the tab', async ({ page, context }) => {
    const singer = await signInAsNewSinger(context);
    await chooseVoicePart(page, /Alto/);
    await expect(page).toHaveURL('/waiting');
    await expect(page.getByRole('button', { name: 'Check again' })).toBeEnabled();

    await grantRole(singer, ['read']);
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));

    await expect(page).toHaveURL('/');
  });

  test('re-checks by itself when the Singer comes back to the window', async ({
    page,
    context,
  }) => {
    const singer = await signInAsNewSinger(context);
    await chooseVoicePart(page, /Alto/);
    await expect(page).toHaveURL('/waiting');
    await expect(page.getByRole('button', { name: 'Check again' })).toBeEnabled();

    await grantRole(singer, ['read']);
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));

    await expect(page).toHaveURL('/');
  });

  test('can sign out from the waiting screen, and is then signed out', async ({
    page,
    context,
  }) => {
    await signInAsNewSinger(context);
    await chooseVoicePart(page, /Soprano/);

    await page.getByRole('button', { name: 'Sign out' }).click();
    await expect(page).toHaveURL('/sign-in');

    await page.goto('/');
    await expect(page).toHaveURL('/sign-in');
  });

  test('keeps the Display Mode and other cookies when signing out', async ({ page, context }) => {
    await signInAsNewSinger(context);
    // Stands in for the Colour Theme cookie that #31 adds.
    await context.addCookies([
      { name: 'prova-colour-theme', value: 'forest', url: 'http://localhost:4173' },
    ]);
    await page.goto('/choose-part');
    // Interacting before the page has hydrated loses the click.
    await page.waitForLoadState('networkidle');
    await page.evaluate(() => {
      localStorage.setItem('prova-display-mode', 'dark');
    });
    await page.getByRole('radio', { name: /Soprano/ }).click();
    await page.getByRole('button', { name: 'Continue' }).click();

    await page.getByRole('button', { name: 'Sign out' }).click();
    await expect(page).toHaveURL('/sign-in');

    await expect(page.locator('html')).toHaveClass(/dark/);
    const cookies = await context.cookies();
    expect(cookies.find(({ name }) => name === 'prova-colour-theme')?.value).toBe('forest');
  });
});

test.describe('an approved Singer', () => {
  test('can sign out from the app, which ends the session itself and not only the cookie', async ({
    page,
    context,
  }) => {
    const singer = await signInAsApprovedSinger(context);
    await page.goto('/');

    await signOutFromMenu(page);
    await expect(page).toHaveURL('/sign-in');
    expect(await valueOf(singer.call('whoAmI'))).toBeNull();

    await page.goto('/');
    await expect(page).toHaveURL('/sign-in');
  });

  test('has their session cookie renewed by a visit, out of reach of scripts and other sites', async ({
    page,
    context,
  }) => {
    await signInAsApprovedSinger(context);
    await page.goto('/');

    const session = (await context.cookies()).find(({ name }) => name === 'prova-session');
    expect(session).toMatchObject({ httpOnly: true, secure: true, sameSite: 'Lax', path: '/' });
    const days = ((session?.expires ?? 0) * 1000 - Date.now()) / (24 * 60 * 60 * 1000);
    expect(days).toBeGreaterThan(29.9);
    expect(days).toBeLessThanOrEqual(30);
  });
});

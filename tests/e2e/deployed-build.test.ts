import { expect, test } from '@playwright/test';

// What only a build can show: the rest of the tests run against the same one.
test('the build has no way in but Google', async ({ context }) => {
  const response = await context.request.get('/dev/sign-in?email=owner@example.test');

  expect(new URL(response.url()).pathname).toBe('/sign-in');
  const names = (await context.cookies()).map(({ name }) => name);
  expect(names).not.toContain('prova-session');
});

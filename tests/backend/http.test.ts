import { expect, it } from 'vitest';
import { detailsHeader } from '../../src/backend/http';

it('carries the session token in a header Cloudflare’s logs hide', () => {
  // They hide a value whose header's name contains one of these.
  expect(detailsHeader).toMatch(/auth|jwt|key|secret|token/);
});

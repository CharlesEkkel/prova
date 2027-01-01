import { describe, expect, it } from 'vitest';
import { deploySettingsFrom, withoutSecrets } from './settings';

const complete = {
  CLOUDFLARE_ACCOUNT_ID: 'account',
  CLOUDFLARE_API_TOKEN: 'token',
  APP_DOMAIN: 'prova.example.org',
  OWNER_EMAILS: 'one@example.test, two@example.test',
  GOOGLE_CLIENT_ID: 'id',
  GOOGLE_CLIENT_SECRET: 'secret',
};
const problemsOf = (env: Record<string, string | undefined>) => {
  const settings = deploySettingsFrom(env);
  return 'problems' in settings ? settings.problems : [];
};

describe('deploySettingsFrom', () => {
  it('gives each Worker its own secrets', () => {
    expect(deploySettingsFrom(complete)).toEqual({
      domain: 'prova.example.org',
      backendSecrets: { OWNER_EMAILS: complete.OWNER_EMAILS },
      appSecrets: { GOOGLE_CLIENT_ID: 'id', GOOGLE_CLIENT_SECRET: 'secret' },
    });
  });

  it.each(Object.keys(complete))('refuses to deploy without %s', (name) => {
    expect(problemsOf({ ...complete, [name]: undefined })).toEqual([`${name} is not set.`]);
    // GitHub gives a secret that does not exist as an empty text.
    expect(problemsOf({ ...complete, [name]: ' ' })).toEqual([`${name} is not set.`]);
  });

  it('refuses owners with no address among them, and a domain that is a whole URL', () => {
    expect(problemsOf({ ...complete, OWNER_EMAILS: 'nobody, ,' })).toHaveLength(1);
    expect(problemsOf({ ...complete, APP_DOMAIN: 'https://prova.example.org/' })).toHaveLength(1);
  });
});

describe('withoutSecrets', () => {
  it('keeps the rest', () => {
    expect(Object.keys(withoutSecrets(complete))).toEqual([
      'CLOUDFLARE_ACCOUNT_ID',
      'CLOUDFLARE_API_TOKEN',
      'APP_DOMAIN',
    ]);
  });
});

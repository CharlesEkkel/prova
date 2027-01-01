// What a deployment must be told, checked before anything is uploaded.

export type DeploySettings = {
  /** The address the app is served at, such as `prova.example.org`. */
  readonly domain: string;
  /** What each Worker keeps secret. */
  readonly backendSecrets: Readonly<Record<'OWNER_EMAILS', string>>;
  readonly appSecrets: Readonly<Record<'GOOGLE_CLIENT_ID' | 'GOOGLE_CLIENT_SECRET', string>>;
};

type Environment = Readonly<Record<string, string | undefined>>;

const domainPattern = /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/;

/** The settings in `env`, or what is wrong with them. Values are never repeated: most are secret. */
export const deploySettingsFrom = (
  env: Environment,
): DeploySettings | { readonly problems: readonly string[] } => {
  const given = (name: string): string => env[name]?.trim() ?? '';
  const needed = [
    'CLOUDFLARE_ACCOUNT_ID',
    'CLOUDFLARE_API_TOKEN',
    'APP_DOMAIN',
    'OWNER_EMAILS',
    'GOOGLE_CLIENT_ID',
    'GOOGLE_CLIENT_SECRET',
  ];
  const domain = given('APP_DOMAIN');
  const owners = given('OWNER_EMAILS');
  const problems = [
    ...needed.filter((name) => given(name) === '').map((name) => `${name} is not set.`),
    ...(domain === '' || domainPattern.test(domain)
      ? []
      : ['APP_DOMAIN must be only the host name, such as prova.example.org.']),
    // With no Owner nobody could approve anyone, or make another.
    ...(owners === '' || owners.split(/[\s,]+/).some((owner) => /^[^@]+@[^@]+$/.test(owner))
      ? []
      : ['OWNER_EMAILS has no email address in it.']),
  ];
  if (problems.length > 0) return { problems };
  return {
    domain,
    backendSecrets: { OWNER_EMAILS: owners },
    appSecrets: {
      GOOGLE_CLIENT_ID: given('GOOGLE_CLIENT_ID'),
      GOOGLE_CLIENT_SECRET: given('GOOGLE_CLIENT_SECRET'),
    },
  };
};

/** `env` without the app's secrets, for the tools it runs, which are handed them in a file. */
export const withoutSecrets = (env: Environment): Environment =>
  Object.fromEntries(
    Object.entries(env).filter(
      ([name]) => !['OWNER_EMAILS', 'GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET'].includes(name),
    ),
  );

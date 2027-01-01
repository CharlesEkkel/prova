// `pnpm deploy:backend` deploys the backend's Worker. `pnpm deploy:app` builds the app, deploys its
// Worker and waits for it to answer at its domain. CI runs them in that order on `main`, each once it
// has been approved. `pnpm deploy:check` only checks that the two could be uploaded, and needs no
// settings but a build.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as pause } from 'node:timers/promises';
import { deploySettingsFrom, withoutSecrets, type DeploySettings } from './deploy/settings.ts';

const env = {
  ...withoutSecrets(process.env),
  CF_SEND_TELEMETRY: 'false',
  WRANGLER_SEND_METRICS: 'false',
  WRANGLER_HIDE_BANNER: 'true',
};

const run = (command: string, ...args: readonly string[]): void => {
  const { status } = spawnSync('pnpm', ['exec', command, ...args], { env, stdio: 'inherit' });
  if (status !== 0) throw new Error(`${command} ${args[0] ?? ''} failed`);
};

const deployBackend = (...options: readonly string[]): void => {
  run('wrangler', 'deploy', '-c', 'src/backend/hosts/cloudflare/wrangler.jsonc', ...options);
};
const deployApp = (...options: readonly string[]): void => {
  run('cf', 'deploy', '--prebuilt', ...options);
};

/** Waits for the app to answer. A new domain's certificate takes a few minutes. */
const waitForApp = async (domain: string): Promise<void> => {
  const attempts = 40;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    const answered = await fetch(`https://${domain}/sign-in`, {
      signal: AbortSignal.timeout(10_000),
    })
      .then(async (response) => response.ok && (await response.text()).includes('Prova'))
      .catch(() => false);
    if (answered) {
      console.log(`https://${domain} is up.`);
      return;
    }
    await pause(10_000);
  }
  throw new Error(`deployed, but https://${domain}/sign-in does not answer`);
};

/** Runs `use` with a file of secrets that only this user can read, and always deletes it. */
const withSecretsFile = (
  secrets: Readonly<Record<string, string>>,
  use: (path: string) => void,
): void => {
  const folder = mkdtempSync(join(tmpdir(), 'prova-deploy-'));
  try {
    const path = join(folder, 'secrets.json');
    writeFileSync(path, JSON.stringify(secrets), { mode: 0o600 });
    use(path);
  } finally {
    rmSync(folder, { recursive: true });
  }
};

const deploy = async (target: 'backend' | 'app', settings: DeploySettings): Promise<void> => {
  if (target === 'backend') {
    withSecretsFile(settings.backendSecrets, (path) => {
      deployBackend('--secrets-file', path);
    });
    return;
  }
  run('vite', 'build');
  withSecretsFile(settings.appSecrets, (path) => {
    deployApp('--secrets-file', path);
  });
  await waitForApp(settings.domain);
};

const [target] = process.argv.slice(2);
if (target === '--dry-run') {
  deployBackend('--dry-run');
  deployApp('--dry-run');
} else if (target === 'backend' || target === 'app') {
  const settings = deploySettingsFrom(process.env);
  if ('problems' in settings) {
    console.error(['Nothing was deployed:', ...settings.problems].join('\n  '));
    process.exitCode = 1;
  } else {
    await deploy(target, settings);
  }
} else {
  console.error('Say what to deploy: backend, app, or --dry-run to only check.');
  process.exitCode = 1;
}

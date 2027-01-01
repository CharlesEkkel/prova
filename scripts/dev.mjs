// `pnpm dev`: the backend's Worker and the app's dev server together. They find each other through
// a registry folder. Stopping one stops the other. What the choir holds is kept in
// .cloudflare/backend; delete that folder to start again.
import { spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseEnv } from 'node:util';
import { backendPort as port, librarianEmail } from './local-choir.mjs';

// Neither server finds this file by itself: each looks beside a configuration file of its own.
const settings = existsSync('.dev.vars') ? parseEnv(readFileSync('.dev.vars', 'utf8')) : {};
const env = {
  // The app's server takes its secrets from here. What is already set in the shell wins.
  ...settings,
  ...process.env,
  CLOUDFLARE_DEV_REGISTRY_PATH: resolve('.cloudflare/registry'),
  PROVA_DEV_BACKEND: `http://localhost:${port}`,
};

// The librarian is always an Owner here, so `pnpm sample` can add to the choir.
const backendEnv = { ...env, OWNER_EMAILS: `${env.OWNER_EMAILS ?? ''} ${librarianEmail}` };
const backendSettings = ['OWNER_EMAILS', 'UPLOAD_LIMIT_MIB', 'SCORE_UPLOAD_LIMIT_MIB'].flatMap(
  (name) => (backendEnv[name] === undefined ? [] : ['--var', `${name}:${backendEnv[name]}`]),
);

const start = (command, args) =>
  spawn(command, args, { env, stdio: ['ignore', 'inherit', 'inherit'] });

const running = [
  start('wrangler', [
    'dev',
    ...['--config', 'src/backend/hosts/cloudflare/wrangler.jsonc'],
    ...['--persist-to', '.cloudflare/backend'],
    ...backendSettings,
    ...['--port', port],
  ]),
  start('vite', ['dev', ...process.argv.slice(2)]),
];

const stop = () => running.forEach((child) => child.kill());
running.forEach((child) => child.on('exit', stop));
['SIGINT', 'SIGTERM'].forEach((signal) => process.on(signal, stop));

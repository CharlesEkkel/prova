// `pnpm sample`: adds sample Pieces, Practice Tracks, Scores and Performances to the local choir that
// `pnpm dev` is running. It can only reach this computer.
import { runnerImport } from 'vite';
import { backendPort, librarianEmail } from './local-choir.mjs';

const origin = `http://localhost:${backendPort}`;

const isRunning = await fetch(origin).then(
  () => true,
  () => false,
);
if (isRunning) {
  const { module } = await runnerImport('./scripts/sample-choir/fill.ts', { configFile: false });
  await module.fillChoir(origin, librarianEmail).then(
    () => console.log('Done. Reload the app to see it.'),
    (cause) => {
      console.error(cause instanceof Error ? cause.message : cause);
      process.exit(1);
    },
  );
} else {
  console.error('The local choir is not running: start `pnpm dev` in another terminal first.');
  process.exit(1);
}

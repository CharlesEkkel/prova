# Prova

A mobile-first web app where choir singers find and play practice audio for the pieces they are learning. See `CONTEXT.md` for the domain language and `docs/agents/code-style.md` for the code conventions.

## Requirements

- Node 26 or newer (`.nvmrc` pins it), and `pnpm` 11 (`corepack enable` picks the right version from `package.json`)

Nothing else: the database and the files run inside Cloudflare's local runtime, which `pnpm install` brings.

## Shortcuts with `just`

If you have [`just`](https://github.com/casey/just) installed, `just` lists shortcuts for the commands below. The useful ones: `just setup` (once), `just dev` and `just preflight` (everything CI runs, before you push).

## Run it locally

```sh
pnpm install                 # also copies the pdf.js WebAssembly decoders into static/
pnpm dev                     # the app at http://localhost:5173, and its backend beside it
```

Then open <http://localhost:5173/dev/sign-in?email=you@example.test> to sign in as that person without Google (add `&name=…` for a name). A new person chooses a Voice Part and waits for approval, as in the real thing. To get past that, be an Owner:

1. Copy `.dev.vars.example` to `.dev.vars`, which git ignores, and set `OWNER_EMAILS=you@example.test`.
2. Start `pnpm dev` again. Owners hold every Permission, and can approve anyone else from Admin.

`/dev/sign-in` is part of Vite's dev server (`scripts/dev-sign-in.ts`), not of the app, so no build has it.

### Sample music

With `pnpm dev` running, `pnpm sample` adds six public-domain Pieces to the local choir, with Scores, Practice Tracks for each part, four Performances around today's date, and Rehearsals with notes, one of them weekly. They cover the cases worth trying by hand: a Piece with every kind of track, one with no Combined Track, one with a divided part and one with a Score only. It needs `ffmpeg`, which makes the MP3s from the MIDI files beside the PDFs (see `scripts/sample-choir/music`).

It takes about a minute. Running it again adds only what is missing. It signs in as `librarian@example.test`, who is always an Owner of a local choir, so `/dev/sign-in?email=librarian@example.test` is also a quick way in as one.

### Starting again

The local choir is kept in `.cloudflare/backend`. `just db-reset` empties it, and the next `pnpm dev` creates it afresh. Its tables come from `src/backend/migrations`, which run by themselves when the backend starts.

## Sign-in with Google

Google is the only way in. A person who signs in is recorded as a Singer, chooses their default Voice Part, and then waits on a waiting-for-approval screen until an Admin gives them a Role with `read`. They stay signed in for 30 days from their last visit; signing out, or being removed, ends the session at once.

To set it up, in the [Google Cloud console](https://console.cloud.google.com/):

1. Create a project, or pick one.
2. Under **Google Auth Platform**, fill in the app's name and a support email, and choose **External** as the audience.
3. While the app is in **Testing**, add everyone who will sign in under **Audience → Test users**. Publish it before the choir uses it. Prova asks only for a person's name, email and picture.
4. Under **Clients**, create a client of type **Web application**, with the redirect URI `http://localhost:5173/auth/callback`, and `https://<your-app>/auth/callback` for the deployment. They must match exactly. Leave the JavaScript origins empty.
5. Copy the client's ID and secret at once, as the secret may not be shown again.

Locally, put them in `.dev.vars` as `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`, and start `pnpm dev` again. Deployed, they are secrets of the app's Worker.

If Google says `redirect_uri_mismatch`, compare the address with step 4; Vite moves to another port when 5173 is taken. If Prova says it could not sign you in, the reason is in the server's log, after "a Google sign-in did not finish".

Without a client everything works but the real Google button. The tests stop at Google's door, so the full round trip is the one thing to check by hand.

**Owners** are the people whose Google-verified email is in `OWNER_EMAILS`, a secret of the backend's Worker. It is the whole list: taking an address off demotes that person to Admin. See `docs/adr/0002-owner-derived-from-config-with-manage-admins.md`.

## Practice Tracks

A Practice Track is an MP3 or M4A file stored in a private bucket that only the backend can open. Uploads are append-only: `append` can add a file, never replace or remove one; `update` renames a label; `delete` removes a track and its file.

- **Upload limit.** 10 MiB by default (shown to Singers as "10 MB"). Set `UPLOAD_LIMIT_MIB` (a whole number of MiB) on the backend's Worker; the screens ask the backend for the same number. Cloudflare itself refuses a request over 100 MB on its free plan. The backend checks the declared type, not the file's contents.
- **Sending.** The browser posts the file to `/repertoire/<piece>/uploads`. The backend checks the Singer's Permission and the file's type and size before it stores any of it, then streams it to the bucket. A refused file is still taken in, and thrown away, so that the reason reaches whoever sent it.
- **Playing.** A track plays from `/repertoire/<piece>/tracks/<track>/audio`, which needs a signed-in Singer with `read`, passes `Range` through so seeking works and sets `Cache-Control: private, max-age=3600`. There are no signed links; see `docs/adr/0003-audio-served-through-an-authenticated-endpoint.md`. Every audio request, `Range` requests included, runs the app's Worker, so check the plan's request allowance if the choir grows.
- **Stray files.** Deleting a track or a Piece removes its row first and its file after, so a failure in between can leave an unreferenced file in the bucket but never a track with no file. There is no cleanup job.
- **Encoding.** About 128 kbps keeps a track small: about 1 MB a minute, out of the 10 GB R2 stores for free.

## Scores

A Score is a PDF of the written music for a Piece, stored in the same private bucket. A Piece can have several, each with a label, and at most one is the **choir score**, which the backend enforces. Uploads are append-only, as for Practice Tracks: `append` adds a Score, never replaces or removes one; `update` renames a label and chooses the choir score; `delete` removes a Score and its file. Marking the choir score at upload needs only `append` while the Piece has none; replacing an existing one needs `update`. Deleting the choir score leaves the Piece without one.

- **Upload limit.** 20 MiB by default (shown as "20 MB"), separate from the audio limit because scanned scores are much larger. Set `SCORE_UPLOAD_LIMIT_MIB` on the backend's Worker.
- **Viewing.** A Score is served from `/repertoire/<piece>/scores/<score>/file` by the same authenticated endpoint as audio, with `Range` passed through, and pdf.js loads that path. It is shown only when a Singer opens it: the panel on the Piece page is collapsed and only lists the Scores, and tapping one opens it in a full-screen viewer that turns pages by tapping the right or left half, swiping, the edge buttons or the arrow and Page Up / Down keys, and remembers each Score's page until the app is closed.
- **Scanned scores.** pdf.js decodes some scanned images (JBIG2, JPEG 2000) with WebAssembly. `pnpm install` copies those decoders to `static/pdfjs/wasm/`, so they are served with the app.

## Colour Theme

The Colour Theme (Forest, Violet, Ocean, Sunset or Graphite) is one site-wide setting: a single row in the `site_settings` table, seeded as Forest. A Singer holding `manage-users` changes it in Admin > Appearance; anyone, signed in or not, can read it.

- **Cookie.** Each visitor's theme comes from a cookie named `prova-colour-theme`, which holds only the theme's name. When it is missing, expired or invalid, the server asks the backend and sets it again for **one hour**; a failed read shows Forest and is remembered for a minute. The first HTML response already carries the theme on `<html data-accent>`, so there is no flash. The cookie is `HttpOnly`, `Secure`, `SameSite=Lax`, path `/`, and is kept when signing out.
- **Delay.** The Admin who saves sees the change at once, because the save sets their own cookie. Everyone else sees it when their cookie expires, **within an hour**.
- **Caching.** HTML is sent with `Cache-Control: private`, so a CDN never serves one visitor's theme to another. Built assets stay cacheable.
- **Palettes.** `src/accents.css` re-points `--color-primary-*` for each theme but Forest, which is the default in `src/app.css`. It is generated: edit the palettes in `scripts/gen-accents.mjs`, run `node scripts/gen-accents.mjs`, and check in the output. A unit test keeps white on `primary-600` at 4.5:1 or better in all five.

## Tests

There are three seams, and none needs Docker or an account.

| Seam                 | Command              | Needs                                                               |
| -------------------- | -------------------- | ------------------------------------------------------------------- |
| Core and sign-in     | `pnpm test:resolver` | nothing (play-through resolver, sign-in gate, Google sign-in, more) |
| Backend              | `pnpm test:backend`  | nothing (SQLite in memory, and Cloudflare's local runtime)          |
| Browser (Playwright) | `pnpm test:e2e`      | `pnpm exec playwright install chromium`, once                       |

The backend's tests (`tests/backend`) give every test a choir of its own in memory. `access.test.ts` there proves each method refuses a caller without its Permission; a method that needs none fails it until it is in that file's allowlist. `tests/workerd` runs the Cloudflare host itself.

Playwright builds the app, serves it with `vite preview` beside a backend that starts empty every run, and runs every test at a phone (390×844) and a desktop (1920×1080) viewport.

## Checks

`pnpm lint`, `pnpm format:check` and `pnpm typecheck` (`svelte-check` and `tsc`). A pre-commit hook runs lint and Prettier on staged files. `pnpm bundle-size` reports the built client bundle size (CI prints it in the job summary).

## Deployment

Prova runs on Cloudflare as two Workers: the app, and the backend (`src/backend`), which the app calls and nothing else can reach. Other hosts can be added later: see `docs/adr/0005-sqlite-backend-on-cloudflare-behind-portable-hosts.md`.

Nothing is deployed without approval. After a push to `main`, once all the checks have passed, the run stops and waits for the approver, who gets a notification from GitHub: open the run and choose **Review deployments**. That deploys the backend. The run then waits again before deploying the app. The app may need what is new in the backend, so approve both, or reject the first.

Only the newest commit on `main` can be deployed: approving an older run fails and says so. To go back to an earlier version, revert on `main`. A run left unapproved for 30 days fails.

The two jobs are in `.github/workflows/ci.yml`, and run `scripts/deploy.ts`. Until the steps below are done they are skipped. Afterwards, a missing setting fails the first before anything is uploaded.

| What                                                                       | Made by                                     |
| -------------------------------------------------------------------------- | ------------------------------------------- |
| The R2 bucket, and GitHub's `production` environment and its two variables | Terraform, in `infra/`, run by hand         |
| Both Workers, the database, and the domain's DNS record and certificate    | The deployment                              |
| The API token, the Google client and the four secrets                      | You. Terraform would keep them in its state |

### Setting it up, once

You need [Terraform](https://developer.hashicorp.com/terraform/install) 1.10 or newer, and `gh` signed in as someone who administers the repository.

1. **Check the location.** The database and files are created in Oceania (`oc`), and **cannot be moved afterwards**. For a choir elsewhere, change `LOCATION_HINT` in `src/backend/hosts/cloudflare/wrangler.jsonc` and set `location` in step 5.
2. **Cloudflare.** Create an account and add the domain to it, so that its DNS is on Cloudflare. The address the app will use must not have a CNAME record already.
3. **R2.** In the dashboard, open R2 and go through its checkout. It asks for a payment card even for the free allowance, and happens only once.
4. **API token.** Under **My Profile → API Tokens**, create one from the **Edit Cloudflare Workers** template, limited to this account and this domain.
5. **Terraform.** Copy `infra/terraform.tfvars.example` to `infra/terraform.tfvars`, fill in the account ID and the address, and then, in bash or zsh:

   ```sh
   read -rs CLOUDFLARE_API_TOKEN && export CLOUDFLARE_API_TOKEN   # paste the token; it is not shown
   terraform -chdir=infra init
   terraform -chdir=infra apply                                   # shows what it will do, and asks
   ```

   In fish, the first line is `read -sx CLOUDFLARE_API_TOKEN`.

6. **Google.** Add `https://<address>/auth/callback` to the client's redirect URIs and publish the Google app (see [Sign-in with Google](#sign-in-with-google)).
7. **Secrets.** Each command asks for its value. They belong to the `production` environment, which only `main` can use:

   ```sh
   gh secret set CLOUDFLARE_API_TOKEN --env production
   gh secret set OWNER_EMAILS --env production
   gh secret set GOOGLE_CLIENT_ID --env production
   gh secret set GOOGLE_CLIENT_SECRET --env production
   ```

8. **Deploy.** `gh workflow run CI --ref main`, then approve the backend and the app in turn as above. The first time, the certificate can take a few minutes.

The database creates its own tables, the default Voice Parts and the Forest theme on the first visit. Sign in as an Owner, and try playing a track, opening a Score, and the restore below.

To change a secret, such as the Owners, set it again and repeat step 8. Terraform keeps what it made in `infra/terraform.tfstate`, which git ignores. It holds no secret. If it is lost, use `terraform import` before applying again. Terraform refuses to delete the bucket, as there is no other copy of the files.

### Settings

`cloudflare.config.ts` configures the app's Worker, and `pnpm build` writes it to `.cloudflare/output`. `src/backend/hosts/cloudflare/wrangler.jsonc` configures the backend's:

| Setting                  | What it does                                                                                                                              |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `OWNER_EMAILS`           | The Owners' Google emails, separated by commas or spaces: the whole list. A secret. Without it the list stays as it was; empty clears it. |
| `LOCATION_HINT`          | Where the database is created, `oc` (Oceania) by default. It counts only the first time, so set it before the first deployment.           |
| `UPLOAD_LIMIT_MIB`       | The largest Practice Track, 10 by default.                                                                                                |
| `SCORE_UPLOAD_LIMIT_MIB` | The largest Score, 20 by default.                                                                                                         |

The app's Worker, in `cloudflare.config.ts`, needs the secrets `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`. `APP_DOMAIN` is the address it is served at, and the only one: neither Worker has a `workers.dev` address.

`pnpm preview` runs the built app in Cloudflare's local runtime, as the Playwright tests do. `pnpm deploy:check`, after a build, checks that both Workers could be uploaded, and needs no account.

### What the free plans allow

As of December 2026 ([Workers](https://developers.cloudflare.com/workers/platform/limits/), [Durable Objects](https://developers.cloudflare.com/durable-objects/platform/pricing/), [R2](https://developers.cloudflare.com/r2/pricing/)). Daily limits reset at midnight UTC.

| Service                        | Free                                                                                                 |
| ------------------------------ | ---------------------------------------------------------------------------------------------------- |
| Workers (both)                 | 100,000 requests a day, 10 ms of CPU time each, 100 MB to a request                                  |
| Durable Objects (the database) | 100,000 requests, 13,000 GB-s, 5 million rows read and 100,000 rows written a day; 5 GB stored       |
| R2 (audio and Scores)          | 10 GB stored, 1 million writes and lists and 10 million reads a month; downloads themselves are free |

Past the daily rows, the database does not start until the limits reset. The 10 ms of CPU is the one to watch, because the app renders pages on the server. Measured on a laptop in January 2027, with 175 Pieces, most pages took 6 to 12 ms once warm and two to three times that when not, and an Owner's Repertoire took about 75 ms. So expect to need the Workers paid plan. The deployment's own figures are in the dashboard, under each Worker's metrics and logs (`cpuTimeMs`).

### Restoring the database

Cloudflare keeps every change to the database for 30 days, so it can be put back to any moment in them. This replaces everything in it, sign-ins included; anything added since is lost. From a computer signed in to the Cloudflare account (`pnpm exec wrangler login`):

```sh
pnpm exec wrangler dev -c src/backend/hosts/cloudflare/restore/wrangler.jsonc   # leave it running
curl -X POST 'http://localhost:8787/?at=2027-01-01T09:30:00Z'                   # in another terminal
```

It answers with a bookmark; posting to `/?bookmark=<it>` instead undoes the restore. Cloudflare does not offer this in local development, so rehearse it on the deployment before it is needed.

Files are not part of it. A Practice Track or Score deleted since comes back in the lists without its file, so delete it and upload it again. The bucket has no backup: whoever uploaded a file keeps the original.

SvelteKit 3 configures the adapter in the `sveltekit()` Vite plugin (there is no `svelte.config.js`) and has no `$lib` alias, so import shared code with relative paths.

## Branch protection (repository setting)

CI cannot enable this itself. In GitHub, under Settings → Branches, protect `main` and require these status checks to pass before merging:

- `Lint, format and types`
- `Play-through resolver tests`
- `Backend contract tests`
- `Playwright (phone and desktop)`

The deployments wait for the same four on `main`, and then for approval.

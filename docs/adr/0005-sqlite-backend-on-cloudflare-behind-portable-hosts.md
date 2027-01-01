# The backend is our own, on SQLite in a Durable Object, and portable to other hosts

Prova leaves Supabase. Its rules, permission checks and data access become a backend of our own over SQLite. On Cloudflare it runs in one SQLite-backed Durable Object for the whole choir, files go to a private R2 bucket, and the app runs on Workers, because `adapter-cloudflare` 9 dropped Pages. This replaces ADR 0001, which ruled bindings out.

One provider then covers hosting, data and files, a project never pauses for inactivity, and the rules are TypeScript shared with the core rather than a second copy in SQL. A Durable Object runs one thing at a time with real transactions, which suits rules that check and then write.

## Shape

- **The backend knows no host.** Its rules and SQL use Effect's `SqlClient` and a files service. Only host modules may import anything from Cloudflare, and lint enforces that.
- **The hosts are thin.** On Cloudflare: a Durable Object and R2. For local development and tests: Node's built-in SQLite and a folder. Node is not yet a supported way to deploy, but keeping it working keeps the boundary honest.
- **The Durable Object has its own Worker** in this repo, which the app calls through a binding. The app reaches neither the Durable Object nor the bucket, only that Worker, and talks to it with `fetch` rather than Cloudflare's calls between Workers: those do not work from `vite dev`, and `fetch` suits any host. SvelteKit's adapter does not support exporting Durable Object classes from the app's Worker in local development.
- **Permissions are enforced in the backend.** Every method takes the session, works out the Singer itself and checks the Permission before doing anything. SQLite has no row-level security, so nothing else may open the database.
- **Sign-in is Google only,** through a small OAuth library, with sessions in our own table: 30 days, renewed with use, revocable at once.

## Considered Options

- **Stay on Supabase:** least work, but it means a second provider, a free plan that pauses idle projects, and a move to new API keys anyway.
- **D1:** simpler to run, and Cloudflare leans towards it for ordinary web apps, but it has no interactive transactions, and the rules check before they write.
- **Files in SQLite:** a row holds at most 8 MB, below the upload limits.
- **A full auth library:** more than one sign-in provider needs.

## Consequences

- Effect's SQL packages and their migrator are marked unstable, so an upgrade may need code changes. Accepted.
- Two Workers are deployed, the backend first.
- The database can be restored to any point in the last 30 days. Files in R2 have no backup; the uploader's original is the fallback.
- Where the Durable Object lives is a hint that counts only when it is first created. It is a deployment setting, Oceania by default.
- The free plan allows 10 ms of CPU per request. If server rendering goes over that, the deployment needs the paid plan.

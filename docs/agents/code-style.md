# Code style

Prova is written in a functional style, in strict TypeScript. The lint config enforces these rules; this document explains the reasons. When a rule and a reason conflict, ask before disabling the rule.

## Principles

- **Small, single-purpose functions.** One function does one thing and can be reused elsewhere. Prefer composing small functions over adding branches to a large one.
- **Immutability.** Never modify an argument, array or object in place. Return a new value (spread, `toSorted`, `toSpliced`, `with`, and similar). Types are `readonly` by default.
- **Strong types, validated once.** Untrusted data (form input, uploads, API and database responses) is parsed into a refined or branded type at the edge. Code past that point trusts the type and does not re-validate. Make illegal states unrepresentable with unions and brand types.
- **Few side effects.** Keep side effects at the edges of the program. Pure logic is the default.
- **Use glossary words.** Names follow `CONTEXT.md` (Piece, Voice Part, Practice Track, Event, and so on).

## TypeScript

- `strict`, `noUncheckedIndexedAccess` and `exactOptionalPropertyTypes` are on.
- `any` and non-null assertions (`!`) are lint errors.
- `as` is allowed only at the validation boundary, and each use needs a comment saying why it is safe.
- What the backend answers is typed from its methods (`MethodOutput<'singers'>`) and never written out again in the app. In the backend, rows are decoded with a Schema as they leave SQL.

## Functional core, imperative shell

- **Core:** pure functions over plain readonly data. Examples are the play-through resolver, permission checks and file validation. Core modules never import shell modules; a lint rule enforces this. Core tests need no mocks.
- **Shell:** the only code that touches the outside world, such as calls to the backend, uploads and audio playback. Server-side shell code is written with Effect, as below.
- **Backend:** `src/backend`, on SQLite and written with Effect (ADR 0005). It uses the core for its rules and knows nothing of the app or of its host: only `src/backend/hosts` may import from Cloudflare or Node, and lint enforces it. Every method is declared with `method`, which makes it state who may call it. Its errors are `Schema.TaggedError` classes, which are `Data.TaggedError`s that can also be sent to another Worker and read back.
- **Core logic stays plain.** Do not wrap pure functions in Effect.

## Services, layers and errors

- **Two services.** `Backend` (the choir's rules and data) and `StoredFiles` (its audio and PDFs), in `src/lib/shell/backend.ts`. An Effect asks for them by using them, usually through `ask('repertoire')`; nothing takes a client as a parameter. Anything else, such as the clock, is called directly: a service is for what has a second implementation.
- **One layer per request.** `hooks.server.ts` builds it from the session cookie and puts it in `locals.services`. Only the outermost adapter provides it: `valueOrNull` (`run.ts`) for loaders, `action` (`form.ts`) for form actions, and the few `+server.ts` endpoints.
- **Errors are tagged classes, never strings.** What the backend refuses arrives as a `Refusal` (`src/backend/refusals.ts`) and stays one. A command that cannot read its form fails with `Invalid` too. Errors of the shell's own extend `Data.TaggedError`.
- **Messages are made last.** `messages.ts` turns a refusal into the words for its screen, and only the adapters call it. The words themselves are in the core.
- **A form action is a command and a message function.** `command(schema, run)` decodes the form once and does one thing; `action(command, messageFor)` makes it a form action.
- **The app names its host once.** `src/lib/shell/host.ts` picks a module from `hosts/`, the only place in the app that may import from Cloudflare.

## Paths and links

- **A page address is written once, in `src/lib/core/paths.ts`.** Routes, components, the gate and the sign-in shell take paths from there and never write one out. Renaming or moving a page is then one edit, and nothing is left pointing at the old address.
- **`paths.ts` also builds links.** It holds the public prefixes, the query parameters (`next`, `error`, `overview`), the form action names and the builders on top of them (`pathWithNext`, `signInErrorPath`, `overviewLink`, `actionPath`). A form's `action=` and the key it is registered under in `+page.server.ts` come from the same constant. Add a page, a parameter or a builder there before using it.
- **`src/lib/core/navigation.ts` holds the navigation.** The sidebar's links and the admin tabs, with their labels, paths and the rule for when each is the current one, live there as data. Components loop over it and add only the icon.
- **Match the current page with `isCurrentPage` and `isInSection`**, not by comparing or prefixing strings in a component. `isInSection` does not treat `/administrator` as inside `/admin`.
- **A test enforces it.** `paths.test.ts` fails if any other source file writes one of those paths. Browser tests are the exception: they keep literal URLs on purpose, so they check the real addresses instead of reusing the constants.
- **Cookie paths are not page paths.** `path: '/'` on a cookie says where the cookie applies and stays where it is set.

## Validation

- Use Effect Schema at every boundary, with branded and refined types (for example `PieceId` or a size-limited upload). Do not add a second validation library.
- Decode once, then pass the decoded type onward.

## Svelte

- Components stay thin. They call a small adapter layer that runs Effects and returns plain results; components do not handle Effect types directly.
- `$state` is the one deliberate exception to immutability, and it is confined to components and thin view-model modules. Update state by assigning a new value (`items = [...items, item]`), never by mutating in place.
- Domain logic lives in plain modules, not in components.

## Lint and formatting

- Lint rules are errors, not warnings.
- Immutability rules are relaxed inside the shell and the backend and, more broadly, in test files.
- Every lint-disable comment needs a written reason. CI fails on a bare one.
- Prettier formats everything. CI checks formatting and does not rewrite files.

## Tooling and CI

- Package manager is `pnpm`, with the Node version pinned.
- A pre-commit hook runs lint and format on staged files.
- On every pull request and on every push to `main`, CI runs: lint, Prettier check, type check (`svelte-check` and `tsc`), and every test seam (core, backend, Playwright).
- `main` is protected: those checks must pass before merge. The two deploy jobs run only after they pass again on `main` and a person approves each one, and only once the deployment is set up (see "Deployment" in the README).
- Dependabot keeps dependencies up to date. Minor and patch updates are grouped and merge themselves once the checks pass; majors wait for review. There is no coverage threshold.

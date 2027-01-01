// The choir's whole database, with what it starts out holding. Moments are milliseconds since 1970
// and booleans 0 or 1. The `*_key` columns hold text as `foldText` compares it: SQLite's own
// `lower()` only knows A to Z, so "Fauré" and "FAURÉ" would be two composers.
//
// A migration that has run anywhere is never edited: the next change is a new file.
import { Effect } from 'effect';
import { SqlClient } from 'effect/sql';
import { foldText } from '../text';
import { permissions, type Permission } from '../../lib/core/permissions';

const tables: readonly string[] = [
  `create table voice_parts (
    id text primary key not null,
    name text not null check (length(name) between 1 and 40),
    name_key text not null unique check (name_key <> 'all'),
    short_label text not null check (length(short_label) between 1 and 3),
    short_label_key text not null unique check (short_label_key <> 'all'),
    position integer not null
  ) strict`,

  // Everyone who has signed in with Google. `google_id` is Google's own id for them, which stays the
  // same when their email changes.
  `create table singers (
    id text primary key not null,
    google_id text not null unique,
    display_name text not null check (display_name <> ''),
    email text not null check (email <> ''),
    email_key text not null,
    email_verified integer not null check (email_verified in (0, 1)),
    avatar_url text,
    default_voice_part_id text references voice_parts (id) on delete set null,
    created_at integer not null
  ) strict`,
  `create index singers_email on singers (email_key)`,
  `create index singers_voice_part on singers (default_voice_part_id)`,

  // Only a hash of each session's token is kept, so reading this table signs nobody in.
  `create table sessions (
    token_hash text primary key not null,
    singer_id text not null references singers (id) on delete cascade,
    expires_at integer not null
  ) strict`,
  `create index sessions_singer on sessions (singer_id)`,
  `create index sessions_expiry on sessions (expires_at)`,

  `create table owner_emails (
    email text primary key not null check (email <> '')
  ) strict`,

  `create table roles (
    id text primary key not null,
    name text not null check (name <> ''),
    name_key text not null unique,
    builtin text unique check (builtin in ('admin', 'owner'))
  ) strict`,
  `create table role_permissions (
    role_id text not null references roles (id) on delete cascade,
    permission text not null
      check (permission in ('read', 'append', 'update', 'delete', 'manage-users', 'manage-admins')),
    primary key (role_id, permission)
  ) strict, without rowid`,
  `create table singer_roles (
    singer_id text not null references singers (id) on delete cascade,
    role_id text not null references roles (id) on delete cascade,
    primary key (singer_id, role_id)
  ) strict, without rowid`,
  `create index singer_roles_role on singer_roles (role_id)`,

  // The rules already refuse these two; the database refuses them as well, because either would
  // make an Owner of someone who is not one. See ADR 0002.
  `create trigger only_owner_holds_manage_admins before insert on role_permissions
    when new.permission = 'manage-admins'
      and not exists (select 1 from roles where id = new.role_id and builtin = 'owner')
    begin select raise(abort, 'only the Owner Role can hold manage-admins'); end`,
  `create trigger owner_is_never_granted before insert on singer_roles
    when exists (select 1 from roles where id = new.role_id and builtin = 'owner')
    begin select raise(abort, 'Owner is derived from the owner emails and cannot be granted'); end`,

  `create table pieces (
    id text primary key not null,
    title text not null check (length(title) between 1 and 120),
    title_key text not null,
    composer text not null check (length(composer) between 1 and 120),
    composer_key text not null,
    notes text not null check (length(notes) <= 2000),
    created_at integer not null,
    unique (title_key, composer_key)
  ) strict`,

  // No Voice Part and no kind is the Combined Track.
  `create table practice_tracks (
    id text primary key not null,
    piece_id text not null references pieces (id) on delete cascade,
    voice_part_id text references voice_parts (id) on delete restrict,
    kind text check (kind in ('part-only', 'part-predominant')),
    label text not null check (length(label) <= 60),
    duration_seconds integer check (duration_seconds between 1 and 86400),
    file_path text not null unique,
    file_size integer not null check (file_size > 0),
    created_at integer not null,
    check ((voice_part_id is null) = (kind is null))
  ) strict`,
  `create index practice_tracks_piece on practice_tracks (piece_id)`,
  `create index practice_tracks_voice_part on practice_tracks (voice_part_id)`,

  `create table scores (
    id text primary key not null,
    piece_id text not null references pieces (id) on delete cascade,
    label text not null check (length(label) between 1 and 60),
    is_choir_score integer not null check (is_choir_score in (0, 1)),
    file_path text not null unique,
    file_size integer not null check (file_size > 0),
    created_at integer not null
  ) strict`,
  `create index scores_piece on scores (piece_id)`,
  `create unique index scores_one_choir_score on scores (piece_id) where is_choir_score = 1`,

  `create table performances (
    id text primary key not null,
    name text not null check (length(name) between 1 and 120),
    name_key text not null,
    starts_at integer not null,
    ends_at integer not null,
    venue text not null check (length(venue) <= 120),
    is_major integer not null check (is_major in (0, 1)),
    created_at integer not null,
    unique (name_key, starts_at),
    check (ends_at > starts_at)
  ) strict`,
  `create table performance_pieces (
    performance_id text not null references performances (id) on delete cascade,
    piece_id text not null references pieces (id) on delete cascade,
    position integer not null,
    primary key (performance_id, piece_id),
    unique (performance_id, position)
  ) strict, without rowid`,
  `create index performance_pieces_piece on performance_pieces (piece_id)`,

  // One row, which is only ever changed.
  `create table site_settings (
    id integer primary key check (id = 1),
    colour_theme text not null default 'forest'
      check (colour_theme in ('forest', 'violet', 'ocean', 'sunset', 'graphite')),
    choir_time_zone text not null default 'UTC'
  ) strict`,
  `insert into site_settings (id) values (1)`,
];

const voiceParts = [
  ['Soprano', 'S'],
  ['Alto', 'A'],
  ['Tenor', 'T'],
  ['Bass', 'B'],
] as const;

type SeededRole = {
  readonly name: string;
  readonly builtin: 'admin' | 'owner' | null;
  readonly holds: readonly Permission[];
};

/** Admin and Owner are locked; the other three are only a start, free to edit or delete. */
const roles: readonly SeededRole[] = [
  { name: 'Owner', builtin: 'owner', holds: permissions },
  {
    name: 'Admin',
    builtin: 'admin',
    holds: permissions.filter((permission) => permission !== 'manage-admins'),
  },
  { name: 'Editor', builtin: null, holds: ['read', 'append', 'update'] },
  { name: 'Contributor', builtin: null, holds: ['read', 'append'] },
  { name: 'Reader', builtin: null, holds: ['read'] },
];

export const initial = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* Effect.forEach(tables, (statement) => sql.unsafe(statement), { discard: true });

  yield* Effect.forEach(
    voiceParts,
    ([name, label], index) =>
      sql`insert into voice_parts ${sql.insert({
        id: crypto.randomUUID(),
        name,
        name_key: foldText(name),
        short_label: label,
        short_label_key: foldText(label),
        position: index + 1,
      })}`,
    { discard: true },
  );

  yield* Effect.forEach(
    roles,
    ({ name, builtin, holds }) =>
      Effect.gen(function* () {
        const id = crypto.randomUUID();
        yield* sql`insert into roles ${sql.insert({ id, name, name_key: foldText(name), builtin })}`;
        yield* Effect.forEach(
          holds,
          (permission) =>
            sql`insert into role_permissions ${sql.insert({ role_id: id, permission })}`,
          { discard: true },
        );
      }),
    { discard: true },
  );
});

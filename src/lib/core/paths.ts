// Every page address in Prova, and every way of building one. Components, routes and the gate take
// their paths from here and never write one out, so renaming or moving a page is one edit.
import type { EventId } from './events';
import type { PieceId } from './pieces';
import type { PlaythroughOptions } from './playthrough';
import type { TrackId, TrackKind } from './practice-tracks';
import type { ScoreId } from './scores';
import type { SafePath } from './safe-path';

/** The pages, as paths on this site. */
export const paths = {
  home: '/',
  repertoire: '/repertoire',
  signIn: '/sign-in',
  signOut: '/sign-out',
  /** Where Google sends a person back to, with the one-time code that becomes their session. */
  authCallback: '/auth/callback',
  chooseVoicePart: '/choose-part',
  /** Where a Singer changes their own default Voice Part. */
  profile: '/profile',
  waiting: '/waiting',
  admin: '/admin',
  adminRoles: '/admin/roles',
  adminVoiceParts: '/admin/voice-parts',
  adminAppearance: '/admin/appearance',
  /** Holds the Event form actions, which the shell's dialogs post to from any page. Not a page. */
  events: '/events',
} as const;

/** Reachable at every stage of sign-in: the manifest, Invite Links and the built assets. */
export const manifestPath = '/manifest.webmanifest';
export const invitePrefix = '/invite/';
export const appAssetsPrefix = '/_app/';
export const pdfjsPrefix = '/pdfjs/';
export const pdfjsWasmPath = `${pdfjsPrefix}wasm/`;

/** The query parameter that carries where a person was headed through sign-in. */
export const nextParam = 'next';
/** The query parameter that carries why sign-in did not finish. */
export const signInErrorParam = 'error';
/** The query parameter that opens an Event's Overview on whatever page it is added to. */
export const overviewParam = 'overview';

/** The query parameters that carry a Play-through's options: `1` for on, anything else off. */
export const skipEmptyParam = 'skip-empty';
export const preferVoicePartParam = 'prefer-voice-part';

/** Form actions: the names a page's `actions` are registered under and its forms post to. */
export const formActions = {
  signIn: { google: 'google' },
  singers: { setRoles: 'setRoles', remove: 'remove' },
  roles: { create: 'create', update: 'update', delete: 'delete' },
  voiceParts: { add: 'add', update: 'update', reorder: 'reorder', remove: 'remove' },
  pieces: { create: 'create', update: 'update', delete: 'delete' },
  tracks: { rename: 'rename', delete: 'delete' },
  scores: {
    rename: 'scoreRename',
    makeChoir: 'scoreMakeChoir',
    delete: 'scoreDelete',
  },
  appearance: { set: 'set', reset: 'reset', timeZone: 'timeZone', majorBanner: 'majorBanner' },
  events: {
    create: 'create',
    update: 'update',
    mark: 'mark',
    delete: 'delete',
    addPiece: 'addPiece',
    removePiece: 'removePiece',
    note: 'note',
    reorder: 'reorder',
  },
} as const;

/** The address of a named form action on the current page. */
export const actionPath = (name: string): string => `?/${name}`;

/** The address of an Event form action, which works from any page. */
export const eventActionPath = (
  name: (typeof formActions.events)[keyof typeof formActions.events],
): string => `${paths.events}?/${name}`;

/** `path` (which may already have a query), carrying `next` along unless that is just home. */
export const pathWithNext = (path: string, next: SafePath): string => {
  if (next === paths.home) return path;
  const query = new URLSearchParams({ [nextParam]: next }).toString();
  return `${path}${path.includes('?') ? '&' : '?'}${query}`;
};

/** The sign-in screen showing why sign-in did not finish, still carrying where they were headed. */
export const signInErrorPath = (problem: string, headedFor: SafePath): string =>
  pathWithNext(`${paths.signIn}?${signInErrorParam}=${problem}`, headedFor);

/** A link that opens an Event's Overview on the current page. */
export const overviewLink = (id: EventId): string =>
  `?${new URLSearchParams({ [overviewParam]: id }).toString()}`;

/** An Event's Overview opened on Home, for a page with no Overview of its own to return to. */
export const homeOverviewPath = (id: EventId): string => `${paths.home}${overviewLink(id)}`;

/** The current page's address with its Overview closed: the rest of the query and the hash kept. */
export const withoutOverview = (
  url: Readonly<Pick<URL, 'pathname' | 'search' | 'hash'>>,
): string => {
  const query = new URLSearchParams(url.search);
  query.delete(overviewParam);
  const search = query.toString();
  return `${url.pathname}${search === '' ? '' : `?${search}`}${url.hash}`;
};

/** Where the browser loads the ids of an Event's Pieces from, to copy them. */
export const eventPiecesPath = (id: EventId): string => `${paths.events}/${id}/pieces`;

/** The Play-through of an Event, from its first Piece, with these options. */
export const playthroughPath = (
  id: EventId,
  { skipEmpty, preferVoicePart }: PlaythroughOptions,
): string =>
  `${paths.events}/${id}/play?${new URLSearchParams({
    [skipEmptyParam]: skipEmpty ? '1' : '0',
    [preferVoicePartParam]: preferVoicePart ? '1' : '0',
  }).toString()}`;

/** The options a Play-through's address carries; one missing or not `1` is off, as by default. */
export const playthroughOptionsOf = (query: URLSearchParams): PlaythroughOptions => ({
  skipEmpty: query.get(skipEmptyParam) === '1',
  preferVoicePart: query.get(preferVoicePartParam) === '1',
});

/** The page of one Piece. */
export const piecePath = (id: PieceId): string => `${paths.repertoire}/${id}`;

/** Where a new file for a Piece is posted. The address says what it is, because the body is the file. */
const uploadPath = (piece: PieceId, about: Readonly<Record<string, string | null>>): string => {
  const given = Object.entries(about).flatMap(([name, value]) =>
    value === null ? [] : [[name, value]],
  );
  return `${piecePath(piece)}/uploads?${new URLSearchParams(given).toString()}`;
};

/** Where to post a new Practice Track's audio. */
export const trackUploadPath = (
  piece: PieceId,
  {
    voicePartId,
    kind,
    label,
    seconds,
  }: {
    readonly voicePartId: string | null;
    readonly kind: TrackKind | null;
    readonly label: string;
    readonly seconds: number | null;
  },
): string =>
  uploadPath(piece, {
    upload: 'practice-track',
    part: voicePartId,
    kind,
    label,
    seconds: seconds?.toString() ?? null,
  });

/** Where to post a new Score's PDF. */
export const scoreUploadPath = (
  piece: PieceId,
  { label, makeChoirScore }: { readonly label: string; readonly makeChoirScore: boolean },
): string => uploadPath(piece, { upload: 'score', label, choir: makeChoirScore ? 'on' : null });

/** The audio of one Practice Track: a stable address that only a signed-in Singer with `read` can play. */
export const trackAudioPath = (piece: PieceId, track: TrackId): string =>
  `${piecePath(piece)}/tracks/${track}/audio`;

/** The PDF of one Score: a stable address that only a signed-in Singer with `read` can load. */
export const scorePdfPath = (piece: PieceId, score: ScoreId): string =>
  `${piecePath(piece)}/scores/${score}/file`;

/** Whether `pathname` is exactly this page. */
export const isCurrentPage = (pathname: string, path: string): boolean => pathname === path;

/** Whether `pathname` is this page or anything below it. Home holds only itself. */
export const isInSection = (pathname: string, path: string): boolean =>
  path === paths.home ? pathname === path : pathname === path || pathname.startsWith(`${path}/`);

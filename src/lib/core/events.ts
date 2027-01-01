// Events: how one is identified, how they are listed, who may change them and what the screens
// say when a change is refused. See Event and Event Overview in CONTEXT.md.
import type { DialogCopy } from './admin-dialogs';
import {
  choirTimeOf,
  formatterFor,
  instantOfChoirTime,
  localDateTimeOf,
  weeksAfter,
  type ChoirTimeZone,
} from './choir-time';
import type { Permission } from './permissions';
import type { PieceId, PieceSummary } from './pieces';
import {
  defaultPlaythroughOptions,
  resolvePlaythrough,
  type PlaythroughTrack,
  type WhatYouWouldHear,
} from './playthrough';
import type { PartNames } from './practice-tracks';

declare const eventIdBrand: unique symbol;

/** The id of an Event, from `eventIdOf`. */
export type EventId = string & { readonly [eventIdBrand]: true };

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const isEventId = (value: unknown): value is EventId =>
  typeof value === 'string' && uuidPattern.test(value);

/** `raw` as an Event id if it is a UUID, otherwise null. */
export const eventIdOf = (raw: string): EventId | null => (isEventId(raw) ? raw : null);

/** What an Event is: chosen when it is created, and fixed after that. */
export const eventKinds = ['performance', 'rehearsal'] as const;
export type EventKind = (typeof eventKinds)[number];

export const eventKindNames: Readonly<Record<EventKind, string>> = {
  performance: 'Performance',
  rehearsal: 'Rehearsal',
};

/** What an Event's Pieces are called. */
export const pieceListNames: Readonly<Record<EventKind, string>> = {
  performance: 'Running order',
  rehearsal: 'Practice list',
};

/** The longest note a Piece can have on a practice list, in characters. */
export const noteMaxLength = 200;

/** The longest an Event's own notes can be, in characters. */
export const eventNotesMaxLength = 2000;

export type SidebarEvent = {
  readonly id: EventId;
  readonly kind: EventKind;
  readonly name: string;
  readonly startsAt: Date;
  readonly endsAt: Date;
  readonly isMajor: boolean;
  /** Empty when none was given. */
  readonly venue: string;
};

export type SidebarEntry = SidebarEvent & { readonly archived: boolean };

/** An Event is upcoming until it has ended, and past (archived) after that. */
const archivedAt = (event: SidebarEvent, now: Date): boolean => event.endsAt <= now;

const byStart = (a: SidebarEvent, b: SidebarEvent): number =>
  a.startsAt.getTime() - b.startsAt.getTime();

/** Upcoming Events soonest first, and past ones most recent first. */
const upcomingAndPast = <P extends SidebarEvent>(
  events: readonly P[],
  now: Date,
): { readonly upcoming: readonly P[]; readonly past: readonly P[] } => ({
  upcoming: events.filter((event) => !archivedAt(event, now)).toSorted(byStart),
  past: events.filter((event) => archivedAt(event, now)).toSorted((a, b) => byStart(b, a)),
});

/** Every Event: upcoming soonest first, then past most recent first, each marked archived or not. */
export const listedEvents = (
  events: readonly SidebarEvent[],
  now: Date,
): readonly SidebarEntry[] => {
  const { upcoming, past } = upcomingAndPast(events, now);
  return [
    ...upcoming.map((event) => ({ ...event, archived: false })),
    ...past.map((event) => ({ ...event, archived: true })),
  ];
};

/** Every Performance given, but only the first Rehearsal: one a week would crowd out the rest. */
const withOneRehearsal = (events: readonly SidebarEntry[]): readonly SidebarEntry[] => {
  const first = events.find(({ kind }) => kind === 'rehearsal');
  return events.filter((event) => event.kind === 'performance' || event === first);
};

/** What the sidebar lists, from `listedEvents`: upcoming Performances and the next Rehearsal. */
export const sidebarEvents = (events: readonly SidebarEntry[]): readonly SidebarEntry[] =>
  withOneRehearsal(events.filter(({ archived }) => !archived));

/** What search and "Add to an Event…" offer, from `listedEvents`: not the past Rehearsals. */
export const findableEvents = (events: readonly SidebarEntry[]): readonly SidebarEntry[] =>
  events.filter(({ kind, archived }) => kind === 'performance' || !archived);

export type HomeTimeline<P extends SidebarEvent> = {
  /** Ended, most recent first: collapsed above the Today marker. */
  readonly past: readonly P[];
  /** The earliest start among those not yet ended, so one in progress counts; shown largest. */
  readonly next: P | null;
  /** The rest of the upcoming ones, soonest first. */
  readonly later: readonly P[];
};

/** How Home lays Events out around the Today marker. */
export const homeTimeline = <P extends SidebarEvent>(
  events: readonly P[],
  now: Date,
): HomeTimeline<P> => {
  const { upcoming, past } = upcomingAndPast(events, now);
  const [next, ...later] = upcoming;
  return { past, next: next ?? null, later };
};

/** What the Edit Event dialog changes: name, times, venue and notes. */
export type EventDetails = SidebarEvent & {
  /** For the whole Event, which may have line breaks; empty when none were written. */
  readonly notes: string;
};

/** A Piece in an Event's running order, with its tracks: enough to say what the Singer would hear on it. */
export type EventPiece = PieceSummary & {
  readonly tracks: readonly PlaythroughTrack[];
  /** For this Rehearsal alone; empty when there is none, as always in a Performance. */
  readonly note: string;
};

/** An Event with its details and its Pieces, with their tracks, in running order: what Home and the Overview load. */
export type EventWithPieces = EventDetails & {
  readonly pieces: readonly EventPiece[];
};

/** A Piece on a Home tile, saying what the Singer would hear on it. */
export type HomeTilePiece = PieceSummary & { readonly heard: WhatYouWouldHear };

/** An upcoming Event as its Home tile shows it. */
export type HomeTile = EventDetails & {
  /** How soon it starts, such as `In 3 days`. */
  readonly startsIn: string;
  readonly pieces: readonly HomeTilePiece[];
};

/** What a Home tile shows for a Singer singing `voicePartId`, at `now`. */
export const homeTileOf = (
  { pieces, ...event }: EventWithPieces,
  now: Date,
  zone: ChoirTimeZone,
  voicePartId: string,
  nameOf: PartNames,
): HomeTile => ({
  ...event,
  startsIn: startsIn(event.startsAt, event.endsAt, now, zone),
  // Home has no Play-through options, so its tiles say what the defaults would play.
  pieces: resolvePlaythrough(pieces, voicePartId, nameOf, defaultPlaythroughOptions).map(
    ({ piece: { id, title, composer }, heard }) => ({ id, title, composer, heard }),
  ),
});

/** A past Event on Home: a dimmed row, without its Pieces. */
export const pastRowOf = ({
  id,
  kind,
  name,
  startsAt,
  endsAt,
  isMajor,
  venue,
  notes,
}: EventWithPieces): EventDetails => ({
  id,
  kind,
  name,
  startsAt,
  endsAt,
  isMajor,
  venue,
  notes,
});

export type AddToEventChoice = SidebarEntry & { readonly alreadyIn: boolean };

/**
 * The Events "Add to an Event…" offers for a Piece: upcoming first, then past Performances, each
 * marked when the Piece is in it already (shown ticked and disabled).
 */
export const addToEventChoices = (
  events: readonly SidebarEntry[],
  pieceIsIn: readonly EventId[],
): readonly AddToEventChoice[] =>
  findableEvents(events).map((entry) => ({
    ...entry,
    alreadyIn: pieceIsIn.includes(entry.id),
  }));

export type EventTimes = { readonly startsAt: Date; readonly endsAt: Date };

/**
 * The start and end a form gave, entered in the Choir Time Zone, as moments; null when either is not
 * a date and time or the end is not after the start.
 */
export const eventTimesOf = (
  start: string,
  end: string,
  zone: ChoirTimeZone,
): EventTimes | null => {
  const [localStart, localEnd] = [localDateTimeOf(start), localDateTimeOf(end)];
  if (localStart === null || localEnd === null) return null;
  const times = {
    startsAt: instantOfChoirTime(localStart, zone),
    endsAt: instantOfChoirTime(localEnd, zone),
  };
  return times.endsAt > times.startsAt ? times : null;
};

/** The most Rehearsals one "Repeat weekly until" makes, counting the first. */
export const weeklyMaxCount = 52;

/**
 * `first` and the same clock times in the Choir Time Zone every week after it, up to and including
 * the day `until` (such as `2027-06-29`). Null when that is not a day, is before the first, or makes
 * more than `weeklyMaxCount`.
 */
export const weeklyTimes = (
  first: EventTimes,
  until: string,
  zone: ChoirTimeZone,
): readonly EventTimes[] | null => {
  const [start, end] = [choirTimeOf(first.startsAt, zone), choirTimeOf(first.endsAt, zone)];
  if (localDateTimeOf(`${until}T00:00`) === null) return null;
  const starts = Array.from({ length: weeklyMaxCount + 1 }, (_, weeks) => weeksAfter(start, weeks))
    // Dates written this way sort as text.
    .filter((local) => local.slice(0, 'YYYY-MM-DD'.length) <= until);
  if (starts.length === 0 || starts.length > weeklyMaxCount) return null;
  return starts.map((local, weeks) =>
    weeks === 0
      ? first
      : {
          startsAt: instantOfChoirTime(local, zone),
          endsAt: instantOfChoirTime(weeksAfter(end, weeks), zone),
        },
  );
};

const dayFormatter = formatterFor({
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});

/** The day a moment falls on in the Choir Time Zone, such as `Sun 11 Oct 2026`. */
export const dayIn = (moment: Date, zone: ChoirTimeZone): string => {
  const parts = dayFormatter(zone).formatToParts(moment);
  const part = (type: Intl.DateTimeFormatPartTypes): string =>
    parts.find((candidate) => candidate.type === type)?.value ?? '';
  return `${part('weekday')} ${part('day')} ${part('month')} ${part('year')}`;
};

const clockIn = (moment: Date, zone: ChoirTimeZone): string =>
  choirTimeOf(moment, zone).slice('YYYY-MM-DDT'.length);

/** When an Event is, in the Choir Time Zone: the day once if it ends on the day it starts. */
export const eventWhen = (startsAt: Date, endsAt: Date, zone: ChoirTimeZone): string => {
  const [startDay, endDay] = [dayIn(startsAt, zone), dayIn(endsAt, zone)];
  return startDay === endDay
    ? `${startDay}, ${clockIn(startsAt, zone)}–${clockIn(endsAt, zone)}`
    : `${startDay}, ${clockIn(startsAt, zone)} – ${endDay}, ${clockIn(endsAt, zone)}`;
};

/** An Event's heading line: when it is, then its venue if it has one. */
export const eventWhenAndWhere = (
  { startsAt, endsAt, venue }: Readonly<Pick<EventDetails, 'startsAt' | 'endsAt' | 'venue'>>,
  zone: ChoirTimeZone,
): string => [eventWhen(startsAt, endsAt, zone), ...(venue === '' ? [] : [venue])].join(' · ');

/** The calendar date of a moment in the Choir Time Zone, as a day number that can be subtracted. */
const dayNumber = (moment: Date, zone: ChoirTimeZone): number =>
  Date.parse(`${choirTimeOf(moment, zone).slice(0, 'YYYY-MM-DD'.length)}T00:00Z`) / 86_400_000;

/** How many days ahead a moment is, by the calendar in the Choir Time Zone. */
const daysUntil = (moment: Date, now: Date, zone: ChoirTimeZone): number =>
  dayNumber(moment, zone) - dayNumber(now, zone);

/** How soon an Event starts, counting days in the Choir Time Zone: `On now`, `Today`, `In 3 days`. */
export const startsIn = (startsAt: Date, endsAt: Date, now: Date, zone: ChoirTimeZone): string => {
  if (startsAt <= now && now < endsAt) return 'On now';
  const days = daysUntil(startsAt, now, zone);
  if (days === 0) return 'Today';
  return days === 1 ? 'Tomorrow' : `In ${days.toString()} days`;
};

/** What the banner says about a Major Performance. */
export type MajorBanner = {
  readonly id: EventId;
  readonly name: string;
  /** The day it starts, such as `Sun 11 Oct 2026`. */
  readonly day: string;
  readonly startsIn: string;
};

/** The furthest ahead the banner can be set to start, short of always showing. */
export const majorBannerMaxDays = 365;

/**
 * The closest upcoming Major Performance, as every screen's banner shows it, or null with none or
 * when it is more than `daysBefore` days away in the Choir Time Zone. A null `daysBefore` always
 * shows it.
 */
export const majorBannerOf = (
  events: readonly SidebarEvent[],
  now: Date,
  zone: ChoirTimeZone,
  daysBefore: number | null,
): MajorBanner | null => {
  const { next } = homeTimeline(
    events.filter(({ isMajor }) => isMajor),
    now,
  );
  if (next === null) return null;
  const { id, name, startsAt, endsAt } = next;
  if (daysBefore !== null && daysUntil(startsAt, now, zone) > daysBefore) return null;
  return { id, name, day: dayIn(startsAt, zone), startsIn: startsIn(startsAt, endsAt, now, zone) };
};

/** Which Events hold which Pieces: one entry per Piece per Event. */
type EventEntry = { readonly pieceId: PieceId; readonly eventId: EventId };

/**
 * The upcoming Performances a Piece is in and the next Rehearsal it is in, for its row in the
 * Repertoire, in the order given.
 */
export const upcomingWith = (
  piece: PieceId,
  entries: readonly EventEntry[],
  events: readonly SidebarEntry[],
): readonly SidebarEntry[] => {
  const holding = new Set(
    entries.filter(({ pieceId }) => pieceId === piece).map(({ eventId }) => eventId),
  );
  return sidebarEvents(events.filter(({ id }) => holding.has(id)));
};

/**
 * The first Pieces, in the order they were ticked: the running order a new Event starts with.
 * Ticking one already ticked keeps its place; unticking takes it out.
 */
export const toggleTicked = <Id>(ticked: readonly Id[], id: Id, on: boolean): readonly Id[] => {
  if (!on) return ticked.filter((other) => other !== id);
  return ticked.includes(id) ? ticked : [...ticked, id];
};

/** Whether New Event is shown: creating one, with its first Pieces and major mark, needs `append`. */
export const mayCreateEvent = (held: readonly Permission[]): boolean => held.includes('append');

export type EventAction = 'edit' | 'major' | 'delete';

/**
 * The Event actions shown: Edit (name, times, venue, notes) and marking it major or not need
 * `update`, Delete `delete`.
 */
export const eventActionsFor = (held: readonly Permission[]): readonly EventAction[] => [
  ...(held.includes('update') ? (['edit', 'major'] as const) : []),
  ...(held.includes('delete') ? (['delete'] as const) : []),
];

/** The actions of `eventActionsFor` that apply to this kind: a Rehearsal is never major. */
export const actionsOnKind = (
  actions: readonly EventAction[],
  kind: EventKind,
): readonly EventAction[] =>
  kind === 'performance' ? actions : actions.filter((action) => action !== 'major');

/**
 * Whether a Singer may change a running order: "Add to an Event…", "Remove from this
 * Event" and dragging the Pieces into a new order all need `update`.
 */
export const mayChangeRunningOrder = (held: readonly Permission[]): boolean =>
  held.includes('update');

export type PieceRowAction = 'note' | 'remove';

/** The actions on a Piece's row in the Overview, its note and "Remove from this Event": both need `update`. */
export const pieceRowActionsFor = (held: readonly Permission[]): readonly PieceRowAction[] =>
  mayChangeRunningOrder(held) ? ['note', 'remove'] : [];

/** The actions of `pieceRowActionsFor` that apply in this kind: only a Rehearsal has notes. */
export const rowActionsInKind = (
  actions: readonly PieceRowAction[],
  kind: EventKind,
): readonly PieceRowAction[] =>
  kind === 'rehearsal' ? actions : actions.filter((action) => action !== 'note');

/** Why a change to an Event was not made. */
export type EventProblem =
  | 'not-allowed'
  | 'duplicate'
  | 'already-in'
  | 'invalid'
  | 'not-a-performance'
  | 'note'
  | 'repeat'
  | 'list-changed'
  | 'gone'
  | 'failed';

export const eventMessages: Readonly<Record<EventProblem, string>> = {
  'not-allowed': 'You do not have permission to do that.',
  duplicate: 'There is already an Event with that name and start.',
  'already-in': 'That Piece is already in one of those Events.',
  invalid: 'An Event needs a name, and its end must come after its start.',
  'not-a-performance': 'Only a Performance can be major.',
  note: `A note is for a Rehearsal’s Piece and has up to ${noteMaxLength.toString()} characters.`,
  repeat: `Repeat until the first day or later, for up to ${weeklyMaxCount.toString()} Rehearsals.`,
  'list-changed': 'Someone else changed this Event. Its Pieces have been refreshed.',
  gone: 'That Event or Piece no longer exists. The page has been refreshed.',
  failed: 'That did not work. Try again in a moment.',
};

/** What is said when one of several weekly Rehearsals clashes, so none was added. */
export const clashMessage = (day: string): string =>
  `None were added: there is already an Event with that name and start on ${day}.`;

export type EventDialogKind = 'new' | 'edit' | 'delete';

/** The wording for a dialog about an Event; delete says its Pieces stay. */
export const eventDialogCopy = (kind: EventDialogKind, name: string): DialogCopy => {
  switch (kind) {
    case 'new':
      return {
        title: 'New Event',
        description: 'Give it a name, a start and an end, and choose its first Pieces if you like.',
        submit: 'Add Event',
      };
    case 'edit':
      return {
        title: 'Edit Event',
        description: 'Change the name, times, venue or notes.',
        submit: 'Save Event',
      };
    case 'delete':
      return {
        title: `Delete ${name}?`,
        description: 'Its Pieces stay in the Repertoire. This cannot be undone.',
        submit: 'Delete Event',
      };
  }
};

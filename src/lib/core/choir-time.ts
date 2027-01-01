// Event times in the Choir Time Zone: stored as moments (UTC), entered and shown as a date and
// time in the one zone the whole choir uses. See Choir Time Zone in CONTEXT.md and ADR 0004.

declare const choirTimeZoneBrand: unique symbol;
declare const localDateTimeBrand: unique symbol;

/** An IANA time zone name the runtime knows, from `choirTimeZoneOf`. */
export type ChoirTimeZone = string & { readonly [choirTimeZoneBrand]: true };

/** A date and time with no zone, as a date-and-time field holds it (`2027-03-01T19:00`). */
export type LocalDateTime = string & { readonly [localDateTimeBrand]: true };

const knowsZone = (name: string): boolean => {
  try {
    new Intl.DateTimeFormat('en-GB', { timeZone: name });
    return name.length > 0;
  } catch {
    return false;
  }
};

const isChoirTimeZone = (name: string): name is ChoirTimeZone => knowsZone(name);

/** `name` as a Choir Time Zone if it is one, otherwise null. */
export const choirTimeZoneOf = (name: string): ChoirTimeZone | null =>
  isChoirTimeZone(name) ? name : null;

const unreachable = (why: string): never => {
  throw new Error(`unreachable: ${why}`);
};

/** The zone the setting starts as, matching the database's default. */
export const defaultChoirTimeZone: ChoirTimeZone =
  choirTimeZoneOf('UTC') ?? unreachable('every runtime knows UTC');

/** Every zone the runtime knows, for the setting's picker, with UTC first. */
export const choirTimeZones = (): readonly string[] => [
  'UTC',
  ...Intl.supportedValuesOf('timeZone').filter((name) => name !== 'UTC'),
];

const localPattern = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;

type Fields = {
  readonly year: number;
  readonly month: number;
  readonly day: number;
  readonly hour: number;
  readonly minute: number;
};

const fieldsOfLocal = (local: string): Fields | null => {
  const match = localPattern.exec(local);
  if (match === null) return null;
  const [year, month, day, hour, minute] = match.slice(1).map(Number);
  if (
    year === undefined ||
    month === undefined ||
    day === undefined ||
    hour === undefined ||
    minute === undefined
  ) {
    return null;
  }
  return { year, month, day, hour, minute };
};

/** The fields as if they were UTC, in milliseconds. */
const asUtc = ({ year, month, day, hour, minute }: Fields): number =>
  Date.UTC(year, month - 1, day, hour, minute);

/** `raw` as a local date and time if it names a real one, otherwise null. */
export const localDateTimeOf = (raw: string): LocalDateTime | null => {
  const fields = fieldsOfLocal(raw);
  if (fields === null || fields.hour > 23 || fields.minute > 59) return null;
  const roundTrip = new Date(asUtc(fields));
  // A day that does not exist (30 February) rolls over into the next month.
  return roundTrip.getUTCMonth() + 1 === fields.month && roundTrip.getUTCDate() === fields.day
    ? // eslint-disable-next-line @typescript-eslint/consistent-type-assertions -- validation boundary: checked above
      (raw as LocalDateTime)
    : null;
};

const pad = (value: number): string => String(value).padStart(2, '0');

/**
 * A formatter for each zone with these options, made once. Making one costs far more than using it,
 * and a page shows dozens of dates.
 */
export const formatterFor = (
  options: Readonly<Intl.DateTimeFormatOptions>,
): ((zone: ChoirTimeZone) => Intl.DateTimeFormat) => {
  const made = new Map<ChoirTimeZone, Intl.DateTimeFormat>();
  return (zone) => {
    const known = made.get(zone);
    if (known !== undefined) return known;
    const formatter = new Intl.DateTimeFormat('en-GB', { ...options, timeZone: zone });
    // eslint-disable-next-line functional/immutable-data -- a cache: callers cannot tell it is there
    made.set(zone, formatter);
    return formatter;
  };
};

const clockFormatter = formatterFor({
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

const partsIn = (moment: Date, zone: ChoirTimeZone): Fields => {
  const parts = clockFormatter(zone).formatToParts(moment);
  const part = (type: Intl.DateTimeFormatPartTypes): number =>
    Number(parts.find((candidate) => candidate.type === type)?.value ?? 0);
  return {
    year: part('year'),
    month: part('month'),
    day: part('day'),
    hour: part('hour'),
    minute: part('minute'),
  };
};

/** How far the zone's clocks are ahead of UTC at this moment, in milliseconds. */
const offsetAt = (moment: number, zone: ChoirTimeZone): number =>
  asUtc(partsIn(new Date(moment), zone)) - Math.floor(moment / 60_000) * 60_000;

/**
 * The moment a date and time in the Choir Time Zone names. A time the clocks skip is moved forward
 * by the hour they skip; a time they pass twice is read as the later one.
 */
export const instantOfChoirTime = (local: LocalDateTime, zone: ChoirTimeZone): Date => {
  const fields = fieldsOfLocal(local);
  if (fields === null) return unreachable('a LocalDateTime always has its fields');
  const wall = asUtc(fields);
  const first = offsetAt(wall, zone);
  const second = offsetAt(wall - first, zone);
  // The offsets disagree only in a gap; the smaller one moves the time past it.
  return new Date(wall - Math.min(first, second));
};

/** The same clock time this many weeks later. */
export const weeksAfter = (local: LocalDateTime, weeks: number): LocalDateTime => {
  const fields = fieldsOfLocal(local);
  if (fields === null) return unreachable('a LocalDateTime always has its fields');
  const later = new Date(asUtc({ ...fields, day: fields.day + weeks * 7 }));
  // eslint-disable-next-line @typescript-eslint/consistent-type-assertions -- an ISO date cut to the minute is well formed
  return later.toISOString().slice(0, 'YYYY-MM-DDTHH:MM'.length) as LocalDateTime;
};

/** A moment as the date and time it is in the Choir Time Zone, as a date-and-time field holds it. */
export const choirTimeOf = (moment: Date, zone: ChoirTimeZone): LocalDateTime => {
  const { year, month, day, hour, minute } = partsIn(moment, zone);
  // eslint-disable-next-line @typescript-eslint/consistent-type-assertions -- built from Intl's own fields, so it is well formed
  return `${String(year)}-${pad(month)}-${pad(day)}T${pad(hour)}:${pad(minute)}` as LocalDateTime;
};

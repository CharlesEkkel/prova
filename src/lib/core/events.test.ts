import { describe, expect, it } from 'vitest';
import { choirTimeZoneOf, type ChoirTimeZone } from './choir-time';
import {
  mayChangeRunningOrder,
  toggleTicked,
  mayCreateEvent,
  eventActionsFor,
  eventDialogCopy,
  eventIdOf,
  eventTimesOf,
  eventWhen,
  addToEventChoices,
  homeTimeline,
  majorBannerOf,
  upcomingWith,
  startsIn,
  pieceRowActionsFor,
  sidebarEvents,
  type EventId,
  type SidebarEvent,
} from './events';
import { defaultChoirTimeZone } from './choir-time';
import { pieceIdOf } from './pieces';

const at = (iso: string) => new Date(iso);
const now = at('2026-10-10T12:00:00Z');

// A valid id for an Event, made from its position in the tests.
const idFor = (name: string): EventId => {
  const hex = Array.from(name, (letter) => letter.charCodeAt(0).toString(16).padStart(2, '0'))
    .join('')
    .padEnd(32, '0')
    .slice(0, 32);
  const id = eventIdOf(
    `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`,
  );
  if (id === null) throw new Error(`no id for ${name}`);
  return id;
};

const event = (name: string, startsAt: string, endsAt: string, isMajor = false): SidebarEvent => ({
  id: idFor(name),
  name,
  startsAt: at(startsAt),
  endsAt: at(endsAt),
  isMajor,
  venue: '',
});

describe('sidebarEvents', () => {
  it('lists upcoming Events first, soonest first, then past ones, most recent first', () => {
    const list = sidebarEvents(
      [
        event('old', '2026-01-01T19:00Z', '2026-01-01T21:00Z'),
        event('later', '2026-12-01T19:00Z', '2026-12-01T21:00Z'),
        event('older', '2025-06-01T19:00Z', '2025-06-01T21:00Z'),
        event('soon', '2026-10-20T19:00Z', '2026-10-20T21:00Z'),
      ],
      now,
    );

    expect(list.map(({ name }) => name)).toEqual(['soon', 'later', 'old', 'older']);
  });

  it('marks only Events that have ended as archived', () => {
    const list = sidebarEvents(
      [
        event('under way', '2026-10-10T11:00Z', '2026-10-10T13:00Z'),
        event('over', '2026-10-10T09:00Z', '2026-10-10T11:59Z'),
      ],
      now,
    );

    expect(list.map(({ name, archived }) => [name, archived])).toEqual([
      ['under way', false],
      ['over', true],
    ]);
  });

  it('carries the Major mark and does not change the list it was given', () => {
    const input = [
      event('b', '2026-11-01T19:00Z', '2026-11-01T21:00Z', true),
      event('a', '2026-10-15T19:00Z', '2026-10-15T21:00Z'),
    ];

    const list = sidebarEvents(input, now);

    expect(list.map(({ name, isMajor }) => [name, isMajor])).toEqual([
      ['a', false],
      ['b', true],
    ]);
    expect(input.map(({ name }) => name)).toEqual(['b', 'a']);
  });
});

describe('homeTimeline', () => {
  it('shows the next Event largest, later ones soonest first, and past ones most recent first', () => {
    const timeline = homeTimeline(
      [
        event('later', '2026-12-01T19:00Z', '2026-12-01T21:00Z'),
        event('old', '2026-01-01T19:00Z', '2026-01-01T21:00Z'),
        event('soon', '2026-10-20T19:00Z', '2026-10-20T21:00Z'),
        event('older', '2025-06-01T19:00Z', '2025-06-01T21:00Z'),
        event('soonest', '2026-10-15T19:00Z', '2026-10-15T21:00Z'),
      ],
      now,
    );

    expect(timeline.next?.name).toBe('soonest');
    expect(timeline.later.map(({ name }) => name)).toEqual(['soon', 'later']);
    expect(timeline.past.map(({ name }) => name)).toEqual(['old', 'older']);
  });

  it('counts an Event in progress as the next one', () => {
    const timeline = homeTimeline(
      [
        event('tonight', '2026-10-10T19:00Z', '2026-10-10T21:00Z'),
        event('under way', '2026-10-10T11:00Z', '2026-10-10T13:00Z'),
      ],
      now,
    );

    expect(timeline.next?.name).toBe('under way');
    expect(timeline.later.map(({ name }) => name)).toEqual(['tonight']);
  });

  it('has no next Event when every one has ended', () => {
    const timeline = homeTimeline([event('over', '2026-10-10T09:00Z', '2026-10-10T12:00Z')], now);

    expect(timeline).toEqual({
      past: [event('over', '2026-10-10T09:00Z', '2026-10-10T12:00Z')],
      next: null,
      later: [],
    });
  });
});

describe('startsIn', () => {
  const sydney = choirTimeZoneOf('Australia/Sydney');
  if (sydney === null) throw new Error('no Sydney time zone');
  // 23:00 on Sat 10 Oct in Sydney.
  const lateEvening = at('2026-10-10T12:00:00Z');

  it.each([
    ['On now', '2026-10-10T11:00Z', '2026-10-10T13:00Z'],
    ['Today', '2026-10-10T12:30Z', '2026-10-10T12:50Z'],
    // 00:30 on Sun 11 Oct in Sydney: only an hour and a half away, but the next day there.
    ['Tomorrow', '2026-10-10T13:30Z', '2026-10-10T15:00Z'],
    ['In 9 days', '2026-10-19T08:00Z', '2026-10-19T10:00Z'],
  ])('says %s, counting days in the Choir Time Zone', (text, startsAt, endsAt) => {
    expect(startsIn(at(startsAt), at(endsAt), lateEvening, sydney)).toBe(text);
  });
});

describe('event ids', () => {
  it('accepts a UUID and nothing else', () => {
    expect(eventIdOf('5d34142f-5d7d-4ea8-9e80-2d9b7a5e4c11')).not.toBeNull();
    expect(eventIdOf('w1')).toBeNull();
    expect(eventIdOf('')).toBeNull();
    expect(eventIdOf('5d34142f-5d7d-4ea8-9e80-2d9b7a5e4c11&x=1')).toBeNull();
  });
});

describe('who sees which Event actions', () => {
  it('shows New Event only with append', () => {
    expect(mayCreateEvent(['read', 'append'])).toBe(true);
    expect(mayCreateEvent(['read', 'update', 'delete'])).toBe(false);
  });

  it('shows Edit for update and Delete for delete, and nothing for read or append alone', () => {
    expect(eventActionsFor(['read', 'append'])).toEqual([]);
    expect(eventActionsFor(['read', 'update'])).toEqual(['edit', 'major']);
    expect(eventActionsFor(['read', 'update', 'delete'])).toEqual(['edit', 'major', 'delete']);
  });

  it('shows Add to an Event, Remove and reordering only with update', () => {
    expect(mayChangeRunningOrder(['read', 'append'])).toBe(false);
    expect(mayChangeRunningOrder(['read', 'update'])).toBe(true);
    expect(pieceRowActionsFor(['read', 'append', 'delete'])).toEqual([]);
    expect(pieceRowActionsFor(['read', 'update'])).toEqual(['remove']);
  });
});

describe('majorBannerOf', () => {
  const past = event('past', '2026-09-01T09:00Z', '2026-09-01T11:00Z', true);
  const justOver = event('just over', '2026-10-10T09:00Z', '2026-10-10T12:00Z', true);
  const underWay = event('under way', '2026-10-10T11:00Z', '2026-10-10T13:00Z', true);
  const soon = event('soon', '2026-10-13T09:00Z', '2026-10-13T11:00Z', true);
  const later = event('later', '2026-12-01T09:00Z', '2026-12-01T11:00Z', true);
  const sooner = event('sooner, not major', '2026-10-11T09:00Z', '2026-10-11T11:00Z');

  it.each([
    ['the closest of several', [later, soon], 'soon'],
    ['one in progress before one to come', [soon, underWay], 'under way'],
    ['none that is over, even just now', [past, justOver, later], 'later'],
    ['none that is not major, however close', [sooner, later], 'later'],
    ['nothing when all the major ones are over', [past, sooner], undefined],
    ['nothing when there are none', [], undefined],
  ])('shows %s', (_, events, shown) => {
    expect(majorBannerOf(events, now, defaultChoirTimeZone, null)?.name).toBe(shown);
  });

  it('says which day it starts and how soon', () => {
    expect(majorBannerOf([soon], now, defaultChoirTimeZone, null)).toEqual({
      id: soon.id,
      name: 'soon',
      day: 'Tue 13 Oct 2026',
      startsIn: 'In 3 days',
    });
  });
});

describe('how long before a Major Performance the banner starts', () => {
  const inTwoWeeks = event('two weeks', '2026-10-24T20:00Z', '2026-10-24T22:00Z', true);
  const aDayMore = event('a day more', '2026-10-25T00:30Z', '2026-10-25T02:00Z', true);
  const underWay = event('under way', '2026-10-09T11:00Z', '2026-10-11T13:00Z', true);
  const today = event('today', '2026-10-10T20:00Z', '2026-10-10T21:00Z', true);

  it.each([
    ['on the last day it counts, whatever the hour', inTwoWeeks, 14, true],
    ['not a day sooner', aDayMore, 14, false],
    ['however far away when always shown', aDayMore, null, true],
    ['on the day alone with none before', today, 0, true],
    ['while it is in progress', underWay, 0, true],
  ])('shows it %s', (_, major, daysBefore, shown) => {
    const banner = majorBannerOf([major], now, defaultChoirTimeZone, daysBefore);
    expect(banner !== null).toBe(shown);
  });
});

describe('upcomingWith', () => {
  it('gives the upcoming Events that hold the Piece, soonest first', () => {
    const [piece, other] = [pieceIdOf(idFor('piece')), pieceIdOf(idFor('other'))];
    if (piece === null || other === null) throw new Error('the test ids are not ids');
    const old = event('old', '2026-01-01T19:00Z', '2026-01-01T21:00Z');
    const soon = event('soon', '2026-10-20T19:00Z', '2026-10-20T21:00Z');
    const later = event('later', '2026-12-01T19:00Z', '2026-12-01T21:00Z');
    const without = event('without', '2026-11-01T19:00Z', '2026-11-01T21:00Z');
    const entries = [
      ...[later, old, soon].map(({ id }) => ({ pieceId: piece, eventId: id })),
      { pieceId: other, eventId: without.id },
    ];

    const shown = upcomingWith(piece, entries, sidebarEvents([later, without, old, soon], now));

    expect(shown.map(({ name }) => name)).toEqual(['soon', 'later']);
  });
});

describe('eventDialogCopy', () => {
  it('says on delete that the Pieces stay in the Repertoire', () => {
    const copy = eventDialogCopy('delete', 'Spring Concert');

    expect(copy.title).toBe('Delete Spring Concert?');
    expect(copy.description).toContain('Its Pieces stay in the Repertoire.');
  });
});

const london = ((): ChoirTimeZone => {
  const zone = choirTimeZoneOf('Europe/London');
  if (zone === null) throw new Error('no London');
  return zone;
})();

describe('eventTimesOf', () => {
  it('reads the start and end entered in the Choir Time Zone as moments', () => {
    const times = eventTimesOf('2027-07-01T19:00', '2027-07-01T21:30', london);

    expect(times).toEqual({
      startsAt: at('2027-07-01T18:00:00Z'),
      endsAt: at('2027-07-01T20:30:00Z'),
    });
  });

  it('refuses an end that is not after the start, and a time that is not one', () => {
    expect(eventTimesOf('2027-07-01T19:00', '2027-07-01T19:00', london)).toBeNull();
    expect(eventTimesOf('2027-07-01T19:00', '2027-07-01T18:00', london)).toBeNull();
    expect(eventTimesOf('', '2027-07-01T21:00', london)).toBeNull();
  });
});

describe('eventWhen', () => {
  it('shows the day once when the Event starts and ends on it', () => {
    expect(eventWhen(at('2027-07-01T18:00:00Z'), at('2027-07-01T20:30:00Z'), london)).toBe(
      'Thu 1 Jul 2027, 19:00–21:30',
    );
  });

  it('shows both days when it runs past midnight in the Choir Time Zone', () => {
    expect(eventWhen(at('2027-12-31T22:00:00Z'), at('2028-01-01T01:00:00Z'), london)).toBe(
      'Fri 31 Dec 2027, 22:00 – Sat 1 Jan 2028, 01:00',
    );
  });
});

describe('addToEventChoices', () => {
  it('lists upcoming Events first, then past ones, marking those the Piece is in', () => {
    const past = event('past', '2026-01-01T19:00Z', '2026-01-01T21:00Z');
    const soon = event('soon', '2026-10-20T19:00Z', '2026-10-20T21:00Z');
    const later = event('later', '2026-12-01T19:00Z', '2026-12-01T21:00Z');

    const choices = addToEventChoices([past, later, soon], [later.id], now);

    expect(choices.map(({ name, archived, alreadyIn }) => [name, archived, alreadyIn])).toEqual([
      ['soon', false, false],
      ['later', false, true],
      ['past', true, false],
    ]);
  });
});

describe('choosing first Pieces', () => {
  it('keeps the Pieces in the order they were ticked, and drops one unticked', () => {
    const ticked = toggleTicked(toggleTicked(toggleTicked([], 'b', true), 'a', true), 'c', true);

    expect(ticked).toEqual(['b', 'a', 'c']);
    expect(toggleTicked(ticked, 'a', false)).toEqual(['b', 'c']);
    expect(toggleTicked(ticked, 'b', true)).toEqual(['b', 'a', 'c']);
  });
});

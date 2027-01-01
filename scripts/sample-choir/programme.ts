// What the sample choir holds. The Pieces differ on purpose, so that each screen has every case to
// show. Where the music comes from is in music/README.md.
import type { TrackKind } from '../../src/lib/core/practice-tracks';

/** A voice in a MIDI file: a track of its own, or one of the two sharing a staff. */
type Voice = {
  readonly part: string;
  readonly track: number;
  readonly line?: 'upper' | 'lower';
  readonly label?: string;
};

export type SamplePiece = {
  /** The name of its PDF, and its MIDI file, in music/. */
  readonly file: string;
  readonly title: string;
  readonly composer: string;
  readonly notes: string;
  readonly voices: readonly Voice[];
  readonly hasCombinedTrack: boolean;
  /** Which Voice Parts have a track, and the kinds of it. */
  readonly tracks: readonly { readonly parts: readonly string[]; readonly kind: TrackKind }[];
};

const everyPart = ['Soprano', 'Alto', 'Tenor', 'Bass'];

const fourTracks: readonly Voice[] = everyPart.map((part, track) => ({ part, track }));
const twoStaves: readonly Voice[] = [
  { part: 'Soprano', track: 0, line: 'upper' },
  { part: 'Alto', track: 0, line: 'lower' },
  { part: 'Tenor', track: 1, line: 'upper' },
  { part: 'Bass', track: 1, line: 'lower' },
];

export const pieces = [
  {
    // Everything: a Combined Track and both kinds for every part.
    file: 'es-ist-ein-ros',
    title: 'Es ist ein Ros’ entsprungen',
    composer: 'Michael Praetorius',
    notes: 'Unaccompanied. Breathe together at the end of each line.\n\nVerse 2 quieter.',
    voices: fourTracks,
    hasCombinedTrack: true,
    tracks: [
      { parts: everyPart, kind: 'part-only' },
      { parts: everyPart, kind: 'part-predominant' },
    ],
  },
  {
    // Two tracks for the same part, told apart by their labels.
    file: 'silver-swan',
    title: 'The Silver Swan',
    composer: 'Orlando Gibbons',
    notes: 'Altos divide: first altos take the Quintus line.',
    voices: [
      { part: 'Soprano', track: 0 },
      { part: 'Alto', track: 1, label: 'Alto 1' },
      { part: 'Alto', track: 2, label: 'Alto 2' },
      { part: 'Tenor', track: 3 },
      { part: 'Bass', track: 4 },
    ],
    hasCombinedTrack: true,
    tracks: [{ parts: everyPart, kind: 'part-predominant' }],
  },
  {
    file: 'carol',
    title: 'It Came Upon the Midnight Clear',
    composer: 'Richard Storrs Willis',
    notes: '',
    voices: twoStaves,
    hasCombinedTrack: true,
    tracks: [{ parts: everyPart, kind: 'part-only' }],
  },
  {
    // No Combined Track, so a Singer hears their own part first.
    file: 'lobe-den-herren',
    title: 'Lobe den Herren',
    composer: 'Anonymous',
    notes: 'In one, not in three.',
    voices: twoStaves,
    hasCombinedTrack: false,
    tracks: [{ parts: everyPart, kind: 'part-predominant' }],
  },
  {
    // Nothing for the sopranos and altos but the Combined Track. Three minutes long.
    file: 'cherubic-hymn',
    title: 'Cherubic Hymn',
    composer: 'Alexander Alyabyev',
    notes: 'Very slow. Stagger the breathing.',
    voices: fourTracks,
    hasCombinedTrack: true,
    tracks: [{ parts: ['Tenor', 'Bass'], kind: 'part-only' }],
  },
  {
    // A Score and no Practice Track.
    file: 'let-us-hasten',
    title: 'To the Mother of God Let Us Earnestly Hasten',
    composer: 'Alexander Arkhangelsky',
    notes: '',
    voices: [],
    hasCombinedTrack: false,
    tracks: [],
  },
] as const satisfies readonly SamplePiece[];

type Title = (typeof pieces)[number]['title'];

type SampleTimes = {
  readonly name: string;
  /** Days from the day this is run; before it when negative. */
  readonly inDays: number;
  readonly from: string;
  readonly to: string;
  readonly venue: string;
  /** Empty for none. */
  readonly notes: string;
};

export type SamplePerformance = SampleTimes & {
  readonly isMajor: boolean;
  readonly pieces: readonly Title[];
};

export type SampleRehearsal = SampleTimes & {
  /** How many weeks running it is held. */
  readonly weeks: number;
  /** Each with its note, which may be empty. */
  readonly pieces: readonly { readonly title: Title; readonly note: string }[];
};

export const performances: readonly SamplePerformance[] = [
  {
    name: 'Evensong',
    inDays: -21,
    from: '18:00',
    to: '19:00',
    venue: 'St Mark’s Church',
    notes: '',
    isMajor: false,
    pieces: ['Cherubic Hymn', 'The Silver Swan'],
  },
  {
    name: 'Carols by Candlelight',
    inDays: 10,
    from: '19:30',
    to: '21:00',
    venue: 'Town Hall',
    notes: 'Concert dress, with the red folders.\nArrive by 18:30. Park behind the hall.',
    isMajor: true,
    pieces: [
      'Es ist ein Ros’ entsprungen',
      'It Came Upon the Midnight Clear',
      'To the Mother of God Let Us Earnestly Hasten',
      'Lobe den Herren',
    ],
  },
  {
    // Nothing chosen yet.
    name: 'Community Singalong',
    inDays: 28,
    from: '14:00',
    to: '15:30',
    venue: '',
    notes: '',
    isMajor: false,
    pieces: [],
  },
  {
    name: 'Spring Concert',
    inDays: 75,
    from: '19:00',
    to: '21:30',
    venue: 'Memorial Theatre',
    notes: '',
    isMajor: true,
    pieces: [
      'The Silver Swan',
      'Cherubic Hymn',
      'Lobe den Herren',
      'To the Mother of God Let Us Earnestly Hasten',
      'Es ist ein Ros’ entsprungen',
    ],
  },
];

export const rehearsals: readonly SampleRehearsal[] = [
  {
    name: 'Sectional rehearsal',
    inDays: -4,
    from: '19:00',
    to: '20:30',
    venue: '',
    notes: '',
    weeks: 1,
    pieces: [
      { title: 'The Silver Swan', note: 'Altos and tenors only' },
      { title: 'Cherubic Hymn', note: '' },
    ],
  },
  {
    name: 'Weekly rehearsal',
    inDays: 3,
    from: '19:00',
    to: '21:00',
    venue: 'Church hall',
    notes: 'Tea and biscuits at half time.',
    weeks: 8,
    pieces: [
      { title: 'Es ist ein Ros’ entsprungen', note: 'From memory, verses 1 and 2' },
      { title: 'It Came Upon the Midnight Clear', note: '' },
      { title: 'Lobe den Herren', note: 'Watch the breath before the last line' },
    ],
  },
  {
    name: 'Dress rehearsal',
    inDays: 9,
    from: '18:30',
    to: '21:30',
    venue: 'Town Hall',
    notes: 'Wear your concert shoes: we practise walking on.',
    weeks: 1,
    pieces: [
      { title: 'Es ist ein Ros’ entsprungen', note: 'Walk on during the introduction' },
      { title: 'It Came Upon the Midnight Clear', note: '' },
      { title: 'To the Mother of God Let Us Earnestly Hasten', note: '' },
      { title: 'Lobe den Herren', note: 'Stay standing for the bow' },
    ],
  },
];

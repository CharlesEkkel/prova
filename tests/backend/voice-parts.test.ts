// The Voice Part list, who may change it, and a Singer choosing their own.
import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  combinedTrackLabel,
  shortLabelMaxLength,
  voicePartNameMaxLength,
} from '../../src/lib/core/voice-parts';
import { newChoir, refusalOf, uploadTrack, valueOf, type TestSinger } from './support';

const add = (admin: TestSinger, name: string, shortLabel: string) =>
  admin.call('addVoicePart', { name, shortLabel });

const namesSeenBy = async (singer: TestSinger) =>
  (await valueOf(singer.call('voiceParts'))).map(({ name }) => name);

const idsSeenBy = async (singer: TestSinger) =>
  (await valueOf(singer.call('voiceParts'))).map(({ id }) => id);

describe('the Voice Part list', () => {
  it('starts as Soprano, Alto, Tenor and Bass, and a Pending Singer may read it', async () => {
    const pending = await (await newChoir()).signIn();

    const parts = await valueOf(pending.call('voiceParts'));

    expect(parts.map(({ name, shortLabel }) => [name, shortLabel])).toEqual([
      ['Soprano', 'S'],
      ['Alto', 'A'],
      ['Tenor', 'T'],
      ['Bass', 'B'],
    ]);
  });
});

describe('choosing a default Voice Part', () => {
  it('saves a Pending Singer’s choice, for them alone, and reports it back', async () => {
    const choir = await newChoir();
    const [singer, other] = [await choir.signIn(), await choir.signIn()];
    const voicePart = await choir.voicePartNamed('Alto');

    await valueOf(singer.call('chooseVoicePart', { voicePart }));

    expect((await valueOf(singer.call('whoAmI')))?.voicePart).toEqual({
      id: voicePart,
      name: 'Alto',
      shortLabel: 'A',
    });
    expect((await valueOf(other.call('whoAmI')))?.voicePart).toBeNull();
  });

  it('refuses a Voice Part that does not exist', async () => {
    const singer = await (await newChoir()).signIn();

    const refused = await refusalOf(singer.call('chooseVoicePart', { voicePart: randomUUID() }));

    expect(refused).toBe('NotFound: Voice Part');
  });
});

describe('a Voice Part’s name and short label', () => {
  it('are tidied, and the new part goes at the end', async () => {
    const choir = await newChoir();
    const admin = await choir.admin();

    const id = await valueOf(add(admin, '  Mezzo   soprano ', ' M  '));

    expect((await valueOf(admin.call('voiceParts'))).at(-1)).toEqual({
      id,
      name: 'Mezzo soprano',
      shortLabel: 'M',
    });
  });

  it('may not be another part’s, ignoring case', async () => {
    const admin = await (await newChoir()).admin();

    expect(await refusalOf(add(admin, 'ALTO', 'X'))).toBe('Taken: name');
    expect(await refusalOf(add(admin, 'Baritone', 'b'))).toBe('Taken: label');
  });

  it('are never the Combined Track’s', async () => {
    const admin = await (await newChoir()).admin();

    expect(await refusalOf(add(admin, 'Everyone', ` ${combinedTrackLabel.toLowerCase()} `))).toBe(
      'Invalid: reserved',
    );
    expect(await refusalOf(add(admin, combinedTrackLabel.toUpperCase(), 'X'))).toBe(
      'Invalid: reserved',
    );
  });

  it('are refused when they are empty, too long or oddly made, and taken at their limits', async () => {
    const admin = await (await newChoir()).admin();

    for (const label of ['', '   ', 'A'.repeat(shortLabelMaxLength + 1), 'A 1', 'A-1', 'É']) {
      expect(await refusalOf(add(admin, 'Odd', label)), label).toBe('Invalid: label');
    }
    for (const name of ['', '   ', 'x'.repeat(voicePartNameMaxLength + 1)]) {
      expect(await refusalOf(add(admin, name, 'X')), name).toBe('Invalid: text');
    }
    expect(
      await refusalOf(
        add(admin, 'x'.repeat(voicePartNameMaxLength), 'X'.repeat(shortLabelMaxLength)),
      ),
    ).toBeNull();
  });
});

describe('editing a Voice Part', () => {
  it('changes its name and label, keeps its place, and may keep either', async () => {
    const choir = await newChoir();
    const admin = await choir.admin();
    const id = await choir.voicePartNamed('Alto');

    await valueOf(admin.call('updateVoicePart', { id, name: 'Alto', shortLabel: 'AL' }));
    await valueOf(admin.call('updateVoicePart', { id, name: 'Contralto', shortLabel: 'AL' }));

    expect((await valueOf(admin.call('voiceParts')))[1]).toEqual({
      id,
      name: 'Contralto',
      shortLabel: 'AL',
    });
  });

  it('follows the same rules as adding, and refuses a part that is gone', async () => {
    const choir = await newChoir();
    const admin = await choir.admin();
    const id = await choir.voicePartNamed('Alto');
    const update = (target: string, shortLabel: string) =>
      admin.call('updateVoicePart', { id: target, name: 'Fine', shortLabel });

    expect(await refusalOf(update(id, 's'))).toBe('Taken: label');
    expect(await refusalOf(update(randomUUID(), 'F'))).toBe('NotFound: Voice Part');
  });
});

describe('reordering the Voice Parts', () => {
  it('sets the whole list to the order it is given', async () => {
    const admin = await (await newChoir()).admin();
    const reversed = (await idsSeenBy(admin)).toReversed();

    await valueOf(admin.call('reorderVoiceParts', { ordered: reversed }));

    expect(await namesSeenBy(admin)).toEqual(['Bass', 'Tenor', 'Alto', 'Soprano']);
  });

  it.each([
    ['leaves a part out', (ids: readonly string[]) => ids.slice(1)],
    ['repeats a part', (ids: readonly string[]) => [...ids, ids[0] ?? '']],
    [
      'repeats one in place of another',
      (ids: readonly string[]) => [...ids.slice(1), ids[1] ?? ''],
    ],
    ['names one that is gone', (ids: readonly string[]) => [...ids.slice(1), randomUUID()]],
    ['is empty', () => []],
  ])('refuses a list that %s, as out of date', async (_what, spoil) => {
    const admin = await (await newChoir()).admin();
    const current = await idsSeenBy(admin);

    const refused = await refusalOf(admin.call('reorderVoiceParts', { ordered: spoil(current) }));

    expect(refused).toBe('Invalid: stale-list');
    expect(await idsSeenBy(admin)).toEqual(current);
  });
});

describe('removing a Voice Part', () => {
  it('sends the Singers who had it back to choose again, as the portal had counted', async () => {
    const choir = await newChoir();
    const [admin, singer] = [await choir.admin(), await choir.signIn()];
    const id = await choir.voicePartNamed('Tenor');
    await valueOf(singer.call('chooseVoicePart', { voicePart: id }));
    const counted = (await valueOf(admin.call('adminVoiceParts'))).map(
      ({ singerCount }) => singerCount,
    );

    await valueOf(admin.call('removeVoicePart', { id }));

    expect(counted).toEqual([0, 0, 1, 0]);
    expect((await valueOf(singer.call('whoAmI')))?.voicePart).toBeNull();
    expect(await namesSeenBy(admin)).toEqual(['Soprano', 'Alto', 'Bass']);
  });

  it('refuses a part that is gone, one with Practice Tracks, and the last one', async () => {
    const choir = await newChoir();
    const admin = await choir.admin();
    const alto = await choir.voicePartNamed('Alto');
    const piece = await choir.addPiece();
    await valueOf(uploadTrack(choir.librarian, piece, { voicePart: alto, kind: 'part-only' }));
    const remove = (id: string) => refusalOf(admin.call('removeVoicePart', { id }));

    expect(await remove(randomUUID())).toBe('NotFound: Voice Part');
    expect(await remove(alto)).toBe('Invalid: has-tracks');
    await valueOf(choir.librarian.call('deletePiece', { id: piece }));
    const outcomes = [];
    for (const id of await idsSeenBy(admin)) outcomes.push(await remove(id));
    expect(outcomes).toEqual([null, null, null, 'Invalid: last-voice-part']);
  });
});

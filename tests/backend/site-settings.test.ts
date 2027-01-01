// The site settings: read by everyone, changed with manage-users.
import { describe, expect, it } from 'vitest';
import { newChoir, refusalOf, valueOf } from './support';

describe('the site settings', () => {
  it('start as Forest, UTC and a banner two weeks ahead, and a visitor may read them', async () => {
    const { visitor } = await newChoir();

    expect(await valueOf(visitor.call('siteSettings'))).toEqual({
      colourTheme: 'forest',
      choirTimeZone: 'UTC',
      majorBannerDays: 14,
    });
  });

  it('are changed one at a time by a Singer with manage-users, for everyone', async () => {
    const choir = await newChoir();
    const admin = await choir.admin();

    await valueOf(admin.call('setColourTheme', { colourTheme: 'violet' }));
    await valueOf(admin.call('setChoirTimeZone', { choirTimeZone: 'Australia/Sydney' }));
    await valueOf(admin.call('setMajorBannerDays', { days: 30 }));

    expect(await valueOf(choir.visitor.call('siteSettings'))).toEqual({
      colourTheme: 'violet',
      choirTimeZone: 'Australia/Sydney',
      majorBannerDays: 30,
    });

    await valueOf(admin.call('setMajorBannerDays', { days: null }));
    expect(await valueOf(choir.visitor.call('siteSettings'))).toMatchObject({
      majorBannerDays: null,
    });
  });

  it('refuse a theme or a time zone there is not', async () => {
    const choir = await newChoir();
    const admin = await choir.admin();

    expect(await refusalOf(admin.call('setChoirTimeZone', { choirTimeZone: 'Middle/Earth' }))).toBe(
      'Invalid: time-zone',
    );
    const reply = await choir.rpc.ask('setColourTheme', admin.token, { colourTheme: 'neon' });
    expect(reply).toMatchObject({ ok: false, refusal: { rule: 'input' } });
  });

  it('refuse a banner that starts after the day or over a year before', async () => {
    const choir = await newChoir();
    const admin = await choir.admin();
    const set = (days: number) => refusalOf(admin.call('setMajorBannerDays', { days }));

    expect(await set(-1)).toBe('Invalid: input');
    expect(await set(366)).toBe('Invalid: input');
    expect(await set(1.5)).toBe('Invalid: input');
    expect(await set(0)).toBeNull();
    expect(await set(365)).toBeNull();
    const editor = await choir.singerHolding('update');
    expect(await refusalOf(editor.call('setMajorBannerDays', { days: 7 }))).toMatch(/^NotAllowed/);
  });

  it('are one row the database will not add to', async () => {
    const choir = await newChoir();

    await expect(choir.sql`insert into site_settings (id) values (2)`).rejects.toThrow();
    await expect(choir.sql`update site_settings set colour_theme = 'neon'`).rejects.toThrow();
  });
});

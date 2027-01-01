// Shell: the site settings Performances are shown by, changed from Appearance: the Choir Time Zone
// (ADR 0004) and when the Major Performance banner starts.
import { Effect, Schema } from 'effect';
import { Invalid } from '../../backend/refusals';
import { choirTimeZoneOf, defaultChoirTimeZone } from '../core/choir-time';
import { ask } from './backend';
import { command } from './form';

/**
 * The site settings that Performances are shown by: the Choir Time Zone (the default if the setting
 * names a zone this runtime does not know) and how many days before a Major Performance its banner
 * starts, null for always.
 */
export const loadPerformanceSettings = ask('siteSettings').pipe(
  Effect.map(({ choirTimeZone, majorBannerDays }) => ({
    choirTimeZone: choirTimeZoneOf(choirTimeZone) ?? defaultChoirTimeZone,
    majorBannerDays,
  })),
);

export const loadChoirTimeZone = loadPerformanceSettings.pipe(
  Effect.map(({ choirTimeZone }) => choirTimeZone),
);

/** The Appearance form's time zone picker: the zone it names becomes the choir's. */
export const chooseChoirTimeZone = command(Schema.Struct({ zone: Schema.String }), ({ zone }) =>
  ask('setChoirTimeZone', { choirTimeZone: zone }),
);

/** The Appearance form for the banner: always, or from some days before. */
export const chooseMajorBanner = command(
  Schema.Struct({
    always: Schema.optionalKey(Schema.String),
    days: Schema.optionalKey(Schema.FiniteFromString),
  }),
  ({ always, days }) => {
    if (always !== undefined) return ask('setMajorBannerDays', { days: null });
    return days === undefined
      ? Effect.fail(new Invalid({ rule: 'input' }))
      : ask('setMajorBannerDays', { days });
  },
);

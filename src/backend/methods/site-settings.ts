// The site settings: choices for the whole choir. Everyone may read them, even before signing in,
// because the Colour Theme is on every page.
import { Effect, Schema } from 'effect';
import { SqlClient } from 'effect/sql';
import { choirTimeZoneOf } from '../../lib/core/choir-time';
import { colourThemes } from '../../lib/core/colour-theme';
import { majorBannerMaxDays } from '../../lib/core/performances';
import { rowAs } from '../database';
import { Nothing } from '../inputs';
import { method } from '../method';
import { Invalid } from '../refusals';
import { UploadLimits } from '../upload-limits';

const Theme = Schema.Literals(colourThemes);

const siteSettings = method({
  access: 'anyone',
  input: Nothing,
  run: () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const row = yield* rowAs(
        Schema.Struct({
          colourTheme: Theme,
          choirTimeZone: Schema.String,
          majorBannerDays: Schema.NullOr(Schema.Int),
        }),
        sql`select colour_theme as "colourTheme", choir_time_zone as "choirTimeZone",
          major_banner_days as "majorBannerDays" from site_settings`,
      );
      return row ?? (yield* Effect.die('the site settings row is missing'));
    }),
});

/** Sets the Colour Theme everyone sees. */
const setColourTheme = method({
  access: 'manage-users',
  input: Schema.Struct({ colourTheme: Theme }),
  run: ({ colourTheme }) =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* sql`update site_settings set colour_theme = ${colourTheme}`;
    }),
});

/** Sets the Choir Time Zone. No stored time changes: see ADR 0004. */
const setChoirTimeZone = method({
  access: 'manage-users',
  input: Schema.Struct({ choirTimeZone: Schema.String }),
  run: ({ choirTimeZone }) =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      if (choirTimeZoneOf(choirTimeZone) === null) return yield* new Invalid({ rule: 'time-zone' });
      yield* sql`update site_settings set choir_time_zone = ${choirTimeZone}`;
    }),
});

/** Sets how many days before a Major Performance its banner starts; null always shows it. */
const setMajorBannerDays = method({
  access: 'manage-users',
  input: Schema.Struct({ days: Schema.NullOr(Schema.Int) }),
  run: ({ days }) =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      if (days !== null && (days < 0 || days > majorBannerMaxDays)) {
        return yield* new Invalid({ rule: 'input' });
      }
      yield* sql`update site_settings set major_banner_days = ${days}`;
    }),
});

/** How big an upload may be here, for the screens to say. The same settings are what refuses one. */
const uploadLimits = method({
  access: 'read',
  input: Nothing,
  run: () => UploadLimits,
});

export const siteSettingMethods = {
  siteSettings,
  uploadLimits,
  setColourTheme,
  setChoirTimeZone,
  setMajorBannerDays,
};

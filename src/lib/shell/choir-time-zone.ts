// Shell: the Choir Time Zone, a site setting beside the Colour Theme (ADR 0004): reading it for
// Performance times, and changing it from Appearance.
import { Effect, Schema } from 'effect';
import { choirTimeZoneOf, defaultChoirTimeZone } from '../core/choir-time';
import { ask } from './backend';
import { command } from './form';

/** The Choir Time Zone; the default if the setting names a zone this runtime does not know. */
export const loadChoirTimeZone = ask('siteSettings').pipe(
  Effect.map(({ choirTimeZone }) => choirTimeZoneOf(choirTimeZone) ?? defaultChoirTimeZone),
);

/** The Appearance form's time zone picker: the zone it names becomes the choir's. */
export const chooseChoirTimeZone = command(Schema.Struct({ zone: Schema.String }), ({ zone }) =>
  ask('setChoirTimeZone', { choirTimeZone: zone }),
);

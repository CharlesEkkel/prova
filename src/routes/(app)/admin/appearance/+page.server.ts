import { error } from '@sveltejs/kit';
import { choirTimeZones } from '../../../../lib/core/choir-time';
import type { ColourTheme } from '../../../../lib/core/colour-theme';
import { formActions } from '../../../../lib/core/paths';
import {
  chooseChoirTimeZone,
  chooseMajorBanner,
  loadPerformanceSettings,
} from '../../../../lib/shell/choir-time-zone';
import {
  chooseColourTheme,
  colourThemeMaxAge,
  loadColourTheme,
  resetColourTheme,
  setColourThemeCookie,
} from '../../../../lib/shell/colour-theme';
import { action } from '../../../../lib/shell/form';
import { adminMessage } from '../../../../lib/shell/messages';
import { valueOrNull } from '../../../../lib/shell/run';
import type { Actions, PageServerLoad, RequestEvent } from './$types';

export const load: PageServerLoad = async ({ locals: { services } }) => {
  // The setting, not the cookie: another Admin may have changed it since this one's cookie was set.
  const [colourTheme, settings] = await Promise.all([
    valueOrNull(services, loadColourTheme),
    valueOrNull(services, loadPerformanceSettings),
  ]);
  if (colourTheme === null || settings === null)
    error(503, 'The Appearance settings could not be loaded. Try again in a moment.');
  return { colourTheme, ...settings, choirTimeZones: choirTimeZones() };
};

/** Sets this Admin's own cookie too, so they see the new theme at once. */
const remember =
  ({ cookies }: RequestEvent) =>
  (theme: ColourTheme) => {
    setColourThemeCookie(cookies, theme, colourThemeMaxAge);
    return { ok: true };
  };

export const actions: Actions = {
  [formActions.appearance.set]: (event) =>
    action(chooseColourTheme, adminMessage, remember(event))(event),
  [formActions.appearance.timeZone]: action(chooseChoirTimeZone, adminMessage),
  [formActions.appearance.majorBanner]: action(chooseMajorBanner, adminMessage),
  [formActions.appearance.reset]: (event) =>
    action(resetColourTheme, adminMessage, remember(event))(event),
};

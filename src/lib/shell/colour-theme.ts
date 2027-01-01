// Shell: the site Colour Theme, and the short-lived cookie that carries it to each visitor so most
// requests never ask the backend for it. The cookie holds only the theme's name.
import type { Cookies } from '@sveltejs/kit';
import { Effect, Schema, type Layer } from 'effect';
import { cacheLifetimeSeconds } from '../core/cache';
import {
  colourThemes,
  defaultColourTheme,
  parseColourTheme,
  type ColourTheme,
} from '../core/colour-theme';
import { ask, type Services } from './backend';
import { command, type Command } from './form';
import { valueOrNull } from './run';

export const colourThemeCookie = 'prova-colour-theme';

/** How long a theme read from the backend is kept: a change reaches everyone within this. */
export const colourThemeMaxAge = cacheLifetimeSeconds;
/** How long the default is kept when the setting could not be read, so a hiccup is forgotten soon. */
export const colourThemeFallbackMaxAge = 60;

/** Sets the cookie for this visitor. Kept when signing out; not tied to who they are. */
export const setColourThemeCookie = (
  cookies: Pick<Cookies, 'set'>,
  theme: ColourTheme,
  maxAge: number,
): void => {
  cookies.set(colourThemeCookie, theme, {
    path: '/',
    httpOnly: true,
    sameSite: 'lax',
    secure: true,
    maxAge,
  });
};

/** The Colour Theme the backend holds right now. Anyone may read it, signed in or not. */
export const loadColourTheme = ask('siteSettings').pipe(
  Effect.map(({ colourTheme }) => colourTheme),
);

/**
 * The theme for a request: the cookie's, when it names one of the five; otherwise a fresh read of
 * the setting, remembered in the cookie for an hour. A failed read shows Forest, remembered for a
 * minute.
 */
export const colourThemeFor = async (
  cookies: Pick<Cookies, 'get' | 'set'>,
  services: Layer.Layer<Services>,
): Promise<ColourTheme> => {
  const remembered = parseColourTheme(cookies.get(colourThemeCookie));
  if (remembered !== null) return remembered;
  const fresh = await valueOrNull(services, loadColourTheme);
  setColourThemeCookie(
    cookies,
    fresh ?? defaultColourTheme,
    fresh === null ? colourThemeFallbackMaxAge : colourThemeMaxAge,
  );
  return fresh ?? defaultColourTheme;
};

/** Saves the theme, and answers with it. */
const saveColourTheme = (theme: ColourTheme) =>
  ask('setColourTheme', { colourTheme: theme }).pipe(Effect.as(theme));

/** The Appearance form: the theme it names becomes the site's. */
export const chooseColourTheme = command(
  Schema.Struct({ theme: Schema.Literals(colourThemes) }),
  ({ theme }) => saveColourTheme(theme),
);

/** Reset to the default: Forest becomes the site's theme. */
export const resetColourTheme: Command<ColourTheme> = () => saveColourTheme(defaultColourTheme);

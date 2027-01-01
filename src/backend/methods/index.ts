// Every method the backend has. A method's `access` is who may call it; tests/backend/access.test.ts
// lists the few that need no Permission, and fails when another one appears.
import { fileMethods } from './files';
import { performanceMethods } from './performances';
import { pieceMethods } from './pieces';
import { practiceTrackMethods } from './practice-tracks';
import { roleMethods } from './roles';
import { scoreMethods } from './scores';
import { signInMethods } from './sign-in';
import { siteSettingMethods } from './site-settings';
import { voicePartMethods } from './voice-parts';

/** The methods the app may call. */
export const methods = {
  ...signInMethods,
  ...siteSettingMethods,
  ...voicePartMethods,
  ...roleMethods,
  ...pieceMethods,
  ...practiceTrackMethods,
  ...scoreMethods,
  ...performanceMethods,
};
export type Methods = typeof methods;

/** Those, and the ones only the backend itself calls. */
export const everyMethod = { ...methods, ...fileMethods };
export type EveryMethod = typeof everyMethod;

export const isMethodName = (name: string): name is keyof Methods => Object.hasOwn(methods, name);

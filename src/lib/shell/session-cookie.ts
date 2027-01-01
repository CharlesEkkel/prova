// Shell: the cookie that holds a Singer's session token. Only the server reads it. The backend decides
// when a session ends; the cookie is given the same 30 days again on each page, so it lasts as long.
import type { Cookies } from '@sveltejs/kit';

export const sessionCookie = 'prova-session';

const options = { path: '/', httpOnly: true, secure: true, sameSite: 'lax' } as const;
const thirtyDays = 30 * 24 * 60 * 60;

export const setSessionCookie = (cookies: Pick<Cookies, 'set'>, token: string): void => {
  cookies.set(sessionCookie, token, { ...options, maxAge: thirtyDays });
};

export const clearSessionCookie = (cookies: Pick<Cookies, 'delete'>): void => {
  cookies.delete(sessionCookie, options);
};

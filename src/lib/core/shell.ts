// What the app shell needs to know about the signed-in Singer and the choir.
import type { SidebarEntry } from './events';

export type ShellData = {
  readonly singerName: string;
  readonly voicePartName: string;
  readonly showAdminLink: boolean;
  /** Every Event; the sidebar lists only some of them. */
  readonly events: readonly SidebarEntry[];
  /** Whether the sidebar offers New Event. */
  readonly mayCreateEvent: boolean;
};

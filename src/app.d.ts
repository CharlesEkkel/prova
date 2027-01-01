import type { DndEvent } from 'svelte-dnd-action';
import type { ColourTheme } from './lib/core/colour-theme';
import type { Visitor } from './lib/shell/visitor';
import type { Layer } from 'effect';
import type { Services } from './lib/shell/backend';

declare global {
  namespace App {
    interface Locals {
      /** The backend and the stored files, as whoever is asking. */
      readonly services: Layer.Layer<Services>;
      readonly visitor: Visitor;
      /** The site Colour Theme this request is shown in. */
      readonly colourTheme: ColourTheme;
    }
  }
}

// The events svelte-dnd-action sends to a list. As an attachment it cannot add them to the element's
// type itself, which it could as an action. `never` lets each list's handler name its own items.
declare module 'svelte/elements' {
  // eslint-disable-next-line functional/type-declaration-immutability, @typescript-eslint/no-unused-vars -- merges into Svelte's own interface, whose parameters must match
  interface HTMLAttributes<T> {
    readonly onconsider?: (event: CustomEvent<DndEvent<never>>) => void;
    readonly onfinalize?: (event: CustomEvent<DndEvent<never>>) => void;
  }
}

export {};

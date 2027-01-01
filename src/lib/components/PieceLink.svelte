<script lang="ts">
  import { Calendar } from '@lucide/svelte';
  import { piecePath } from '../core/paths';
  import { hasNoPracticeTrack, type RepertoireEntry } from '../core/pieces';

  import type { SidebarEntry } from '../core/performances';
  import MajorBadge from './ui/MajorBadge.svelte';

  const {
    piece,
    performances,
  }: {
    readonly piece: RepertoireEntry;
    /** The upcoming Performances it is in. */
    readonly performances: readonly SidebarEntry[];
  } = $props();
</script>

<a href={piecePath(piece.id)} class="block min-w-0 px-4 py-2.5">
  <span class="block truncate font-medium">{piece.title}</span>
  <span class="block truncate text-sm text-zinc-500">{piece.composer}</span>
  {#if performances.length > 0}
    <span
      class="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-600 dark:text-zinc-400"
    >
      {#each performances as performance (performance.id)}
        <span class="flex max-w-full items-center gap-1.5">
          <Calendar class="size-3.5 shrink-0" aria-hidden="true" />
          <span class="truncate">{performance.name}</span>
          {#if performance.isMajor}<MajorBadge />{/if}
        </span>
      {/each}
    </span>
  {/if}
  {#if hasNoPracticeTrack(piece)}
    <span
      class="mt-1 inline-block rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800 dark:bg-amber-500/15 dark:text-amber-200"
    >
      No Practice Track yet
    </span>
  {/if}
</a>

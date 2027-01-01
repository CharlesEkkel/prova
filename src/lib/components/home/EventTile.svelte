<script lang="ts">
  // An Event on Home: one link to its Overview, listing its Pieces with what the Singer would
  // hear on each. The next Event is the large hero; nothing here starts playback. A
  // Rehearsal is plainer: not coloured when it is next, and only its Pieces' titles when it is later.
  // The first line leaves room at the right for the ⋯ button laid over the tile.
  import { ChevronRight } from '@lucide/svelte';
  import type { ChoirTimeZone } from '../../core/choir-time';
  import { overviewLink } from '../../core/paths';
  import { eventWhenAndWhere, type HomeTile } from '../../core/events';
  import HeardLabel from '../HeardLabel.svelte';
  import MajorBadge from '../ui/MajorBadge.svelte';

  const {
    tile,
    hero = false,
    choirTimeZone,
  }: {
    readonly tile: HomeTile;
    /** The next Event, shown largest. */
    readonly hero?: boolean;
    readonly choirTimeZone: ChoirTimeZone;
  } = $props();

  const when = $derived(eventWhenAndWhere(tile, choirTimeZone));

  const isRehearsal = $derived(tile.kind === 'rehearsal');
  const coloured = $derived(hero && !isRehearsal);

  const surface = $derived(
    coloured
      ? 'bg-gradient-to-br from-primary-500 to-primary-700 p-6 text-white hover:shadow-xl hover:brightness-110 lg:p-8'
      : hero
        ? 'border-2 border-primary-300 bg-white p-6 hover:border-primary-400 hover:shadow-md lg:p-8 dark:border-primary-500/40 dark:bg-zinc-900'
        : isRehearsal
          ? 'border border-dashed border-zinc-300 p-4 hover:border-primary-400 dark:border-zinc-700'
          : tile.isMajor
            ? 'border border-amber-300 bg-amber-50/60 p-4 hover:border-amber-400 hover:shadow-md lg:p-5 dark:border-amber-400/30 dark:bg-amber-400/5'
            : 'border bg-white p-4 hover:border-primary-400 hover:shadow-md lg:p-5 dark:bg-zinc-900',
  );
  const muted = $derived(coloured ? 'text-primary-100' : 'text-zinc-500');
</script>

<a
  href={overviewLink(tile.id)}
  aria-label="Open {tile.name} overview"
  class="block rounded-3xl transition {surface}"
>
  <p class="flex min-h-6 flex-wrap items-center gap-2 pr-12 text-sm {muted}">
    {#if hero}
      Next Event · {tile.startsIn}
      {#if tile.isMajor}<MajorBadge />{/if}
    {:else}
      {when} · {tile.startsIn}
    {/if}
  </p>
  <div class="mt-1 flex items-center justify-between gap-3">
    <h2
      class="flex flex-wrap items-center gap-2 font-semibold tracking-tight {hero
        ? 'text-3xl lg:text-4xl'
        : 'text-lg'}"
    >
      {tile.name}
      {#if tile.isMajor && !hero}<MajorBadge />{/if}
    </h2>
    <ChevronRight class="size-5 shrink-0 {muted}" aria-hidden="true" />
  </div>
  {#if hero}<p class="mt-1 text-sm {muted}">{when}</p>{/if}
  {#if isRehearsal && !hero}
    <p class="truncate text-sm {muted}">
      {tile.pieces.length === 0
        ? 'No Pieces yet.'
        : tile.pieces.map(({ title }) => title).join(', ')}
    </p>
  {:else}
    <!-- A zero minimum lets a long title truncate instead of pushing the label out of the tile. -->
    <ol class="mt-4 grid grid-cols-[minmax(0,1fr)] gap-x-6 gap-y-1 sm:grid-cols-2">
      {#each tile.pieces as piece, index (piece.id)}
        <li class="flex min-h-9 items-center gap-3 text-sm">
          <span class="w-4 shrink-0 {muted}">{index + 1}</span>
          <span class="min-w-0 flex-1 truncate font-medium">{piece.title}</span>
          <HeardLabel text={piece.heard.text} playable={piece.heard.playable} hero={coloured} />
        </li>
      {:else}
        <li class="text-sm {muted}">No Pieces yet.</li>
      {/each}
    </ol>
  {/if}
</a>

<script lang="ts">
  // The "In Events" list on a Piece's page: each Event it is in but past Rehearsals, upcoming first, as a
  // link that opens that Event's Overview on this page.
  import { Calendar } from '@lucide/svelte';
  import type { ChoirTimeZone } from '../../core/choir-time';
  import { overviewLink } from '../../core/paths';
  import { eventWhen, type SidebarEntry } from '../../core/events';

  import MajorBadge from '../ui/MajorBadge.svelte';

  const {
    events,
    choirTimeZone,
  }: { readonly events: readonly SidebarEntry[]; readonly choirTimeZone: ChoirTimeZone } = $props();
</script>

{#if events.length > 0}
  <section aria-labelledby="in-events-heading">
    <h2 id="in-events-heading" class="text-sm font-semibold">In Events</h2>
    <ul class="mt-1 flex flex-col">
      {#each events as event (event.id)}
        <li class="flex min-h-11 items-center gap-2 {event.archived ? 'opacity-60' : ''}">
          <Calendar class="size-4 shrink-0 text-zinc-400" aria-hidden="true" />
          <a href={overviewLink(event.id)} class="font-medium underline-offset-2 hover:underline">
            {event.name}
          </a>
          {#if event.isMajor}<MajorBadge />{/if}
          <span class="text-sm text-zinc-500">
            {eventWhen(event.startsAt, event.endsAt, choirTimeZone)}{event.archived
              ? ' · archived'
              : ''}
          </span>
        </li>
      {/each}
    </ul>
  </section>
{/if}

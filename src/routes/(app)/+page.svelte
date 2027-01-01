<script lang="ts">
  // Home: a timeline of Events. The next one is the hero on the rail, later ones follow it,
  // and Rehearsals look plainer than Performances.
  // Every tile opens its Event Overview; nothing here starts playback.
  import { Collapsible } from 'bits-ui';
  import { ChevronDown, ChevronRight, Plus } from '@lucide/svelte';
  import { overviewLink } from '../../lib/core/paths';
  import { dayIn } from '../../lib/core/events';
  import EventTile from '../../lib/components/home/EventTile.svelte';
  import EventFormDialog from '../../lib/components/events/EventFormDialog.svelte';
  import EventManageMenu from '../../lib/components/events/EventManageMenu.svelte';
  import Btn from '../../lib/components/ui/Btn.svelte';
  import MajorBadge from '../../lib/components/ui/MajorBadge.svelte';
  import type { PageData } from './$types';

  const { data }: { readonly data: PageData } = $props();
  // What every Event's menu offers this Singer; with nothing allowed, it shows no menu.
  const menuProps = $derived({
    actions: data.eventActions,
    choirTimeZone: data.choirTimeZone,
  });
  let creatingEvent = $state(false);
</script>

<div class="mx-auto w-full max-w-4xl px-4 py-6 lg:px-10 lg:py-10">
  <div class="flex items-start justify-between gap-3">
    <div>
      <h1 class="text-2xl font-semibold tracking-tight lg:text-3xl">Hi {data.singerName}</h1>
      <p class="text-zinc-500">You sing {data.voicePartName}.</p>
    </div>
    {#if data.mayCreateEvent}
      <Btn
        variant="soft"
        size="sm"
        onclick={() => {
          creatingEvent = true;
        }}
      >
        <Plus class="size-4" aria-hidden="true" /> New Event
      </Btn>
    {/if}
  </div>

  {#if data.past.length > 0}
    <Collapsible.Root class="mt-6">
      <Collapsible.Trigger
        class="group flex min-h-11 items-center gap-1 text-sm text-zinc-500 hover:text-zinc-700 dark:hover:text-zinc-300"
      >
        <ChevronDown
          class="size-4 transition group-data-[state=closed]:-rotate-90"
          aria-hidden="true"
        />
        {data.past.length} past Event{data.past.length === 1 ? '' : 's'}
      </Collapsible.Trigger>
      <Collapsible.Content>
        <ol
          class="mt-1 ml-3 flex flex-col gap-1 border-l-2 border-zinc-200 pl-6 dark:border-zinc-800"
          aria-label="Past Events"
        >
          {#each data.past as event (event.id)}
            <li>
              <EventManageMenu {event} {...menuProps}>
                <a
                  href={overviewLink(event.id)}
                  class="flex min-h-14 items-center justify-between gap-3 rounded-xl px-3 opacity-60 transition hover:bg-zinc-100 hover:opacity-100 dark:hover:bg-zinc-900"
                >
                  <span class="min-w-0">
                    <span class="block text-xs text-zinc-500">
                      {dayIn(event.startsAt, data.choirTimeZone)}
                    </span>
                    <span class="flex items-center gap-2 font-medium">
                      {event.name}{#if event.isMajor}<MajorBadge />{/if}
                    </span>
                  </span>
                  <ChevronRight class="size-4 shrink-0 text-zinc-400" aria-hidden="true" />
                </a>
              </EventManageMenu>
            </li>
          {/each}
        </ol>
      </Collapsible.Content>
    </Collapsible.Root>
  {/if}

  <div
    class="relative ml-3 border-l-2 border-primary-500/40 pl-6 lg:pl-10 {data.past.length > 0
      ? 'mt-2'
      : 'mt-6'}"
  >
    <p
      class="absolute -top-0.5 -left-3 rounded-full bg-primary-100 px-2.5 py-0.5 text-[10px] font-bold tracking-wider whitespace-nowrap text-primary-800 uppercase ring-1 ring-primary-300 dark:bg-primary-950 dark:text-primary-200 dark:ring-primary-500/40"
    >
      Today · {data.today}
    </p>
    <ol class="flex flex-col gap-10 pt-9" aria-label="Upcoming Events">
      {#if data.next !== null}
        <li class="relative">
          <span
            class="absolute top-6 -left-[2.1rem] size-4 rounded-full border-4 border-zinc-50 bg-primary-500 lg:-left-[3.1rem] dark:border-zinc-950"
            aria-hidden="true"
          ></span>
          <EventManageMenu
            event={data.next}
            {...menuProps}
            overlay={data.next.kind === 'performance' ? 'on-primary' : 'plain'}
          >
            <EventTile tile={data.next} hero choirTimeZone={data.choirTimeZone} />
          </EventManageMenu>
        </li>
      {:else}
        <li class="text-zinc-500">
          No upcoming Events.{#if data.mayCreateEvent}
            Add one with New Event.{/if}
        </li>
      {/if}
      {#each data.later as tile (tile.id)}
        <li class="relative">
          <span
            class="absolute top-6 -left-[2.05rem] size-3.5 rounded-full border-2 border-zinc-50 lg:-left-[3.05rem] dark:border-zinc-950 {tile.isMajor
              ? 'bg-amber-400'
              : tile.kind === 'performance'
                ? 'bg-primary-500'
                : 'bg-zinc-400 dark:bg-zinc-600'}"
            aria-hidden="true"
          ></span>
          <EventManageMenu event={tile} {...menuProps} overlay="plain">
            <EventTile {tile} choirTimeZone={data.choirTimeZone} />
          </EventManageMenu>
        </li>
      {/each}
    </ol>
  </div>
</div>

<EventFormDialog
  open={creatingEvent}
  onClose={() => {
    creatingEvent = false;
  }}
  event={null}
  choirTimeZone={data.choirTimeZone}
  repertoire={data.repertoire}
  events={data.events}
/>

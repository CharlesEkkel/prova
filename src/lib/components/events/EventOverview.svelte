<script lang="ts">
  // The Event Overview: opened by `?overview=<id>` on any page, it shows the Event's notes and lists its
  // Pieces in order, each with its note in a Rehearsal. A Singer with `update` can drag them into a new order,
  // remove one or write its note, and edit the Event; one with `delete` can delete it. It holds the Play-through options, says
  // what the Singer would hear on each Piece with them, and starts a Play-through.
  import { enhance } from '$app/forms';
  import { goto } from '$app/navigation';
  import { page } from '$app/state';
  import { Dialog } from 'bits-ui';
  import { ChevronRight, NotebookPen, Trash, X } from '@lucide/svelte';
  import { onMount, tick } from 'svelte';
  import { flip } from 'svelte/animate';
  import { fromAction } from 'svelte/attachments';
  import { dragHandle, dragHandleZone, type DndEvent } from 'svelte-dnd-action';
  import type { ChoirTimeZone } from '../../core/choir-time';
  import {
    formActions,
    eventActionPath,
    piecePath,
    playthroughPath,
    withoutOverview,
  } from '../../core/paths';
  import {
    eventWhenAndWhere,
    pieceListNames,
    rowActionsInKind,
    type EventAction,
    type EventPiece,
    type EventWithPieces,
    type PieceRowAction,
  } from '../../core/events';
  import {
    defaultPlaythroughOptions,
    overviewRowText,
    playButtonText,
    playCount,
    resolvePlaythrough,
    type PlaythroughEntry,
    type PlaythroughOptions,
  } from '../../core/playthrough';
  import { partNamesOf } from '../../core/practice-tracks';
  import { submitEventForm, type EventFormOutcome } from '../../shell/enhance';
  import {
    getPlaythroughOptions,
    setPlaythroughOptions,
  } from '../../shell/playthrough-options-adapter';
  import AlertMessage from '../AlertMessage.svelte';
  import HeardLabel from '../HeardLabel.svelte';
  import Btn from '../ui/Btn.svelte';
  import MajorBadge from '../ui/MajorBadge.svelte';
  import ManageMenu from '../ui/ManageMenu.svelte';
  import SwitchRow from '../ui/SwitchRow.svelte';
  import EventManageMenu from './EventManageMenu.svelte';
  import NoteDialog from './NoteDialog.svelte';

  const {
    overview,
    choirTimeZone,
    actions,
    rowActions,
    mayChangeOrder,
    voicePartId,
    voiceParts,
  }: {
    /** The Event whose Overview is open, or null when none is. */
    readonly overview: EventWithPieces | null;
    readonly choirTimeZone: ChoirTimeZone;
    readonly actions: readonly EventAction[];
    readonly rowActions: readonly PieceRowAction[];
    /** Whether the Pieces can be dragged into a new order. */
    readonly mayChangeOrder: boolean;
    /** The Singer's default Voice Part, which the Play-through plays for them. */
    readonly voicePartId: string;
    /** The choir's Voice Parts, to name them in what the Singer would hear. */
    readonly voiceParts: readonly { readonly id: string; readonly name: string }[];
  } = $props();

  const close = () => goto(withoutOverview(page.url), { reset: false });

  // A refusal of a move or a removal, shown above the list.
  let problem = $state<string | undefined>(undefined);

  // The order shown follows the server's, except while dragging and until the new order is saved.
  let items = $derived(overview?.pieces ?? []);
  const flipDurationMs = 150;
  let reorderForm = $state<HTMLFormElement | null>(null);
  let removeForm = $state<HTMLFormElement | null>(null);
  let removing = $state<EventPiece | null>(null);
  let noting = $state<EventPiece | null>(null);
  const offered = $derived(overview === null ? [] : rowActionsInKind(rowActions, overview.kind));

  // The switches start as this device left them, and every change is remembered at once. Play waits
  // for the remembered options, so it never starts with the defaults by mistake.
  let options = $state<PlaythroughOptions>(defaultPlaythroughOptions);
  let optionsLoaded = $state(false);
  onMount(async () => {
    options = await getPlaythroughOptions();
    optionsLoaded = true;
  });
  const chooseOptions = (next: PlaythroughOptions) => {
    options = next;
    void setPlaythroughOptions(next);
  };

  // What the Play-through does at each Piece, following the order shown, and how many it stops at.
  const entries = $derived(
    resolvePlaythrough(items, voicePartId, partNamesOf(voiceParts), options),
  );
  const entryOf = $derived(
    new Map<string, PlaythroughEntry<EventPiece>>(entries.map((entry) => [entry.piece.id, entry])),
  );
  const stopCount = $derived(playCount(entries));

  const onConsider = (event: CustomEvent<DndEvent<EventPiece>>) => {
    items = event.detail.items;
  };

  const onFinalize = async (event: CustomEvent<DndEvent<EventPiece>>) => {
    items = event.detail.items;
    // Wait for the form's hidden fields to show the dropped order before sending them.
    await tick();
    reorderForm?.requestSubmit();
  };

  const rowMenu = (piece: EventPiece) => [
    ...(offered.includes('note')
      ? [
          {
            key: 'note',
            label: piece.note === '' ? 'Add a note…' : 'Edit note…',
            icon: NotebookPen,
            run: () => {
              noting = piece;
            },
          },
        ]
      : []),
    ...(offered.includes('remove')
      ? [
          {
            key: 'remove',
            label: 'Remove from this Event',
            icon: Trash,
            danger: true,
            run: async () => {
              removing = piece;
              await tick();
              removeForm?.requestSubmit();
            },
          },
        ]
      : []),
  ];

  const showProblem = (outcome: EventFormOutcome) => {
    problem = outcome.ok ? undefined : outcome.problem;
    // A refused move shows the order the server has now, which the page has just reloaded.
    if (!outcome.ok) items = overview?.pieces ?? [];
  };

  const description = $derived(overview === null ? '' : eventWhenAndWhere(overview, choirTimeZone));
</script>

<Dialog.Root
  open={overview !== null}
  onOpenChange={(next) => {
    if (!next) void close();
  }}
>
  <Dialog.Portal>
    {#if overview !== null}
      <Dialog.Overlay class="fixed inset-0 z-50 bg-black/40 backdrop-blur-sm" />
      <Dialog.Content
        class="fixed inset-x-0 bottom-0 z-50 flex max-h-[92dvh] flex-col rounded-t-3xl bg-white shadow-2xl outline-none sm:inset-x-auto sm:top-1/2 sm:bottom-auto sm:left-1/2 sm:max-h-[88dvh] sm:w-full sm:max-w-xl sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-3xl dark:bg-zinc-900"
      >
        <div class="flex items-start justify-between gap-2 p-5 pb-2">
          <div class="min-w-0 flex-1">
            <EventManageMenu
              event={overview}
              {actions}
              {choirTimeZone}
              align="first-line"
              onDeleted={close}
            >
              <Dialog.Title
                class="flex flex-wrap items-center gap-2 text-xl font-semibold tracking-tight"
              >
                {overview.name}
                {#if overview.isMajor}<MajorBadge />{/if}
              </Dialog.Title>
              <Dialog.Description class="text-sm text-zinc-500">{description}</Dialog.Description>
            </EventManageMenu>
          </div>
          <Dialog.Close
            class="grid size-11 shrink-0 place-items-center rounded-full hover:bg-zinc-100 dark:hover:bg-zinc-800"
            aria-label="Close"
          >
            <X class="size-5" />
          </Dialog.Close>
        </div>

        <div class="flex-1 overflow-y-auto px-5 pb-5">
          {#if overview.notes !== ''}
            <p
              class="mt-1 mb-3 text-sm wrap-anywhere whitespace-pre-line"
              data-testid="event-notes"
            >
              {overview.notes}
            </p>
          {/if}
          <div class="mt-2 border-b border-zinc-100 pb-2 dark:border-zinc-800">
            <SwitchRow
              id="playthrough-skip-empty"
              title="Skip Pieces with nothing to play"
              checked={options.skipEmpty}
              onChange={(skipEmpty) => {
                chooseOptions({ ...options, skipEmpty });
              }}
            />
            <SwitchRow
              id="playthrough-prefer-voice-part"
              title="Prefer my Voice Part"
              checked={options.preferVoicePart}
              onChange={(preferVoicePart) => {
                chooseOptions({ ...options, preferVoicePart });
              }}
            />
          </div>
          <h3 class="mt-3 mb-1 text-xs font-semibold tracking-wider text-zinc-500 uppercase">
            {pieceListNames[overview.kind]}
          </h3>
          {#if problem !== undefined}
            <div class="my-2"><AlertMessage>{problem}</AlertMessage></div>
          {/if}
          {#if items.length === 0}
            <p class="py-3 text-sm text-zinc-500">
              No Pieces yet. Add one from its menu with “Add to an Event…”.
            </p>
          {/if}

          <form
            bind:this={reorderForm}
            method="POST"
            action={eventActionPath(formActions.events.reorder)}
            {@attach enhance(submitEventForm(showProblem))}
            class="hidden"
          >
            <input type="hidden" name="event" value={overview.id} />
            {#each items as piece (piece.id)}
              <input type="hidden" name="piece" value={piece.id} />
            {/each}
          </form>
          <form
            bind:this={removeForm}
            method="POST"
            action={eventActionPath(formActions.events.removePiece)}
            {@attach enhance(submitEventForm(showProblem))}
            class="hidden"
          >
            <input type="hidden" name="event" value={overview.id} />
            <input type="hidden" name="piece" value={removing?.id ?? ''} />
          </form>

          <ol
            class="divide-y divide-zinc-100 dark:divide-zinc-800"
            aria-label="Pieces in {overview.name}"
            {@attach fromAction(dragHandleZone, () => ({
              items: [...items],
              flipDurationMs,
              dropTargetStyle: {},
              dragDisabled: !mayChangeOrder,
            }))}
            onconsider={onConsider}
            onfinalize={onFinalize}
          >
            {#each items as piece, index (piece.id)}
              {const entry = $derived(entryOf.get(piece.id))}
              <li
                animate:flip={{ duration: flipDurationMs }}
                class={entry?.kind === 'skip' ? 'opacity-50' : ''}
              >
                <ManageMenu actions={rowMenu(piece)} label="Actions for {piece.title}">
                  <div class="flex items-center gap-1">
                    {#if mayChangeOrder}
                      <span
                        {@attach fromAction(dragHandle)}
                        aria-label="Drag to reorder {piece.title}"
                        class="grid size-11 shrink-0 cursor-grab touch-none place-items-center text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-300"
                      >
                        <svg
                          viewBox="0 0 16 16"
                          class="size-4"
                          fill="currentColor"
                          aria-hidden="true"
                        >
                          <circle cx="5" cy="5" r="1.6" />
                          <circle cx="11" cy="5" r="1.6" />
                          <circle cx="5" cy="11" r="1.6" />
                          <circle cx="11" cy="11" r="1.6" />
                        </svg>
                      </span>
                    {/if}
                    <a
                      href={piecePath(piece.id)}
                      class="group flex min-h-14 min-w-0 flex-1 items-center gap-3 py-2 text-left"
                    >
                      <span class="w-5 shrink-0 text-sm text-zinc-400">{index + 1}</span>
                      <span class="min-w-0 flex-1">
                        <span class="block truncate font-medium">{piece.title}</span>
                        <span class="block truncate text-sm text-zinc-500">{piece.composer}</span>
                        {#if piece.note !== ''}
                          <span class="block text-sm wrap-anywhere">{piece.note}</span>
                        {/if}
                      </span>
                      {#if entry !== undefined}
                        <HeardLabel text={overviewRowText(entry)} playable={entry.heard.playable} />
                      {/if}
                      <ChevronRight
                        class="size-4 shrink-0 text-zinc-400 transition group-hover:translate-x-0.5"
                        aria-hidden="true"
                      />
                    </a>
                  </div>
                </ManageMenu>
              </li>
            {/each}
          </ol>
        </div>

        <div class="border-t border-zinc-100 p-4 dark:border-zinc-800">
          {#if optionsLoaded && stopCount > 0}
            <Btn href={playthroughPath(overview.id, options)} class="w-full">
              {playButtonText(stopCount)}
            </Btn>
          {:else}
            <Btn disabled class="w-full">{playButtonText(stopCount)}</Btn>
          {/if}
        </div>
      </Dialog.Content>
      <NoteDialog
        event={overview.id}
        piece={noting}
        onClose={() => {
          noting = null;
        }}
      />
    {/if}
  </Dialog.Portal>
</Dialog.Root>

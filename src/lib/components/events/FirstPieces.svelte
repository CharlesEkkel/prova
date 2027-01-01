<script lang="ts">
  // The Pieces a new Event starts with: copied from another Event, ticked in a searchable checklist
  // of the Repertoire, or both, and kept in the order they were chosen. For a Rehearsal it also shows
  // the practice list so far, where each Piece takes a note. It is part of the New Event form, and
  // starts empty each time it is shown.
  import type { ChoirTimeZone } from '../../core/choir-time';
  import {
    dayIn,
    noteMaxLength,
    toggleTicked,
    type EventId,
    type EventKind,
    type SidebarEntry,
  } from '../../core/events';
  import type { PieceId, PieceSummary } from '../../core/pieces';
  import { matchingPieces } from '../../core/search';
  import { fetchPiecesOf } from '../../shell/event-pieces';
  import AlertMessage from '../AlertMessage.svelte';
  import CheckRow from '../ui/CheckRow.svelte';
  import { fieldLabel, input } from '../ui/styles';

  const {
    kind,
    repertoire,
    events,
    choirTimeZone,
  }: {
    readonly kind: EventKind;
    readonly repertoire: readonly PieceSummary[];
    /** The Events whose Pieces can be copied. */
    readonly events: readonly SidebarEntry[];
    readonly choirTimeZone: ChoirTimeZone;
  } = $props();

  const uid = $props.id();

  let search = $state('');
  let ticked = $state<readonly PieceId[]>([]);
  // Kept when its Piece is unticked, so ticking it again does not lose what was written.
  let notes = $state<Readonly<Record<string, string>>>({});
  let copying = $state<EventId | ''>('');
  let copyFailed = $state(false);

  const shown = $derived(matchingPieces(repertoire, search));
  const chosen = $derived(
    ticked.flatMap((id) => repertoire.find((piece) => piece.id === id) ?? []),
  );

  const copy = async () => {
    const from = copying;
    copyFailed = false;
    if (from === '') return;
    const pieces = await fetchPiecesOf(from);
    // Another Event may have been picked while this one loaded.
    if (copying !== from) return;
    if (pieces === null) {
      copyFailed = true;
      copying = '';
    } else {
      ticked = pieces;
    }
  };
</script>

<fieldset class="flex flex-col gap-2">
  <legend class={fieldLabel}>First Pieces (optional)</legend>
  {#if events.length > 0}
    <select aria-label="Copy Pieces from" class={input} bind:value={copying} onchange={copy}>
      <option value="">Copy Pieces from…</option>
      {#each events as event (event.id)}
        <option value={event.id}>{event.name}, {dayIn(event.startsAt, choirTimeZone)}</option>
      {/each}
    </select>
    {#if copyFailed}
      <AlertMessage>Those Pieces could not be copied. Try again in a moment.</AlertMessage>
    {/if}
  {/if}
  <input
    aria-label="Find Pieces"
    type="search"
    placeholder="Find Pieces"
    class={input}
    bind:value={search}
  />
  <div class="max-h-60 overflow-y-auto">
    {#each shown as piece (piece.id)}
      <CheckRow
        id="{uid}-piece-{piece.id}"
        name="ticked"
        value={piece.id}
        checked={ticked.includes(piece.id)}
        onChange={(on: boolean) => {
          ticked = toggleTicked(ticked, piece.id, on);
        }}
        title={piece.title}
        detail={ticked.includes(piece.id)
          ? `${piece.composer} · number ${(ticked.indexOf(piece.id) + 1).toString()}`
          : piece.composer}
      />
    {:else}
      <p class="px-2 py-2 text-sm text-zinc-500">No Pieces match.</p>
    {/each}
  </div>

  <!-- The order chosen is the order sent, each with its note; the checkboxes are not sent. -->
  {#if kind === 'rehearsal' && chosen.length > 0}
    <p class="mt-2 text-sm font-medium" id="{uid}-practice-list">Practice list</p>
    <ol class="flex flex-col gap-3" aria-labelledby="{uid}-practice-list">
      {#each chosen as piece, index (piece.id)}
        <li>
          <input type="hidden" name="piece" value={piece.id} />
          <label for="{uid}-note-{piece.id}" class="mb-1 block truncate text-sm">
            {index + 1}. {piece.title}
          </label>
          <input
            id="{uid}-note-{piece.id}"
            name="note"
            aria-label="Note for {piece.title}"
            placeholder="Note (optional)"
            maxlength={noteMaxLength}
            autocomplete="off"
            class={input}
            value={notes[piece.id] ?? ''}
            oninput={({ currentTarget }) => {
              notes = { ...notes, [piece.id]: currentTarget.value };
            }}
          />
        </li>
      {/each}
    </ol>
  {:else}
    {#each chosen as piece (piece.id)}
      <input type="hidden" name="piece" value={piece.id} />
    {/each}
  {/if}
</fieldset>

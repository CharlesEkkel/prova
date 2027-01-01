<script lang="ts">
  // The dialog that creates an Event (no `event`) or edits one: name, start, end and venue,
  // entered in the Choir Time Zone. Creating also takes the major mark and the first Pieces, from a
  // searchable checklist of the Repertoire kept in the order they were ticked. It posts to the
  // Event actions from whatever page it is on and shows a refusal inside itself.
  import { enhance } from '$app/forms';
  import { goto } from '$app/navigation';
  import { choirTimeOf, type ChoirTimeZone } from '../../core/choir-time';
  import { overviewLink, formActions, eventActionPath } from '../../core/paths';
  import { eventDialogCopy, toggleTicked, type EventDetails } from '../../core/events';
  import type { PieceId, PieceSummary } from '../../core/pieces';
  import { matchingPieces } from '../../core/search';
  import { submitEventForm, type EventFormOutcome } from '../../shell/enhance';
  import AlertMessage from '../AlertMessage.svelte';
  import Btn from '../ui/Btn.svelte';
  import CheckRow from '../ui/CheckRow.svelte';
  import Modal from '../ui/Modal.svelte';
  import { fieldLabel, hint, input } from '../ui/styles';

  const {
    open,
    onClose,
    event,
    choirTimeZone,
    repertoire,
  }: {
    readonly open: boolean;
    readonly onClose: () => void;
    /** The Event being edited, or null to create one. */
    readonly event: EventDetails | null;
    readonly choirTimeZone: ChoirTimeZone;
    /** The Pieces a new Event can start with. */
    readonly repertoire: readonly PieceSummary[];
  } = $props();

  const uid = $props.id();
  const copy = $derived(eventDialogCopy(event === null ? 'new' : 'edit', event?.name ?? ''));

  let problem = $state<string | undefined>(undefined);
  let search = $state('');
  let ticked = $state<readonly PieceId[]>([]);

  // Each time the dialog opens it starts afresh.
  $effect(() => {
    if (open) {
      problem = undefined;
      search = '';
      ticked = [];
    }
  });

  const shown = $derived(matchingPieces(repertoire, search));

  const done = async (outcome: EventFormOutcome) => {
    if (!outcome.ok) {
      problem = outcome.problem;
      return;
    }
    onClose();
    // A new Event opens its Overview, on the page the Singer is on.
    if (outcome.created !== null) await goto(overviewLink(outcome.created));
  };

  const localValue = (moment: Date | undefined): string =>
    moment === undefined ? '' : choirTimeOf(moment, choirTimeZone);
</script>

<Modal {open} {onClose} title={copy.title} description={copy.description}>
  {#if open}
    <form
      id="{uid}-form"
      method="POST"
      action={eventActionPath(
        event === null ? formActions.events.create : formActions.events.update,
      )}
      {@attach enhance(submitEventForm(done))}
      class="flex flex-col gap-5"
    >
      {#if event !== null}
        <input type="hidden" name="event" value={event.id} />
      {/if}
      <div>
        <label for="{uid}-name" class={fieldLabel}>Name</label>
        <input
          id="{uid}-name"
          name="name"
          required
          maxlength="120"
          class={input}
          value={event?.name ?? ''}
        />
      </div>
      <div class="grid gap-4 sm:grid-cols-2">
        <div>
          <label for="{uid}-starts" class={fieldLabel}>Starts</label>
          <input
            id="{uid}-starts"
            name="starts"
            type="datetime-local"
            required
            class={input}
            value={localValue(event?.startsAt)}
          />
        </div>
        <div>
          <label for="{uid}-ends" class={fieldLabel}>Ends</label>
          <input
            id="{uid}-ends"
            name="ends"
            type="datetime-local"
            required
            class={input}
            value={localValue(event?.endsAt)}
          />
        </div>
      </div>
      <p class="{hint} -mt-3">Times are in the choir’s time zone, {choirTimeZone}.</p>
      <div>
        <label for="{uid}-venue" class={fieldLabel}>Venue (optional)</label>
        <input
          id="{uid}-venue"
          name="venue"
          maxlength="120"
          class={input}
          value={event?.venue ?? ''}
        />
      </div>

      {#if event === null}
        <CheckRow
          id="{uid}-major"
          name="major"
          value="on"
          checked={false}
          title="Major Performance"
          detail="Highlighted wherever Events appear."
        />

        <fieldset class="flex flex-col gap-2">
          <legend class={fieldLabel}>First Pieces (optional)</legend>
          <input
            aria-label="Find Pieces"
            type="search"
            placeholder="Find Pieces"
            class={input}
            bind:value={search}
          />
          <!-- The order ticked is the running order; the checkboxes themselves are not sent. -->
          {#each ticked as id (id)}
            <input type="hidden" name="piece" value={id} />
          {/each}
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
        </fieldset>
      {/if}

      {#if problem !== undefined}
        <AlertMessage>{problem}</AlertMessage>
      {/if}
    </form>
  {/if}
  {#snippet footer()}
    <Btn variant="ghost" onclick={onClose}>Cancel</Btn>
    <Btn type="submit" form="{uid}-form">{copy.submit}</Btn>
  {/snippet}
</Modal>

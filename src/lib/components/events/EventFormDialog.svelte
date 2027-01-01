<script lang="ts">
  // The dialog that creates an Event (no `event`) or edits one: name, start, end, venue and notes,
  // entered in the Choir Time Zone. Creating first asks which kind it is, and also takes the first
  // Pieces, a Performance's major mark and how long a Rehearsal repeats. It posts to the Event
  // actions from whatever page it is on and shows a refusal inside itself.
  import { enhance } from '$app/forms';
  import { goto } from '$app/navigation';
  import { choirTimeOf, type ChoirTimeZone } from '../../core/choir-time';
  import { overviewLink, formActions, eventActionPath } from '../../core/paths';
  import {
    eventDialogCopy,
    eventKindNames,
    eventNotesMaxLength,
    weeklyMaxCount,
    type EventDetails,
    type EventKind,
    type SidebarEntry,
  } from '../../core/events';
  import type { PieceSummary } from '../../core/pieces';
  import { submitEventForm, type EventFormOutcome } from '../../shell/enhance';
  import AlertMessage from '../AlertMessage.svelte';
  import Btn from '../ui/Btn.svelte';
  import CheckRow from '../ui/CheckRow.svelte';
  import Modal from '../ui/Modal.svelte';
  import { card, fieldLabel, hint, input } from '../ui/styles';
  import FirstPieces from './FirstPieces.svelte';

  const {
    open,
    onClose,
    event,
    choirTimeZone,
    repertoire = [],
    events = [],
  }: {
    readonly open: boolean;
    readonly onClose: () => void;
    /** The Event being edited, or null to create one. */
    readonly event: EventDetails | null;
    readonly choirTimeZone: ChoirTimeZone;
    /** The Pieces a new Event can start with. */
    readonly repertoire?: readonly PieceSummary[];
    /** The Events a new one can copy its Pieces from. */
    readonly events?: readonly SidebarEntry[];
  } = $props();

  const uid = $props.id();
  const copy = $derived(eventDialogCopy(event === null ? 'new' : 'edit', event?.name ?? ''));

  let problem = $state<string | undefined>(undefined);
  // Chosen first for a new Event, and fixed for one being edited.
  let chosenKind = $state<EventKind | null>(null);
  const kind = $derived(event?.kind ?? chosenKind);

  // Each time the dialog opens it starts afresh.
  $effect(() => {
    if (open) {
      problem = undefined;
      chosenKind = null;
    }
  });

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

  const kinds: readonly { readonly kind: EventKind; readonly detail: string }[] = [
    {
      kind: 'rehearsal',
      detail: 'With a practice list, and notes on its Pieces. Can repeat weekly.',
    },
    { kind: 'performance', detail: 'With a running order. Can be marked as major.' },
  ];
</script>

<Modal
  {open}
  {onClose}
  title={copy.title}
  description={kind === null
    ? 'Is it a Rehearsal or a Performance? This cannot be changed later.'
    : copy.description}
>
  {#if open && kind === null}
    <div class="flex flex-col gap-2 pb-3">
      {#each kinds as choice (choice.kind)}
        <button
          type="button"
          class="{card} px-4 py-3 text-left transition hover:border-primary-400"
          onclick={() => {
            chosenKind = choice.kind;
          }}
        >
          <b class="block">{eventKindNames[choice.kind]}</b>
          <span class="text-sm text-zinc-500">{choice.detail}</span>
        </button>
      {/each}
    </div>
  {:else if open && kind !== null}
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
      {:else}
        <input type="hidden" name="kind" value={kind} />
      {/if}
      <div>
        <label for="{uid}-name" class={fieldLabel}>Name</label>
        <input
          id="{uid}-name"
          name="name"
          required
          maxlength="120"
          class={input}
          value={event?.name ?? (kind === 'rehearsal' ? eventKindNames.rehearsal : '')}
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
      <div>
        <label for="{uid}-notes" class={fieldLabel}>Notes (optional)</label>
        <textarea
          id="{uid}-notes"
          name="notes"
          rows="3"
          maxlength={eventNotesMaxLength}
          class="{input} h-auto py-2">{event?.notes ?? ''}</textarea
        >
        <p class={hint}>Shown in the Event Overview, such as what to wear or when to arrive.</p>
      </div>

      {#if event === null}
        {#if kind === 'performance'}
          <CheckRow
            id="{uid}-major"
            name="major"
            value="on"
            checked={false}
            title="Major Performance"
            detail="Highlighted wherever Events appear."
          />
        {:else}
          <div>
            <label for="{uid}-until" class={fieldLabel}>Repeat weekly until (optional)</label>
            <input id="{uid}-until" name="until" type="date" class={input} />
            <p class={hint}>
              Adds a separate Rehearsal each week with the same details, up to {weeklyMaxCount}.
            </p>
          </div>
        {/if}

        <FirstPieces {kind} {repertoire} {events} {choirTimeZone} />
      {/if}

      {#if problem !== undefined}
        <AlertMessage>{problem}</AlertMessage>
      {/if}
    </form>
  {/if}
  {#snippet footer()}
    <Btn variant="ghost" onclick={onClose}>Cancel</Btn>
    {#if kind !== null}<Btn type="submit" form="{uid}-form">{copy.submit}</Btn>{/if}
  {/snippet}
</Modal>

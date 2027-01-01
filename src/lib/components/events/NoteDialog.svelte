<script lang="ts">
  // Writes the note one Piece has on one Rehearsal's practice list. Saving it empty removes it.
  import { enhance } from '$app/forms';
  import { noteMaxLength, type EventId, type EventPiece } from '../../core/events';
  import { eventActionPath, formActions } from '../../core/paths';
  import { submitEventForm, type EventFormOutcome } from '../../shell/enhance';
  import AlertMessage from '../AlertMessage.svelte';
  import Btn from '../ui/Btn.svelte';
  import Modal from '../ui/Modal.svelte';
  import { fieldLabel, hint, input } from '../ui/styles';

  const {
    event,
    piece,
    onClose,
  }: {
    readonly event: EventId;
    /** The Piece whose note is being written, or null when the dialog is closed. */
    readonly piece: EventPiece | null;
    readonly onClose: () => void;
  } = $props();

  const uid = $props.id();
  let problem = $state<string | undefined>(undefined);

  // Each time the dialog opens it starts afresh.
  $effect(() => {
    if (piece !== null) problem = undefined;
  });

  const done = (outcome: EventFormOutcome) => {
    if (outcome.ok) onClose();
    else problem = outcome.problem;
  };
</script>

<Modal
  open={piece !== null}
  {onClose}
  title="Note for {piece?.title ?? ''}"
  description="Shown with the Piece in this Rehearsal only."
>
  {#if piece !== null}
    <form
      id="{uid}-form"
      method="POST"
      action={eventActionPath(formActions.events.note)}
      {@attach enhance(submitEventForm(done))}
    >
      <input type="hidden" name="event" value={event} />
      <input type="hidden" name="piece" value={piece.id} />
      <label for="{uid}-note" class={fieldLabel}>Note</label>
      <input
        id="{uid}-note"
        name="note"
        maxlength={noteMaxLength}
        autocomplete="off"
        class={input}
        value={piece.note}
      />
      <p class={hint}>Up to {noteMaxLength} characters. Leave it empty to remove the note.</p>
      {#if problem !== undefined}
        <div class="mt-3"><AlertMessage>{problem}</AlertMessage></div>
      {/if}
    </form>
  {/if}
  {#snippet footer()}
    <Btn variant="ghost" onclick={onClose}>Cancel</Btn>
    <Btn type="submit" form="{uid}-form">Save note</Btn>
  {/snippet}
</Modal>

<script lang="ts">
  // An Event's management actions, by right-click or the ⋯ button, wherever it appears: Edit
  // (name, times, venue, notes) and marking a Performance major for a Singer with `update`, and Delete for one with `delete`. It owns their
  // dialogs, so the Overview and Home offer the same actions the same way.
  import { enhance } from '$app/forms';
  import { AlertDialog } from 'bits-ui';
  import { Pencil, Star, StarOff, Trash } from '@lucide/svelte';
  import { tick, type Snippet } from 'svelte';
  import type { ChoirTimeZone } from '../../core/choir-time';
  import { formActions, eventActionPath } from '../../core/paths';
  import {
    actionsOnKind,
    eventDialogCopy,
    type EventAction,
    type EventDetails,
  } from '../../core/events';
  import { submitEventForm, type EventFormOutcome } from '../../shell/enhance';
  import AlertMessage from '../AlertMessage.svelte';
  import Btn from '../ui/Btn.svelte';
  import ManageMenu from '../ui/ManageMenu.svelte';
  import Modal from '../ui/Modal.svelte';
  import EventFormDialog from './EventFormDialog.svelte';

  const {
    event,
    actions,
    choirTimeZone,
    align = 'center',
    overlay = 'none',
    onDeleted = () => undefined,
    children,
  }: {
    readonly event: EventDetails;
    readonly actions: readonly EventAction[];
    readonly choirTimeZone: ChoirTimeZone;
    readonly align?: 'center' | 'first-line';
    readonly overlay?: 'none' | 'plain' | 'on-primary';
    /** After the Event is deleted, such as closing the Overview that showed it. */
    readonly onDeleted?: () => unknown;
    readonly children: Snippet;
  } = $props();

  let editing = $state(false);
  let deleting = $state(false);
  let deleteProblem = $state<string | undefined>(undefined);

  let markForm = $state<HTMLFormElement | null>(null);
  let markProblem = $state<string | undefined>(undefined);
  // What the chosen action asked for, so a second click before the page refreshes cannot undo it.
  let major = $state<'yes' | 'no'>('yes');

  const offered = $derived(actionsOnKind(actions, event.kind));
  const menu = $derived([
    ...(offered.includes('edit')
      ? [
          {
            key: 'edit',
            label: 'Edit Event…',
            icon: Pencil,
            run: () => {
              editing = true;
            },
          },
        ]
      : []),
    ...(offered.includes('major')
      ? [
          {
            key: 'major',
            label: event.isMajor ? 'Unmark as major' : 'Mark as major',
            icon: event.isMajor ? StarOff : Star,
            run: async () => {
              major = event.isMajor ? 'no' : 'yes';
              await tick();
              markForm?.requestSubmit();
            },
          },
        ]
      : []),
    ...(offered.includes('delete')
      ? [
          {
            key: 'delete',
            label: 'Delete Event…',
            icon: Trash,
            danger: true,
            run: () => {
              deleteProblem = undefined;
              deleting = true;
            },
          },
        ]
      : []),
  ]);

  const afterDelete = async (outcome: EventFormOutcome) => {
    if (!outcome.ok) {
      deleteProblem = outcome.problem;
      return;
    }
    deleting = false;
    await onDeleted();
  };

  const deleteCopy = $derived(eventDialogCopy('delete', event.name));
  // One page can hold several of these, so each delete form needs its own id.
  const deleteFormId = $derived(`delete-event-${event.id}`);
</script>

<ManageMenu actions={menu} label="Actions for {event.name}" {align} {overlay}>
  {@render children()}
</ManageMenu>

<form
  bind:this={markForm}
  method="POST"
  action={eventActionPath(formActions.events.mark)}
  {@attach enhance(
    submitEventForm((outcome) => {
      markProblem = outcome.ok ? undefined : outcome.problem;
    }),
  )}
  class="hidden"
>
  <input type="hidden" name="event" value={event.id} />
  <input type="hidden" name="major" value={major} />
</form>

<Modal
  open={markProblem !== undefined}
  onClose={() => {
    markProblem = undefined;
  }}
  title="{event.name} was not changed"
>
  <AlertMessage>{markProblem}</AlertMessage>
  {#snippet footer()}
    <Btn
      onclick={() => {
        markProblem = undefined;
      }}
    >
      OK
    </Btn>
  {/snippet}
</Modal>

<EventFormDialog
  open={editing}
  onClose={() => {
    editing = false;
  }}
  {event}
  {choirTimeZone}
/>

<Modal
  alert
  open={deleting}
  onClose={() => {
    deleting = false;
  }}
  title={deleteCopy.title}
  description={deleteCopy.description}
>
  <form
    id={deleteFormId}
    method="POST"
    action={eventActionPath(formActions.events.delete)}
    {@attach enhance(submitEventForm(afterDelete))}
  >
    <input type="hidden" name="event" value={event.id} />
  </form>
  {#if deleteProblem !== undefined}
    <div class="mt-3"><AlertMessage>{deleteProblem}</AlertMessage></div>
  {/if}
  {#snippet footer()}
    <AlertDialog.Cancel>
      {#snippet child({ props })}
        <Btn variant="ghost" {...props}>Cancel</Btn>
      {/snippet}
    </AlertDialog.Cancel>
    <Btn variant="danger" type="submit" form={deleteFormId}>{deleteCopy.submit}</Btn>
  {/snippet}
</Modal>

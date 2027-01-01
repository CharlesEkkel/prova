<script lang="ts">
  import { enhance } from '$app/forms';
  import { AlertDialog } from 'bits-ui';
  import { CalendarPlus, Pencil, Plus, Trash } from '@lucide/svelte';
  import AddToPerformancesDialog from '../../../lib/components/performances/AddToPerformancesDialog.svelte';
  import AlertMessage from '../../../lib/components/AlertMessage.svelte';
  import PieceFormDialog from '../../../lib/components/PieceFormDialog.svelte';
  import PieceLink from '../../../lib/components/PieceLink.svelte';
  import { createDialogState } from '../../../lib/components/dialog-state.svelte';
  import Btn from '../../../lib/components/ui/Btn.svelte';
  import ManageMenu from '../../../lib/components/ui/ManageMenu.svelte';
  import Modal from '../../../lib/components/ui/Modal.svelte';
  import { card } from '../../../lib/components/ui/styles';
  import { actionPath, formActions } from '../../../lib/core/paths';
  import { addToPerformanceChoices, upcomingWith } from '../../../lib/core/performances';
  import { pieceDialogCopy, type RepertoireEntry } from '../../../lib/core/pieces';
  import { closeOnSuccess } from '../../../lib/shell/enhance';
  import type { ActionData, PageData } from './$types';

  const { data, form }: { readonly data: PageData; readonly form: ActionData } = $props();

  type Dialog =
    | { readonly kind: 'new' }
    | { readonly kind: 'edit' | 'delete' | 'add-to-performances'; readonly piece: RepertoireEntry };
  const dialog = createDialogState<Dialog>();
  const current = $derived(dialog.current);
  const subjectOf = (shown: Dialog): RepertoireEntry | null =>
    shown.kind === 'new' ? null : shown.piece;
  const copy = $derived(
    current === null || current.kind === 'add-to-performances'
      ? null
      : pieceDialogCopy(current.kind, subjectOf(current)),
  );
  const performancesOf = (piece: RepertoireEntry) =>
    data.performanceEntries
      .filter(({ pieceId }) => pieceId === piece.id)
      .map(({ performanceId }) => performanceId);
  const closeIfDone = closeOnSuccess(dialog.close);

  // A refusal is shown inside the open dialog. Reopening a dialog does not bring back the last one's.
  let dismissed = $state<ActionData>(null);
  const problem = $derived(form !== dismissed ? form?.problem : undefined);

  const openDialog = (next: Dialog) => {
    dismissed = form;
    dialog.open(next);
  };

  const actionsOf = (piece: RepertoireEntry) => [
    ...(data.rowActions.includes('edit')
      ? [
          {
            key: 'edit',
            label: 'Edit…',
            icon: Pencil,
            run: () => {
              openDialog({ kind: 'edit', piece });
            },
          },
        ]
      : []),
    ...(data.mayAddToPerformances
      ? [
          {
            key: 'add-to-performances',
            label: 'Add to a Performance…',
            icon: CalendarPlus,
            run: () => {
              openDialog({ kind: 'add-to-performances', piece });
            },
          },
        ]
      : []),
    ...(data.rowActions.includes('delete')
      ? [
          {
            key: 'delete',
            label: 'Delete…',
            icon: Trash,
            danger: true,
            run: () => {
              openDialog({ kind: 'delete', piece });
            },
          },
        ]
      : []),
  ];
</script>

<div class="mx-auto flex max-w-3xl flex-col gap-4 p-4 sm:p-6">
  <div class="flex items-center justify-between gap-3">
    <h1 class="text-2xl font-semibold tracking-tight">Repertoire</h1>
    {#if data.mayAdd}
      <Btn
        size="sm"
        variant="soft"
        onclick={() => {
          openDialog({ kind: 'new' });
        }}
      >
        <Plus class="size-4" /> New Piece
      </Btn>
    {/if}
  </div>

  {#if data.pieces.length === 0}
    <p class="text-sm text-zinc-500">No Pieces yet.</p>
  {/if}

  <ul class="flex flex-col gap-2" aria-label="Pieces">
    {#each data.pieces as piece (piece.id)}
      {const rowActions = $derived(actionsOf(piece))}
      {const performances = $derived(
        upcomingWith(piece.id, data.performanceEntries, data.performances),
      )}
      <li data-testid="piece">
        <div class="{card} {rowActions.length === 0 ? '' : 'pr-1'}">
          {#if rowActions.length === 0}
            <PieceLink {piece} {performances} />
          {:else}
            <ManageMenu actions={rowActions} label="Actions for {piece.title}">
              <PieceLink {piece} {performances} />
            </ManageMenu>
          {/if}
        </div>
      </li>
    {/each}
  </ul>
</div>

{#if current?.kind === 'add-to-performances'}
  <AddToPerformancesDialog
    open
    onClose={dialog.close}
    pieceId={current.piece.id}
    pieceTitle={current.piece.title}
    choices={addToPerformanceChoices(data.performances, performancesOf(current.piece), new Date())}
    choirTimeZone={data.choirTimeZone}
  />
{/if}

<PieceFormDialog
  open={current?.kind === 'new' || current?.kind === 'edit'}
  onClose={dialog.close}
  piece={current === null ? null : subjectOf(current)}
  {problem}
/>

<Modal
  alert
  open={current?.kind === 'delete'}
  onClose={dialog.close}
  title={copy?.title ?? ''}
  description={copy?.description ?? ''}
>
  {#if current?.kind === 'delete'}
    <form
      id="delete-piece-form"
      method="POST"
      action={actionPath(formActions.pieces.delete)}
      {@attach enhance(closeIfDone)}
    >
      <input type="hidden" name="piece" value={current.piece.id} />
    </form>
    {#if problem !== undefined}
      <div class="mt-3"><AlertMessage>{problem}</AlertMessage></div>
    {/if}
  {/if}
  {#snippet footer()}
    <AlertDialog.Cancel>
      {#snippet child({ props })}
        <Btn variant="ghost" {...props}>Cancel</Btn>
      {/snippet}
    </AlertDialog.Cancel>
    <Btn variant="danger" type="submit" form="delete-piece-form">{copy?.submit ?? ''}</Btn>
  {/snippet}
</Modal>

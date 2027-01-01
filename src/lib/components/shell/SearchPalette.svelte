<script lang="ts">
  // Global search: jumps to an Event's Overview or to a Piece from any page. Opened by its
  // buttons in the shell or with Ctrl/Cmd+K. It searches only what the page was given, which is what
  // the Singer may read.
  import { Command, Dialog } from 'bits-ui';
  import { Search, X } from '@lucide/svelte';
  import { overviewLink, piecePath } from '../../core/paths';
  import type { ChoirTimeZone } from '../../core/choir-time';
  import { dayIn, type SidebarEntry } from '../../core/events';
  import type { PieceSummary } from '../../core/pieces';
  import { find } from '../../core/search';
  import MajorBadge from '../ui/MajorBadge.svelte';
  import Btn from '../ui/Btn.svelte';

  const {
    open,
    onOpenChange,
    events,
    pieces,
    choirTimeZone,
  }: {
    readonly open: boolean;
    readonly onOpenChange: (open: boolean) => void;
    readonly events: readonly SidebarEntry[];
    readonly pieces: readonly PieceSummary[];
    readonly choirTimeZone: ChoirTimeZone;
  } = $props();

  let search = $state('');
  // Every opening starts afresh.
  $effect(() => {
    if (open) search = '';
  });

  // A followed result closes the palette through the shell, as any navigation does.
  const found = $derived(find({ events, pieces }, search));
  const groups = $derived(
    [
      {
        name: 'Events',
        results: found.events.map(({ id, name, startsAt, venue, isMajor }) => ({
          id,
          href: overviewLink(id),
          name,
          detail: [dayIn(startsAt, choirTimeZone), ...(venue === '' ? [] : [venue])].join(' · '),
          isMajor,
        })),
      },
      {
        name: 'Pieces',
        results: found.pieces.map(({ id, title, composer }) => ({
          id,
          href: piecePath(id),
          name: title,
          detail: composer,
          isMajor: false,
        })),
      },
    ].filter(({ results }) => results.length > 0),
  );

  const message = $derived.by(() => {
    if (groups.length === 0) return 'Nothing matches';
    return found.nearly ? 'No exact match. These are close:' : '';
  });

  const onkeydown = (event: KeyboardEvent) => {
    if (!(event.ctrlKey || event.metaKey) || event.shiftKey || event.altKey) return;
    if (event.key.toLowerCase() !== 'k') return;
    // Browsers use this shortcut for their own search.
    event.preventDefault();
    if (event.repeat) return;
    // Following a result would throw away what is being filled in or confirmed.
    const busy = document.querySelector('[data-modal], [role="alertdialog"]') !== null;
    if (busy && !open) return;
    // A Score in browser full screen would hide the palette.
    if (document.fullscreenElement !== null) void document.exitFullscreen();
    onOpenChange(!open);
  };
</script>

<svelte:window {onkeydown} />

<Dialog.Root {open} {onOpenChange}>
  <Dialog.Portal>
    <Dialog.Overlay class="fixed inset-0 z-[70] bg-black/40 backdrop-blur-sm" />
    <Dialog.Content
      class="fixed inset-x-3 top-3 z-[70] mx-auto flex max-h-[min(32rem,60dvh)] max-w-xl flex-col overflow-hidden rounded-2xl border bg-white shadow-2xl outline-none sm:top-[12%] dark:bg-zinc-900"
    >
      <Dialog.Title class="sr-only">Search</Dialog.Title>
      <Dialog.Description class="sr-only">Find an Event or a Piece</Dialog.Description>
      <!-- Ctrl+K closes the palette here, so the component's own Ctrl+J and Ctrl+K are off. -->
      <Command.Root
        label="Search Events and Pieces"
        shouldFilter={false}
        vimBindings={false}
        class="flex min-h-0 flex-col"
      >
        <div class="flex items-center gap-2 border-b pr-1 pl-4">
          <Search size={18} class="shrink-0 text-zinc-500" aria-hidden="true" />
          <Command.Input
            bind:value={search}
            placeholder="Search Events and Pieces"
            autocomplete="off"
            class="h-14 min-w-0 flex-1 bg-transparent text-base outline-none"
          />
          <Dialog.Close>
            {#snippet child({ props })}
              <Btn variant="ghost" size="icon" aria-label="Close search" {...props}>
                <X size={18} />
              </Btn>
            {/snippet}
          </Dialog.Close>
        </div>
        <p
          role="status"
          class={[
            message === '' && 'sr-only',
            groups.length === 0 ? 'p-6 text-center text-sm' : 'px-5 pt-3 text-sm',
          ]}
        >
          {message}
        </p>
        <Command.List class="min-h-0 overflow-y-auto" aria-label="Results">
          <Command.Viewport class={groups.length === 0 ? '' : 'p-2'}>
            {#each groups as group (group.name)}
              <Command.Group value={group.name}>
                <Command.GroupHeading
                  class="px-3 pt-2 pb-1 text-xs font-semibold tracking-wider text-zinc-500 uppercase"
                >
                  {group.name}
                </Command.GroupHeading>
                <Command.GroupItems>
                  {#each group.results as result (result.id)}
                    <Command.LinkItem
                      value={result.id}
                      href={result.href}
                      class="flex min-h-12 scroll-my-2 flex-col justify-center rounded-lg px-3 py-1.5 outline-none data-selected:bg-primary-100 dark:data-selected:bg-primary-500/15"
                    >
                      <span class="flex items-center gap-2 text-sm font-medium">
                        <span class="truncate">{result.name}</span>
                        {#if result.isMajor}<MajorBadge />{/if}
                      </span>
                      {#if result.detail !== ''}
                        <span class="truncate text-xs text-zinc-600 dark:text-zinc-400">
                          {result.detail}
                        </span>
                      {/if}
                    </Command.LinkItem>
                  {/each}
                </Command.GroupItems>
              </Command.Group>
            {/each}
          </Command.Viewport>
        </Command.List>
      </Command.Root>
    </Dialog.Content>
  </Dialog.Portal>
</Dialog.Root>

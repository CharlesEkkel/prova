<script lang="ts">
  // Across the top of every screen: the closest upcoming Major Performance, one tap from its Overview.
  import { ChevronRight, Star } from '@lucide/svelte';
  import { overviewLink } from '../../core/paths';
  import type { MajorBanner } from '../../core/performances';

  const { banner }: { readonly banner: MajorBanner } = $props();
</script>

<a
  href={overviewLink(banner.id)}
  data-testid="major-banner"
  class="flex min-h-11 shrink-0 items-center gap-2 bg-amber-300 px-4 py-2 text-sm text-amber-950 hover:bg-amber-200"
>
  <Star class="size-4 shrink-0 fill-current" role="img" aria-label="Major Performance" />
  <span class="min-w-0 truncate font-semibold">{banner.name}</span>
  <span class="ml-auto shrink-0">
    <span class="hidden sm:inline">{banner.day} ·</span>
    {banner.startsIn}
  </span>
  <ChevronRight class="size-4 shrink-0" aria-hidden="true" />
</a>

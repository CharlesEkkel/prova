<script lang="ts">
  // Marks a Major Performance: a star and the word, so colour is never the only cue.
  import { Star } from '@lucide/svelte';
</script>

<span
  class="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800 dark:bg-amber-400/15 dark:text-amber-300"
>
  <Star class="size-3 fill-current" aria-hidden="true" /> Major
</span>

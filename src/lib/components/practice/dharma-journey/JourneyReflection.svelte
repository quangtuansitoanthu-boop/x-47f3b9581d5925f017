<script lang="ts">
  import { formatJourneyDayLabel } from '$lib/domain/dharma-journey/types';
  import type { DharmaJourneyUi } from '$lib/i18n/dharma-journey';
  let { copy, day, title, question, deadline, now, last, locale, adminReview }: {
    copy: DharmaJourneyUi; day: number; title: string; question: string;
    deadline: number; now: number; last: boolean; locale: string; adminReview: boolean;
  } = $props();
  const seconds = $derived(Math.max(0, Math.ceil((deadline - now) / 1_000)));
  const digits = $derived([Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]);
  const formattedDate = $derived(new Intl.DateTimeFormat(locale, {
    dateStyle: 'short', timeStyle: 'short',
  }).format(deadline));
  const endDayLabel = $derived(formatJourneyDayLabel(day, locale === 'en' ? 'en' : 'vi', 'endDay'));
</script>

<article class="journey-reflection">
  <p class="journey-folio journey-folio--endday">{endDayLabel} · <span lang="vi">{title}</span></p>
  <h1>{copy.reflectTitle}</h1>
  <p class="journey-question" lang="vi">{question}</p>
  {#if !last && seconds > 0}
    <div class="journey-clock" role="timer" aria-live="off"
      aria-label={copy.timer + ' · ' + digits.map((n, i) => n + ' ' + copy.units[i]).join(' ')}>
      {#each digits as value, i (i)}
        {#if i}<span aria-hidden="true" class="journey-colon">:</span>{/if}
        <span class="journey-digit" aria-hidden="true">
          <b>{String(value).padStart(2, '0')}</b><small>{copy.units[i]}</small>
        </span>
      {/each}
    </div>
  {/if}
  <p class="journey-status" role="status">
    {#if adminReview}{copy.review}{:else if last}{copy.done}{:else if seconds > 0}{copy.readNext} {formattedDate}.{:else}{copy.ready}{/if}
  </p>
</article>

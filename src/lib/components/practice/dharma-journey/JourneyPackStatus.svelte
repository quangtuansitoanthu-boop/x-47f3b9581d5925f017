<script lang="ts">
  import { TOTAL_JOURNEY_PACKS } from '$lib/domain/dharma-journey/types';
  import type { JourneyPackDownloadPhase } from '$lib/browser/dharma-journey-packs';
  import type { DharmaJourneyUi } from '$lib/i18n/dharma-journey';

  let {
    mode,
    status,
    packNumber,
    fromChapter,
    toChapter,
    chapterNumber = 0,
    bytesDownloaded = 0,
    bytesTotal = 0,
    percent = 0,
    copy,
    onRetry,
    onBackToIndex,
  }: {
    mode: 'strip' | 'skeleton' | 'error';
    status: JourneyPackDownloadPhase;
    packNumber: number;
    fromChapter: number;
    toChapter: number;
    chapterNumber?: number;
    bytesDownloaded?: number;
    bytesTotal?: number;
    percent?: number;
    copy: DharmaJourneyUi;
    onRetry?: () => void;
    onBackToIndex?: () => void;
  } = $props();

  const rangeLabel = $derived(
    packNumber === 1 ? `${copy.day} 2` : `${copy.day} ${fromChapter}–${toChapter}`,
  );
  const packTag = $derived(`${packNumber}/${TOTAL_JOURNEY_PACKS} (${rangeLabel})`);
  const downloadedMb = $derived((Math.max(0, bytesDownloaded) / 1_048_576).toFixed(1));
  const totalMb = $derived((Math.max(0, bytesTotal) / 1_048_576).toFixed(1));
  const clampedPct = $derived(Math.max(0, Math.min(100, Math.round(percent))));
</script>

{#if mode === 'strip'}
  {#if status === 'downloading'}
    <div class="journey-pack-strip" role="status" aria-live="polite">
      <div class="journey-pack-strip-row">
        <span class="journey-pack-strip-title">{copy.packAutoDownloading} {packTag}</span>
        <span class="journey-pack-strip-size">{clampedPct}% · {downloadedMb} / {totalMb} MB</span>
      </div>
      <div class="journey-pack-bar" aria-hidden="true">
        <div class="journey-pack-bar-fill" style:width={`${clampedPct}%`}></div>
      </div>
      <span class="journey-pack-strip-hint">{copy.packAutoHint}</span>
    </div>
  {:else if status === 'error'}
    <div class="journey-pack-strip journey-pack-strip--error" role="alert">
      <div class="journey-pack-strip-row">
        <span class="journey-pack-strip-title">{copy.packErrorHeading} {packTag}</span>
        {#if onRetry}
          <button type="button" class="journey-button journey-next journey-pack-inline-btn" onclick={onRetry}>
            {copy.packRetryBtn}
          </button>
        {/if}
      </div>
    </div>
  {/if}
{:else if mode === 'skeleton'}
  <section class="journey-pack-skeleton" role="status" aria-live="polite">
    <div class="journey-pack-strip-row">
      <span class="journey-pack-strip-title">
        {copy.packOpeningTitle} {copy.day} {chapterNumber || fromChapter} · {copy.packOpeningSub} {packTag} ({totalMb} MB)…
      </span>
      <span class="journey-pack-strip-size">{clampedPct}%</span>
    </div>
    <div class="journey-pack-bar" aria-hidden="true">
      <div class="journey-pack-bar-fill" style:width={`${Math.max(12, clampedPct)}%`}></div>
    </div>
    <div class="journey-skel-art" aria-hidden="true"></div>
    <div class="journey-skel-line" aria-hidden="true"></div>
    <div class="journey-skel-line journey-skel-line--short" aria-hidden="true"></div>
    {#if onBackToIndex}
      <div class="journey-pack-actions">
        <button type="button" class="journey-button" onclick={onBackToIndex}>{copy.packReadSavedBtn}</button>
      </div>
    {/if}
  </section>
{:else if mode === 'error'}
  <section class="journey-pack-error" role="alert">
    <h2 class="journey-pack-error-title">{copy.packErrorHeading} {packTag}</h2>
    <p class="journey-pack-error-body">{copy.packErrorBody}</p>
    <div class="journey-pack-actions">
      {#if onRetry}
        <button type="button" class="journey-button journey-next" onclick={onRetry}>
          {copy.packRetryBtn} ({totalMb} MB)
        </button>
      {/if}
      {#if onBackToIndex}
        <button type="button" class="journey-button" onclick={onBackToIndex}>{copy.packReadSavedBtn}</button>
      {/if}
    </div>
  </section>
{/if}

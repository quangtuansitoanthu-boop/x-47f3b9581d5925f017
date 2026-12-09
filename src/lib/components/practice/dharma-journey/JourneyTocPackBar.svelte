<script lang="ts">
  import type { DharmaJourneyUi } from '$lib/i18n/dharma-journey';

  let {
    savedBytes,
    cleanableCount,
    cleaning = false,
    copy,
    onCleanOld,
  }: {
    savedBytes: number;
    cleanableCount: number;
    cleaning?: boolean;
    copy: DharmaJourneyUi;
    onCleanOld: () => void;
  } = $props();

  const savedMb = $derived((Math.max(0, savedBytes) / 1_048_576).toFixed(1));
</script>

<div class="journey-storage-card">
  <div class="journey-storage-meta">
    <strong>{copy.packStorageTitle} {savedMb} MB</strong>
    <span>{copy.packStorageMeta}</span>
  </div>
  {#if cleanableCount > 0}
    <button type="button" class="journey-button" disabled={cleaning} onclick={onCleanOld}>
      {cleaning ? copy.packCleaningBtn : copy.packCleanOldBtn}
    </button>
  {/if}
</div>

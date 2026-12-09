<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import {
    createJourneySceneAudioController, deleteJourneyChapterAudio, downloadJourneyChapterAudio,
    isJourneyChapterCached, readJourneyAudioPrefs, writeJourneyAudioAutoPlay, writeJourneyAudioBgm,
    writeJourneyAudioSpeed, type JourneyAudioSnapshot,
  } from '$lib/browser/dharma-journey-audio';
  import { getBrowserStorage } from '$lib/browser/storage-contract';
  import {
    DHARMA_JOURNEY_AUDIO_SPEEDS, estimateJourneyChapterAudioBytes, formatAudioClock, type JourneyAudioSpeed,
  } from '$lib/domain/dharma-journey/audio-script';
  import type { JourneyScene } from '$lib/domain/dharma-journey/content';
  import type { DharmaJourneyUi } from '$lib/i18n/dharma-journey';

  let { scene = undefined, sceneId = undefined, chapterNumber = 0, chapterScenes = [], nextSceneId = null, packManaged = false, onlineOnly = false, audioReadyTick = 0, copy }: {
    scene?: JourneyScene; sceneId?: string; chapterNumber?: number; chapterScenes?: readonly JourneyScene[];
    nextSceneId?: string | null; packManaged?: boolean; onlineOnly?: boolean; audioReadyTick?: number; copy: DharmaJourneyUi;
  } = $props();

  let expanded = $state(false);
  let autoPlay = $state(true);
  let bgmEnabled = $state(true);
  let speed = $state<JourneyAudioSpeed>(1);
  let snap = $state<JourneyAudioSnapshot>({ status: 'idle', currentSec: 0, durationSec: 0, fromCache: false, offlineError: false });
  let chapterCached = $state(false);
  let downloading = $state(false);
  let downloadCompleted = $state(0);
  let downloadPercent = $state(0);
  let downloadError = $state('');

  const activeSceneId = $derived(sceneId ?? scene?.id ?? '');
  const hasChapterDownload = $derived(!packManaged && !onlineOnly && chapterNumber > 0 && chapterScenes.length > 0);
  const chapterSceneIds = $derived(chapterScenes.map((item) => item.id));
  const chapterSizeLabel = $derived((estimateJourneyChapterAudioBytes(chapterScenes) / (1024 * 1024)).toFixed(1));
  const progressPct = $derived(snap.durationSec > 0 ? Math.min(100, Math.round((snap.currentSec / snap.durationSec) * 100)) : 0);
  const speedText = $derived(`${speed.toFixed(speed === 1.15 || speed === 1.25 ? 2 : 1)}×`);
  const timeText = $derived(
    snap.status === 'error' ? copy.retry
      : snap.status === 'ended' && snap.durationSec > 0 ? formatAudioClock(snap.durationSec)
        : snap.durationSec > 0 ? `${formatAudioClock(snap.currentSec)} / ${formatAudioClock(snap.durationSec)}`
          : snap.status === 'loading' ? '--:--' : '00:00',
  );
  const compactLabel = $derived.by(() => {
    if (downloading) return `${copy.audioDownloadingShort} (${downloadPercent}%)`;
    if (snap.status === 'ended') return copy.audioEndedShort;
    if (snap.status === 'error') return snap.offlineError ? copy.audioOfflineShort : copy.audioUnavailableShort;
    if (snap.status === 'loading') return copy.audioLoading;
    if (snap.status === 'playing') return snap.fromCache ? copy.audioReadingOffline : copy.audioReading;
    if (snap.status === 'paused' && snap.currentSec > 0) return copy.audioPaused;
    return copy.audioReadyToPlay;
  });

  let controller: ReturnType<typeof createJourneySceneAudioController> | null = null;
  let downloadAbort: AbortController | null = null;
  let disposed = false;
  let userPaused = false;
  function handleTogglePlay() { userPaused = snap.status === 'playing'; controller?.togglePlay(); }
  $effect(() => {
    const readyTick = audioReadyTick;
    if (!readyTick || disposed || !controller || !autoPlay || userPaused) return;
    const status = untrack(() => snap.status);
    if (status === 'idle' || status === 'error' || (status === 'paused' && untrack(() => snap.currentSec) === 0)) controller.retry();
  });
  function cycleSpeed() {
    const next = DHARMA_JOURNEY_AUDIO_SPEEDS[(DHARMA_JOURNEY_AUDIO_SPEEDS.indexOf(speed) + 1) % DHARMA_JOURNEY_AUDIO_SPEEDS.length];
    speed = next; controller?.setSpeed(next); writeJourneyAudioSpeed(getBrowserStorage(), next);
  }
  function toggleAutoPlay() { autoPlay = !autoPlay; controller?.setAutoPlay(autoPlay); writeJourneyAudioAutoPlay(getBrowserStorage(), autoPlay); }
  function toggleBgm() { bgmEnabled = !bgmEnabled; controller?.setBgmEnabled(bgmEnabled); writeJourneyAudioBgm(getBrowserStorage(), bgmEnabled); }
  async function startChapterDownload() {
    if (downloading) return;
    downloading = true; downloadError = ''; downloadCompleted = 0; downloadPercent = 0;
    downloadAbort = new AbortController();
    try {
      await downloadJourneyChapterAudio(chapterSceneIds, downloadAbort.signal, (info) => {
        if (!disposed) { downloadCompleted = info.completed; downloadPercent = info.percent; }
      });
      if (!disposed) chapterCached = true;
    } catch (err) {
      if (!disposed && !(err instanceof DOMException && err.name === 'AbortError')) downloadError = copy.audioDownloadFailed;
    } finally {
      if (!disposed) { downloading = false; downloadAbort = null; }
    }
  }
  async function removeChapterDownload() {
    await deleteJourneyChapterAudio(chapterSceneIds);
    if (!disposed) { chapterCached = false; snap = { ...snap, fromCache: false }; }
  }

  onMount(() => {
    disposed = false;
    const prefs = readJourneyAudioPrefs(getBrowserStorage());
    autoPlay = prefs.autoPlay; speed = prefs.speed; bgmEnabled = prefs.bgmEnabled;
    if (hasChapterDownload) void isJourneyChapterCached(chapterSceneIds).then((cached) => { if (!disposed) chapterCached = cached; });
    controller = createJourneySceneAudioController({
      sceneId: activeSceneId, title: scene?.title, nextSceneId, initialSpeed: speed, autoPlay, initialBgmEnabled: bgmEnabled, onlineOnly,
      onChange: (next) => { if (!disposed) snap = next; },
    });
    return () => { disposed = true; downloadAbort?.abort(); controller?.dispose(); controller = null; };
  });
</script>

<section class="journey-audio-bar" data-expanded={expanded ? 'true' : 'false'} aria-label={copy.audioRegionLabel}>
  <div class="journey-audio-compact-row">
    <button type="button" class="journey-audio-hit" onclick={handleTogglePlay}
      aria-label={snap.status === 'playing' ? copy.audioPause : snap.status === 'ended' ? copy.audioReplay : copy.audioPlay}>
      <span class="journey-audio-play-dot" aria-hidden="true">
        {#if snap.status === 'playing'}
          <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="4" width="4.5" height="16" rx="1.5" /><rect x="13.5" y="4" width="4.5" height="16" rx="1.5" /></svg>
        {:else if snap.status === 'ended'}
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 3-6.7L3 8" /><path d="M3 3v5h5" /></svg>
        {:else}
          <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor"><path d="M7.5 4.8c0-1 1.1-1.6 2-1.1l10.8 7.2c.8.5.8 1.7 0 2.2L9.5 20.3c-.9.5-2-.1-2-1.1V4.8z" /></svg>
        {/if}
      </span>
    </button>

    <button type="button" class="journey-audio-center-btn" aria-expanded={expanded} onclick={() => { expanded = !expanded; }}>
      <span class="journey-audio-line">
        <span class="journey-audio-label" class:journey-audio-label--error={snap.status === 'error'}>
          {#if snap.status === 'playing' && !downloading}<span class="journey-audio-wave" aria-hidden="true"><i></i><i></i><i></i></span>{/if}
          <span>{compactLabel}</span>
        </span>
        <span class="journey-audio-time">{timeText}</span>
      </span>
      {#if !expanded}
        <span class="journey-audio-mini-track" aria-hidden="true"><span class="journey-audio-mini-fill" style:width={`${progressPct}%`}></span></span>
      {/if}
    </button>

    <button type="button" class="journey-audio-hit" aria-pressed={bgmEnabled}
      aria-label={bgmEnabled ? copy.audioBgmMute : copy.audioBgmUnmute} onclick={toggleBgm}>
      <span class="journey-audio-bgm-pill" data-active={bgmEnabled ? 'true' : 'false'} aria-hidden="true">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
          <path d="M9 18V5l12-2v13" /><circle cx="6" cy="18" r="3" /><circle cx="18" cy="16" r="3" />
          {#if !bgmEnabled}<line x1="3" y1="3" x2="21" y2="21" />{/if}
        </svg>
      </span>
    </button>

    <button type="button" class="journey-audio-hit" aria-expanded={expanded}
      aria-label={expanded ? copy.audioCollapse : copy.audioExpand} onclick={() => { expanded = !expanded; }}>
      <span class="journey-audio-chevron-pill" aria-hidden="true">
        <svg class="journey-audio-chevron-icon" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6" /></svg>
      </span>
    </button>
  </div>

  <div class="journey-audio-drawer" hidden={!expanded}>
    <div class="journey-audio-scrub-row">
      <button type="button" class="journey-audio-step-btn" disabled={snap.status === 'error'} aria-label={copy.audioBack10} onclick={() => controller?.seek(snap.currentSec - 10)}>-10s</button>
      <input type="range" class="journey-audio-range" min="0" max={snap.durationSec || 100} value={snap.currentSec}
        disabled={snap.status === 'error' || !snap.durationSec} aria-label={copy.audioSeekLabel}
        style:--pct={`${progressPct}%`} oninput={(e) => controller?.seek(Number(e.currentTarget.value))} />
      <button type="button" class="journey-audio-step-btn" disabled={snap.status === 'error'} aria-label={copy.audioForward10} onclick={() => controller?.seek(snap.currentSec + 10)}>+10s</button>
    </div>

    {#if snap.status === 'ended'}
      <p class="journey-audio-notice journey-audio-notice--ended" role="status">{copy.audioEndedNotice}</p>
    {:else if snap.status === 'error'}
      <div class="journey-audio-notice journey-audio-notice--error" role="alert">
        <span>{snap.offlineError ? copy.audioOfflineNotice : copy.audioUnavailableNotice}</span>
        <button type="button" class="journey-audio-drawer-btn" onclick={() => controller?.retry()}>{copy.retry}</button>
      </div>
    {/if}

    <div class="journey-audio-controls-grid">
      <button type="button" class="journey-audio-drawer-btn" onclick={cycleSpeed}>{copy.audioSpeedPrefix} {speedText}</button>
      <button type="button" class="journey-audio-drawer-btn" aria-pressed={autoPlay} onclick={toggleAutoPlay}>
        <span class="journey-audio-dot" aria-hidden="true"></span><span>{autoPlay ? copy.audioAutoPlayOn : copy.audioAutoPlayOff}</span>
      </button>
      <button type="button" class="journey-audio-drawer-btn journey-audio-bgm-drawer-btn" aria-pressed={bgmEnabled} onclick={toggleBgm}>
        <span class="journey-audio-dot" aria-hidden="true"></span><span>{bgmEnabled ? copy.audioBgmOn : copy.audioBgmOff}</span>
      </button>
    </div>

    {#if hasChapterDownload}
      {#if downloading}
        <div class="journey-audio-offline-box" role="status">
          <div class="journey-audio-dl-meta">
            <span>{copy.audioDownloadingChapter} {chapterNumber}… {downloadCompleted}/{chapterSceneIds.length} {copy.audioScenesUnit} ({downloadPercent}%)</span>
            <span class="journey-audio-mini-track"><span class="journey-audio-mini-fill" style:width={`${downloadPercent}%`}></span></span>
          </div>
          <button type="button" class="journey-audio-drawer-btn" onclick={() => { downloadAbort?.abort(); downloadAbort = null; downloading = false; }}>{copy.audioCancelDownload}</button>
        </div>
      {:else if chapterCached}
        <div class="journey-audio-offline-box">
          <span class="journey-audio-saved-text">✓ {copy.audioSavedChapter} {chapterNumber} ({chapterSizeLabel} MB)</span>
          <button type="button" class="journey-audio-drawer-btn" onclick={() => void removeChapterDownload()}>{copy.audioDeleteChapter}</button>
        </div>
      {:else}
        <button type="button" class="journey-audio-drawer-btn journey-audio-dl-btn" onclick={() => void startChapterDownload()}>
          ⬇ {copy.audioDownloadChapter} {chapterNumber} (~{chapterSizeLabel} MB)
        </button>
      {/if}
      {#if downloadError}<p class="journey-audio-notice journey-audio-notice--error" role="alert">{downloadError}</p>{/if}
    {/if}
  </div>
</section>

<script lang="ts">
  import { onMount, tick, untrack } from 'svelte';
  import { goto, pushState, replaceState } from '$app/navigation';
  import { page } from '$app/state';
  import { canNavigateBack } from '$lib/browser/native-back-button';
  import { addAppActiveListener } from '$lib/browser/native-app-lifecycle';
  import { getBrowserStorage } from '$lib/browser/storage-contract';
  import { markDharmaJourneyVisited } from '$lib/browser/dharma-journey-intro';
  import { createJourneyStorage } from '$lib/browser/dharma-journey-storage';
  import { pullDharmaJourneyProgress, pushDharmaJourneyProgress } from '$lib/browser/dharma-journey-sync';
  import {
    ensureJourneyChapterOnline,
    ensureJourneyChapterPack,
    getCachedJourneyPackNumbers,
    journeyOnlineArtUrl,
    resolveJourneySceneArtUrls,
    type JourneyPackStatusEvent,
  } from '$lib/browser/dharma-journey-packs';
  import { fallbackReaderMedia } from '$lib/browser/public-media-fallback';
  import {
    bundledChapter1,
    getJourneyPackDescriptor,
    journeyClientDayOf,
    journeyClientOrder,
    journeySkeleton,
  } from '$lib/domain/dharma-journey/client-catalog';
  import { formatJourneyDayLabel, getPackNumberForChapter, type JourneyLesson } from '$lib/domain/dharma-journey/types';
  import {
    DAY_MS,
    chapterSyncFingerprint,
    journeyAccess,
    journeyCompletion,
    journeyContents as indexId,
    journeyEntry,
    journeyWelcome,
    serializeJourneyProgress,
    type JourneyProgress,
  } from '$lib/domain/dharma-journey/progress';
  import { dharmaJourneyUi } from '$lib/i18n/dharma-journey';
  import JourneyAudioBar from './JourneyAudioBar.svelte';
  import JourneyCompletionFireworks from './JourneyCompletionFireworks.svelte';
  import JourneyPackStatus from './JourneyPackStatus.svelte';
  import JourneyReflection from './JourneyReflection.svelte';
  import JourneySceneReading from './JourneySceneReading.svelte';

  let { principal, language, adminReview, onlineOnly = false }: { principal: string | null; language: 'vi' | 'en'; adminReview: boolean; onlineOnly?: boolean } = $props();
  const copy = $derived(dharmaJourneyUi[language]);
  const firstScene = journeyClientOrder[0];
  const lastDayKey = journeySkeleton[journeySkeleton.length - 1]?.key ?? '';
  let storage = $state.raw<ReturnType<typeof createJourneyStorage> | null>(null);
  let progress = $state.raw<JourneyProgress | null>(null);
  let access = $state.raw<ReturnType<typeof journeyAccess> | null>(null);
  let view = $state('');
  let failed = $state(false);
  let visible = $state(false);
  let now = $state(0);
  let panel: HTMLElement;

  let loadedLessons = $state.raw<Record<number, JourneyLesson>>({ 0: bundledChapter1 });
  let cachedPacks = $state.raw<Set<number>>(new Set());
  let packStatus = $state<JourneyPackStatusEvent | null>(null);
  let sceneArtUrls = $state.raw<ReadonlyMap<string, string>>(new Map());
  let onlineError = $state(false);
  let packRetryNonce = $state(0);
  let sceneArtRevision = $state(0);

  const position = $derived(journeyClientOrder.indexOf(view));
  const dayNumber = $derived(
    view === journeyCompletion
      ? journeySkeleton.length - 1
      : (journeyClientDayOf.get(view === indexId ? access?.resumeId ?? '' : view) ?? 0),
  );
  const skeletonDay = $derived(journeySkeleton[dayNumber]);
  const lesson = $derived(loadedLessons[dayNumber] ?? null);
  const sceneNumber = $derived(skeletonDay.scenes.findIndex((item) => item.id === view));
  const scene = $derived(sceneNumber >= 0 ? (lesson?.scenes[sceneNumber] ?? null) : null);
  const previous = $derived(
    view === journeyCompletion ? lastDayKey : position === 0 ? journeyWelcome : journeyClientOrder[position - 1],
  );
  const next = $derived(view === lastDayKey ? journeyCompletion : journeyClientOrder[position + 1]);
  const canAdvance = $derived(
    view === lastDayKey
      ? Boolean(access?.completionAvailable)
      : Boolean(next && position >= 0 && (view !== skeletonDay.key || access?.available.has(next))),
  );
  const waitingUntil = $derived.by(() => {
    if (!access || access.openDay < 0 || access.openDay >= journeySkeleton.length - 1) return 0;
    const at = progress?.completedAt[journeySkeleton[access.openDay].key];
    return at === undefined ? 0 : at + DAY_MS;
  });

  const activePackNumber = $derived(getPackNumberForChapter(dayNumber + 1));
  const activePackDescriptor = $derived(getJourneyPackDescriptor(activePackNumber));
  const activePackStatus = $derived(packStatus && activePackDescriptor && packStatus.packNumber === activePackDescriptor.pack ? packStatus : null);
  const isPackReady = $derived(packStatus?.status === 'ready');
  let pinnedSceneId = '';
  let pinnedUrls = new Map<string, string>();
  let pinnedRevokers: Array<() => void> = [];

  function clearPinnedSceneArt() {
    for (const revoke of pinnedRevokers) {
      try { revoke(); } catch {}
    }
    pinnedRevokers = [];
    pinnedUrls = new Map();
    pinnedSceneId = '';
  }

  function mergeLoadedLessons(lessons: JourneyLesson[]) {
    let changed = false;
    const nextMap: Record<number, JourneyLesson> = { ...loadedLessons };
    for (const item of lessons) {
      const idx = journeySkeleton.findIndex((d) => d.key === item.key);
      if (idx >= 0 && nextMap[idx]?.key !== item.key) {
        nextMap[idx] = item;
        changed = true;
      }
    }
    if (changed) loadedLessons = nextMap;
  }

  function refreshCachedPacks() {
    void getCachedJourneyPackNumbers().then((set) => { cachedPacks = set; });
  }

  function accept(result: JourneyProgress, time: number) {
    progress = result;
    access = journeyAccess(journeySkeleton, result, time, adminReview);
    now = time;
    failed = false;
  }

  function display(id: string) {
    const moved = Boolean(view && view !== id);
    view = id;
    if (moved) void tick().then(() => {
      if (panel?.isConnected && view === id) {
        panel.focus({ preventScroll: true });
        window.scrollTo(0, 0);
      }
    });
  }

  function route(id: string, replace = false) {
    (replace ? replaceState : pushState)('#' + id, { ...page.state, dharmaJourney: { principal, view: id, adminReview } });
    display(id);
  }

  function restore(record = page.state.dharmaJourney) {
    if (!storage) return;
    try {
      const time = Date.now();
      const result = storage.read(time);
      const allowed = journeyAccess(journeySkeleton, result, time, adminReview);
      const sameReader = record?.principal === principal && Boolean(record.adminReview) === adminReview;
      const requested = record ? (sameReader ? record.view : '') : location.hash.slice(1);
      const id = journeyEntry(requested, allowed, result.started, firstScene);
      accept(result.started && allowed.available.has(id) && result.place !== id ? storage.visit(id, time) : result, time);
      if (record?.view !== id || !sameReader) route(id, true);
      else display(id);
    } catch { failed = true; }
  }

  function refresh() {
    if (!storage) return;
    try {
      const time = Date.now();
      accept(storage.read(time), time);
      if (
        !view ||
        (view !== indexId &&
          view !== journeyWelcome &&
          (view === journeyCompletion ? !access?.completionAvailable : !access?.available.has(view)))
      ) {
        restore();
      }
    } catch { failed = true; }
  }

  function select(id: string) {
    if (!storage || !id || id === view) return;
    if (id === indexId || id === journeyWelcome) { route(id); return; }
    if (id === journeyCompletion) {
      if (access?.completionAvailable) route(journeyCompletion);
      return;
    }
    try {
      const time = Date.now();
      if (id === firstScene && view !== journeyWelcome && view !== indexId && !storage.read(time).started) {
        route(journeyWelcome);
        return;
      }
      accept(storage.visit(id, time), time);
      if (access?.available.has(id)) route(id);
    } catch { failed = true; }
  }

  function advance() {
    if (!storage || !canAdvance) return;
    if (view === lastDayKey && access?.completionAvailable) {
      route(journeyCompletion);
      return;
    }
    try {
      const time = Date.now();
      const beforeFingerprint = chapterSyncFingerprint(storage.read(time));
      const result = storage.advance(view, time);
      accept(result, time);
      if (principal && !adminReview && chapterSyncFingerprint(result) !== beforeFingerprint) {
        void pushDharmaJourneyProgress(serializeJourneyProgress(result));
      }
      if (result.place === next) route(next);
    } catch { failed = true; }
  }

  function back() {
    if (canNavigateBack()) window.history.back();
    else if (view === journeyCompletion) route(lastDayKey, true);
    else if (view === firstScene) route(journeyWelcome, true);
    else if (view === indexId && access) route(journeyEntry('', access, progress?.started ?? false, firstScene), true);
    else void goto('/tu-tap');
  }

  onMount(() => {
    const browserStorage = getBrowserStorage();
    markDharmaJourneyVisited(browserStorage);
    const owner = createJourneyStorage(browserStorage, principal, journeySkeleton, adminReview);
    let active = true;
    void tick().then(() => { if (active) storage = owner; });
    if (!onlineOnly) refreshCachedPacks();
    const foreground = () => { visible = !document.hidden; if (visible) refresh(); };
    const changed = (event: StorageEvent) => { if (owner.matchesStorageKey(event.key)) refresh(); };
    const onOnline = () => { if (packStatus?.status === 'error' || onlineError) packRetryNonce += 1; };
    foreground();
    const syncAbort = new AbortController();
    if (principal && !adminReview) {
      void pullDharmaJourneyProgress(syncAbort.signal).then((remote) => {
        if (!active || !remote) return;
        const time = Date.now();
        const { progress: merged, localChanged } = owner.mergeRemote(remote, time);
        if (localChanged) accept(merged, time);
        const localHasChapters = merged.openedDays.size > 0 || Object.keys(merged.completedAt).length > 0;
        if (localHasChapters && chapterSyncFingerprint(merged) !== chapterSyncFingerprint(remote)) {
          void pushDharmaJourneyProgress(serializeJourneyProgress(merged));
        }
      });
    }
    const stopNative = addAppActiveListener(foreground);
    document.addEventListener('visibilitychange', foreground);
    window.addEventListener('pageshow', foreground);
    window.addEventListener('storage', changed);
    window.addEventListener('online', onOnline);
    return () => {
      active = false;
      syncAbort.abort();
      clearPinnedSceneArt();
      owner.dispose();
      stopNative();
      document.removeEventListener('visibilitychange', foreground);
      window.removeEventListener('pageshow', foreground);
      window.removeEventListener('storage', changed);
      window.removeEventListener('online', onOnline);
    };
  });

  $effect(() => {
    const record = page.state.dharmaJourney;
    if (storage) untrack(() => {
      if (progress && record?.principal === principal && Boolean(record.adminReview) === adminReview && record.view === view) return;
      restore(record);
    });
  });

  $effect(() => {
    document.dispatchEvent(new CustomEvent('qts:practice-header', {
      detail: { active: true, owner: 'dharma-journey', backLabel: copy.back, title: copy.title, onBack: back },
    }));
    return () => document.dispatchEvent(new CustomEvent('qts:practice-header', {
      detail: { active: false, owner: 'dharma-journey' },
    }));
  });

  // Tự động tải gói 2 chương (Nhịp 1 mở cảnh tức thì + Nhịp 2 tải ngầm trọn gói) khi vào chương >= 2 hoặc Đoạn kết
  $effect(() => {
    const currentView = view;
    const retryTick = packRetryNonce;
    void retryTick;
    if (!currentView || currentView === journeyWelcome || currentView === indexId) {
      packStatus = null;
      return;
    }
    const targetChapter = currentView === journeyCompletion ? 70 : dayNumber + 1;
    if (targetChapter <= 1) {
      packStatus = null;
      return;
    }
    const targetSceneId = currentView === journeyCompletion
      ? journeyCompletion
      : (sceneNumber >= 0 ? currentView : null);

    let active = true;
    const controller = new AbortController();
    if (onlineOnly) {
      packStatus = null;
      onlineError = false;
      void ensureJourneyChapterOnline(targetChapter, targetSceneId, {
        signal: controller.signal,
        onSceneReady: (lessons) => {
          if (!active) return;
          mergeLoadedLessons(lessons);
        },
        onSceneAssetsReady: () => {
          if (!active) return;
          sceneArtRevision += 1;
        },
      }).then(({ lessons }) => {
        if (!active) return;
        mergeLoadedLessons(lessons);
      }).catch(() => {
        if (!active || controller.signal.aborted) return;
        onlineError = true;
      });
      return () => {
        active = false;
        controller.abort();
      };
    }

    const descriptor = getJourneyPackDescriptor(getPackNumberForChapter(targetChapter));
    if (descriptor && untrack(() => !cachedPacks.has(descriptor.pack))) {
      packStatus = {
        status: 'downloading',
        packNumber: descriptor.pack,
        fromChapter: descriptor.fromChapter,
        toChapter: descriptor.toChapter,
        bytesDownloaded: 0,
        bytesTotal: descriptor.bytes,
        percent: 0,
      };
    }

    void ensureJourneyChapterPack(targetChapter, targetSceneId, {
      signal: controller.signal,
      onSceneReady: (lessons) => {
        if (!active) return;
        mergeLoadedLessons(lessons);
      },
      onSceneAssetsReady: () => {
        if (!active) return;
        sceneArtRevision += 1;
      },
      onStatus: (event) => {
        if (!active) return;
        packStatus = event;
        if (event.status === 'ready') {
          sceneArtRevision += 1;
          refreshCachedPacks();
        }
      },
    }).then(({ lessons }) => {
      if (!active) return;
      mergeLoadedLessons(lessons);
      refreshCachedPacks();
    }).catch(() => {
      if (!active || controller.signal.aborted) return;
      if (descriptor) {
        const prev = untrack(() => packStatus);
        packStatus = {
          status: 'error',
          packNumber: descriptor.pack,
          fromChapter: descriptor.fromChapter,
          toChapter: descriptor.toChapter,
          bytesDownloaded: prev?.bytesDownloaded ?? 0,
          bytesTotal: descriptor.bytes,
          percent: prev?.percent ?? 0,
          offlineError: typeof navigator !== 'undefined' && navigator.onLine === false,
        };
      }
    });

    return () => {
      active = false;
      controller.abort();
    };
  });

  // Giữ ổn định blob URL theo từng cảnh: không thu hồi/tạo lại khi gói đang tải ngầm
  $effect(() => {
    const currentSceneId = scene?.id ?? '';
    const readyNow = isPackReady;
    const artRev = sceneArtRevision;
    void readyNow;
    void artRev;
    const currentScene = untrack(() => scene);
    if (!currentSceneId || !currentScene) {
      if (pinnedSceneId) {
        clearPinnedSceneArt();
        sceneArtUrls = new Map();
      }
      return;
    }
    if (currentSceneId !== pinnedSceneId) {
      clearPinnedSceneArt();
      pinnedSceneId = currentSceneId;
      sceneArtUrls = new Map();
    }
    const requiredPaths = [
      currentScene.image,
      ...currentScene.blocks.filter((b) => b.kind === 'picture' && b.image).map((b) => b.image!),
    ];
    if (requiredPaths.every((p) => pinnedUrls.has(p))) return;

    let cancelled = false;
    void resolveJourneySceneArtUrls(currentScene, { onlineOnly }).then((resolved) => {
      if (cancelled || pinnedSceneId !== currentSceneId) {
        resolved.revoke();
        return;
      }
      let added = false;
      for (const [k, v] of resolved.urls.entries()) {
        if (!pinnedUrls.has(k)) {
          pinnedUrls.set(k, v);
          added = true;
        }
      }
      if (added) {
        pinnedRevokers.push(resolved.revoke);
        sceneArtUrls = new Map(pinnedUrls);
      } else {
        resolved.revoke();
      }
    });
    return () => {
      cancelled = true;
    };
  });

  $effect(() => {
    const deadline = waitingUntil;
    const countdown = view === skeletonDay.key && dayNumber === access?.openDay;
    if (!visible || !deadline || failed) return;
    let timer: ReturnType<typeof setTimeout>;
    function sample() {
      const time = Date.now();
      const remaining = deadline - time;
      if (remaining <= 0) { refresh(); return; }
      now = time;
      timer = setTimeout(sample, countdown ? (remaining - 1) % 1000 + 1 : Math.min(remaining, 2_147_483_647));
    }
    untrack(sample);
    return () => clearTimeout(timer);
  });
</script>

<section class="journey-reader" bind:this={panel} tabindex="-1" data-view={view} aria-label={copy.title}>
  {#if failed}
    <section class="journey-pack-error" role="alert">
      <p class="journey-pack-error-body">{copy.error}</p>
      <div class="journey-pack-actions">
        <button type="button" class="journey-button journey-next" onclick={() => restore()}>{copy.retry}</button>
      </div>
    </section>
  {:else if !access || !view}
    <p role="status">{copy.loading}</p>
  {:else if view === journeyWelcome}
    <article class="journey-opening">
      {#if bundledChapter1.opening}
        <JourneyAudioBar sceneId={journeyWelcome} nextSceneId={firstScene} packManaged={true} {onlineOnly} {copy} />
        <p lang="vi">{bundledChapter1.opening.introduction}</p>
        <p lang="vi"><em>{bundledChapter1.opening.invitation}</em></p>
      {/if}
      <div class="journey-opening-actions">
        <button type="button" class="journey-button" onclick={() => select(indexId)}>{copy.index}</button>
        <button
          type="button"
          class="journey-button journey-next"
          onclick={() => select(progress?.started && access?.resumeId ? access.resumeId : firstScene)}
        >
          {progress?.started ? copy.continueJourney : copy.start}
        </button>
      </div>
    </article>
  {:else if view === indexId}
    <section class="journey-index">
      <h1>{copy.index}</h1>
      <p>{copy.chronology}</p>
      <button
        type="button"
        class="journey-index-special journey-index-special--welcome"
        onclick={() => select(journeyWelcome)}
        aria-current={!progress?.started ? 'step' : undefined}
      >
        <span>🪷 {copy.tocWelcomeTitle}</span>
        <span class="journey-index-arrow" aria-hidden="true">→</span>
      </button>
      {#each journeySkeleton as day, i (day.key)}
        {@const dayPack = getPackNumberForChapter(i + 1)}
        {@const dayPackSaved = i === 0 || cachedPacks.has(dayPack)}
        <details open={i === dayNumber}>
          <summary>{formatJourneyDayLabel(i + 1, language, 'day')} · <span lang="vi">{day.title}</span>
            {#if !onlineOnly}
              {#if i === 0}
                <small class="journey-toc-pill journey-toc-pill--bundled">{copy.packBadgeBundled}</small>
              {:else if dayPackSaved}
                <small class="journey-toc-pill journey-toc-pill--saved">{copy.packBadgeSaved}</small>
              {:else if i > access.openDay}
                <small>{copy.locked}</small>
              {:else}
                <small class="journey-toc-pill">{copy.packBadgeAuto}</small>
              {/if}
            {:else if i > access.openDay}
              <small>{copy.locked}</small>
            {/if}
          </summary>
          <ol>
            {#each day.scenes as item (item.id)}
              <li><button type="button" disabled={!access.available.has(item.id)} onclick={() => select(item.id)}
                aria-current={access.resumeId === item.id ? 'step' : undefined} lang="vi">{item.title}</button></li>
            {/each}
            <li><button type="button" disabled={!access.available.has(day.key)} onclick={() => select(day.key)}>{copy.reflection}</button></li>
          </ol>
        </details>
      {/each}
      <button
        type="button"
        class="journey-index-special journey-index-special--completion"
        disabled={!access.completionAvailable}
        onclick={() => select(journeyCompletion)}
      >
        <span>🪷 {copy.tocCompletionTitle}</span>
        {#if !access.completionAvailable}
          <small>{copy.locked}</small>
        {:else}
          <span class="journey-index-arrow" aria-hidden="true">→</span>
        {/if}
      </button>
    </section>
  {:else}
    {#key view}
      {#if view === journeyCompletion}
        <article class="journey-completion-screen" aria-label={copy.completionTitle} use:fallbackReaderMedia>
          <JourneyCompletionFireworks />
          <span class="journey-completion-badge">{copy.completionBadge}</span>
          <h1>{copy.completionTitle}</h1>
          <div class="journey-title-rule" aria-hidden="true"></div>
          <JourneyAudioBar sceneId={journeyCompletion} nextSceneId={null} packManaged={true} {onlineOnly} audioReadyTick={sceneArtRevision} {copy} />
          {#if !onlineOnly && activePackStatus && activePackStatus.status !== 'ready'}
            <JourneyPackStatus
              mode="strip"
              status={activePackStatus.status}
              packNumber={activePackStatus.packNumber}
              fromChapter={activePackStatus.fromChapter}
              toChapter={activePackStatus.toChapter}
              bytesDownloaded={activePackStatus.bytesDownloaded}
              bytesTotal={activePackStatus.bytesTotal}
              percent={activePackStatus.percent}
              {copy}
              onRetry={() => { packRetryNonce += 1; }}
            />
          {/if}
          <figure class="journey-completion-art">
            <img
              src={onlineOnly ? journeyOnlineArtUrl(copy.completionImage) : copy.completionImage}
              alt={copy.completionImageAlt}
              width="720"
              height="1080"
              loading="eager"
              decoding="async"
            />
            <figcaption>{copy.completionImageCaption}</figcaption>
          </figure>
          <p>{copy.completionJourneyNote}</p>
          <p>{copy.completionPracticeNote}</p>
          <p>{copy.completionBlessing}</p>
          <p class="journey-completion-signature">{copy.completionSignature}</p>
        </article>
      {:else if sceneNumber >= 0 && !scene}
        {#if onlineOnly}
          {#if onlineError}
            <section class="journey-pack-error" role="alert">
              <p class="journey-pack-error-body">{copy.error}</p>
              <div class="journey-pack-actions">
                <button type="button" class="journey-button journey-next" onclick={() => { packRetryNonce += 1; }}>{copy.retry}</button>
                <button type="button" class="journey-button" onclick={() => select(indexId)}>{copy.packReadSavedBtn}</button>
              </div>
            </section>
          {:else}
            <p role="status">{copy.loading}</p>
          {/if}
        {:else if activePackDescriptor}
          <JourneyPackStatus
            mode={activePackStatus?.status === 'error' ? 'error' : 'skeleton'}
            status={activePackStatus?.status ?? 'downloading'}
            packNumber={activePackDescriptor.pack}
            fromChapter={activePackDescriptor.fromChapter}
            toChapter={activePackDescriptor.toChapter}
            chapterNumber={dayNumber + 1}
            bytesDownloaded={activePackStatus?.bytesDownloaded ?? 0}
            bytesTotal={activePackDescriptor.bytes}
            percent={activePackStatus?.percent ?? 0}
            {copy}
            onRetry={() => { packRetryNonce += 1; }}
            onBackToIndex={() => select(indexId)}
          />
        {:else}
          <p role="status">{copy.loading}</p>
        {/if}
      {:else if scene && lesson}
        {#snippet activePackStrip()}
          {#if !onlineOnly && activePackStatus && activePackStatus.status !== 'ready'}
            <JourneyPackStatus
              mode="strip"
              status={activePackStatus.status}
              packNumber={activePackStatus.packNumber}
              fromChapter={activePackStatus.fromChapter}
              toChapter={activePackStatus.toChapter}
              bytesDownloaded={activePackStatus.bytesDownloaded}
              bytesTotal={activePackStatus.bytesTotal}
              percent={activePackStatus.percent}
              {copy}
              onRetry={() => { packRetryNonce += 1; }}
            />
          {/if}
        {/snippet}
        <JourneySceneReading
          {scene}
          {copy}
          dayLabel={formatJourneyDayLabel(dayNumber + 1, language, 'day')}
          dayTitle={lesson.title}
          sceneProgress={copy.scene + ' ' + (sceneNumber + 1) + '/' + lesson.scenes.length}
          chapterNumber={dayNumber + 1}
          chapterScenes={lesson.scenes}
          nextSceneId={lesson.scenes[sceneNumber + 1]?.id ?? null}
          artUrls={sceneArtUrls}
          packManaged={true}
          {onlineOnly}
          audioReadyTick={sceneArtRevision}
          packStrip={activePackStrip}
        />
      {:else}
        <JourneyReflection {copy} {adminReview} day={dayNumber + 1} title={skeletonDay.title} question={skeletonDay.question} {now}
          deadline={dayNumber === access.openDay ? waitingUntil : 0} last={dayNumber === journeySkeleton.length - 1} locale={language} />
      {/if}
    {/key}
    <nav class="journey-nav" aria-label={copy.title}>
      <button type="button" class="journey-button" disabled={!previous || (previous !== journeyWelcome && !access.available.has(previous))} onclick={() => select(previous)}>{copy.previous}</button>
      <button type="button" class="journey-button" onclick={() => select(indexId)}>{copy.index}</button>
      <button type="button" class="journey-button journey-next" disabled={!canAdvance} onclick={advance}>{copy.next}</button>
    </nav>
  {/if}
</section>

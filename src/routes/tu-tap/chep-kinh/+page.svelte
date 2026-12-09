<script lang="ts">
  import { modalDialog } from '$lib/browser/modal-dialog';
  import { confirmInApp } from '$lib/browser/app-dialog';
  import { uiScrollBehavior } from '$lib/browser/ui-motion';
  import { createReaderTextToSpeech, type ReaderSpeechState } from '$lib/components/reader/reader-text-to-speech';
  import { getNativeReaderSpeech } from '$lib/browser/native-reader-speech';
  import { getThemeContext, type LightPalette } from '$lib/stores/theme.svelte';
  import { getLocaleContext } from '$lib/stores/locale.svelte';
  import { copyingCarryStart, editCopyingPage } from '$lib/domain/practice/copying-pages';
  import { recordCompletedBookCopy } from '$lib/browser/copying-completion';
  import { createCopyBookRuns, type CopyMode, type CopyBookRunSnapshot } from '$lib/browser/scripture-copying-book-runs';
  import { createPrincipalStorage } from '$lib/browser/principal-storage';
  import { getBrowserStorage } from '$lib/browser/storage-contract';
  import { createPracticeSyncClient } from '$lib/browser/practice-storage';
  import { canPasteCopy } from '$lib/domain/practice/copying-access';
  import RichCopyEditor from '$lib/components/RichCopyEditor.svelte';
  import CopyingPreparation from '$lib/components/practice/copying/CopyingPreparation.svelte';
  import { formatTypedCopy, overlayUserFormatRuns, toggleFormatSpansRange, updateFormatSpansOnEdit, formatAtCursor, type TypedRun, type UserFormatSpan } from '$lib/domain/practice/copying-typed-format';
  import { formatGhostRuns, clipGhostRuns, alignGhostRuns, canonicalizeGhostPrefix } from '$lib/domain/practice/copying-ghost-format';
  import '$lib/styles/copying-fonts.css';
  import { copyingChapterProgress } from '$lib/domain/practice/copying-progress';
  import {
    compareChapterCopy,
    copyingBlockCompleted,
    copyingBlockOffsetAtCaret,
    copyingChapterCompletion,
    createCopyingCompletionCache,
    copyingChapterReachedEnd,
    copyingTextCompletion,
    isOptionalCopyOnlyBlock,
    joinChapterCopyBlocks,
    joinSectionCopyBlocks,
    mergeSectionCopyIntoBlocks,
    splitChapterCopyIntoBlocks,
  } from '$lib/domain/practice/copying-completion-progress';
  import { copySourceText, copySourceLayoutLines } from '$lib/domain/practice/copying-formatting';
  import sourceLayouts from '$lib/data/scripture-copying/layouts.json';
  import { Check, ChevronLeft, ChevronRight, ChevronUp, ChevronDown, Keyboard, PenLine, Settings, Save, Maximize, Minimize, ArrowDownUp, BookOpen, SlidersHorizontal, Volume2, Square, Wrench, X, List } from '@lucide/svelte';
  import { copyingChapterSentences, copyingSentences, copyingCursorPosition, copyingSourceWordLines } from '$lib/domain/practice/copying-follow';
  import { buildCopyReferenceSections, findCopyReferenceSection, projectCopyReferenceSection, annotateCopyReferenceProjection, copyReferenceSourceOffset, copyReferenceDraftBlock, copyReferenceSectionSentences, copyingSectionCompletion, type CopyReferenceSection } from '$lib/domain/practice/copying-reference';
  import { createInterfaceTranslator } from '$lib/i18n/copying-interface';
  const localizeUi = createInterfaceTranslator();
  const locale = getLocaleContext();
  let speechState = $state<ReaderSpeechState>('idle');
  let speechRate = $state(1);
  const theme = getThemeContext();
  const paperChoices = ['auto', 'white', 'cream', 'gray', 'purple', 'dark'] as const;
  const paperLabels = { auto: 'Tự động', white: 'Trắng', cream: 'Kem', gray: 'Xám', purple: 'Tím', dark: 'Tối' } as const;
  const paperChoice = $derived(theme.mode === 'light' ? theme.palette : theme.mode);
  function choosePaper(value: LightPalette | 'auto' | 'dark') {
    if (value === 'auto' || value === 'dark') theme.apply(value);
    else theme.apply('light', value);
  }
  let lineSpacing = $state(2.2);
  let nativeSpeechSettings = $state(false);
  let iosSpeechGuidance = $state(false);
  let readingSentence = $state<number | null>(null);
  let readingWord = $state<number | undefined>(undefined);
  let advancingSpeech = false;
  let autoAdvanceTimer: ReturnType<typeof setTimeout> | undefined;
  let autoAdvancePending = $state(false);
  let autoAdvancingBlock = $state(false);
  let focusAfterChapter: { scope: string; book: string; chapter: number } | null = null;

  function cancelAutoAdvance() {
    if (autoAdvanceTimer !== undefined) {
      clearTimeout(autoAdvanceTimer);
      autoAdvanceTimer = undefined;
    }
    autoAdvancePending = false;
  }

  function hasBlockingOverlay(): boolean {
    return checked || sourceTocOpen || optionsOpen || fontSheetOpen || sizeSheetOpen || finishChoiceOpen || leaveChoiceOpen || cloudChoiceOpen || completionDialogOpen || Boolean(saveFeedback);
  }

  function nextRequiredBlockIndex(blocks: readonly string[], start = 0): number {
    for (let i = Math.max(0, start); i < blocks.length; i++) {
      if (!isOptionalCopyOnlyBlock(blocks[i])) return i;
    }
    return -1;
  }

  function effectiveAnchorBlock(): number {
    const firstFilled = draft?.texts.findIndex(t => t.length > 0) ?? -1;
    return firstFilled >= 0 ? Math.min(firstFilled, block) : block;
  }

  const completionScores = createCopyingCompletionCache();
  let calculationContext = '';
  let lastSplit: { sources: string[]; text: string; anchor: number; slices: string[] } | undefined;
  function ensureCalculationContext() {
    const context = `${owner}:${selected}:${book?.version}:${chapterNumber}:${draft?.runId}:${ghostEnabled}`;
    if (context === calculationContext) return;
    calculationContext = context;
    completionScores.clear(); lastSplit = undefined;
  }
  $effect(ensureCalculationContext);
  function cachedCompletion(source: string, typed: string) {
    ensureCalculationContext();
    return completionScores.score(source, typed);
  }
  function chapterCopySlices(blocks: readonly string[], value: string, anchor = 0): string[] {
    ensureCalculationContext();
    if (lastSplit?.text === value && lastSplit.anchor === anchor && lastSplit.sources.length === blocks.length
      && blocks.every((source, index) => source === lastSplit!.sources[index])) return lastSplit.slices;
    const slices = splitChapterCopyIntoBlocks(blocks, value, anchor);
    lastSplit = { sources: [...blocks], text: value, anchor, slices };
    return slices;
  }

  async function triggerAutoAdvanceBlock() {
    cancelAutoAdvance();
    if (step !== 'write' || loading || !chapter || restarting || networkBusy || autoAdvancingBlock) return;
    const current = ticket;
    autoAdvancingBlock = true;
    try {
      if (composing) {
        editor?.flushComposition();
        await tick();
        if (current !== ticket || step !== 'write' || !chapter) return;
      }
      const nextBlock = nextRequiredBlockIndex(chapter.blocks, block + 1);
      if (nextBlock < 0) {
        if (!book || chapterNumber >= book.chapters.length || !chapterComplete) return;
        await workspace.flushLocal();
        if (current !== ticket || step !== 'write') return;
        focusAfterChapter = { scope, book: selected, chapter: chapterNumber + 1 };
        primeChapterTransitionView(chapterNumber + 1);
        chapterNumber++;
        return;
      }
      if (!ghostEnabled && typeof workspace?.editChapter === 'function') {
        block = nextBlock;
        await workspace.selectBlock(nextBlock);
        if (current !== ticket || step !== 'write') return;
        syncView();
        return;
      }
      await goBlock(nextBlock);
      await tick();
      if (current !== ticket || step !== 'write' || block !== nextBlock) return;
      editor?.focus({ preventScroll: true });
      editor?.setSelectionRange(0, 0);
    } catch {
      if (current === ticket) {
        localError = true;
        localStatus = localizeUi("Không thể lưu trên máy. Hãy giữ màn hình này và thử lại.");
      }
    } finally {
      autoAdvancingBlock = false;
    }
  }

  function checkTypingAutoAdvance(currentText: string, inputType = '') {
    cancelAutoAdvance();
    if (step !== 'write' || loading || composing || !chapter || restarting || hasBlockingOverlay()) return;
    if (isContinuousGhost) {
      if (!canonicalGhostText || currentText.length < canonicalGhostText.length || !activeSectionComplete || referenceIndex + 1 >= referenceSections.length) return;
      if (!composing && (inputType === 'insertParagraph' || inputType === 'insertLineBreak')) {
        void chooseReference(referenceIndex + 1);
        return;
      }
      autoAdvancePending = true;
      const current = ticket, expectedSection = referenceSection?.id;
      autoAdvanceTimer = setTimeout(() => {
        autoAdvanceTimer = undefined;
        autoAdvancePending = false;
        if (current !== ticket || referenceSection?.id !== expectedSection || !chapter || hasBlockingOverlay()) return;
        if (text.length < canonicalGhostText.length || !activeSectionComplete || referenceIndex + 1 >= referenceSections.length) return;
        void chooseReference(referenceIndex + 1);
      }, 600);
      return;
    }
    const nextBlock = nextRequiredBlockIndex(chapter.blocks, block + 1);
    if (nextBlock < 0 && (!book || chapterNumber >= book.chapters.length || !chapterComplete)) return;
    const continuous = !ghostEnabled && typeof workspace?.editChapter === 'function';
    const checkSlice = continuous
      ? (chapterCopySlices(chapter.blocks, currentText, effectiveAnchorBlock())[block] ?? '')
      : currentText;
    const isFinished = !hasOpenCopyNote(checkSlice) && copyingBlockCompleted(chapter.blocks[block], checkSlice);
    if (!isFinished) return;
    if (!composing && (inputType === 'insertParagraph' || inputType === 'insertLineBreak')) {
      void triggerAutoAdvanceBlock();
      return;
    }
    autoAdvancePending = true;
    const current = ticket, expectedBlock = block;
    autoAdvanceTimer = setTimeout(() => {
      autoAdvanceTimer = undefined;
      autoAdvancePending = false;
      if (current !== ticket || block !== expectedBlock || !chapter || hasBlockingOverlay()) return;
      const latestSlice = continuous
        ? (chapterCopySlices(chapter.blocks, text, effectiveAnchorBlock())[block] ?? '')
        : text;
      if (!copyingBlockCompleted(chapter.blocks[block], latestSlice)) return;
      void triggerAutoAdvanceBlock();
    }, composing ? 720 : 600);
  }

  async function handleAdvanceSpeech(): Promise<boolean> {
    if (step !== 'write' || loading || composing || networkBusy || restarting) return false;
    const current = ticket, currentScope = scope, currentBook = selected, currentChapter = chapterNumber;
    if (isContinuousGhost) {
      const nextSection = referenceSections[referenceIndex + 1];
      if (!nextSection || nextSection.chapter !== chapterNumber) {
        message = localizeUi('✓ Đã đọc xong đoạn cuối của phẩm/quyển này.');
        return false;
      }
      advancingSpeech = true;
      try {
        await chooseReference(referenceIndex + 1);
        await tick();
        if (current !== ticket || scope !== currentScope || selected !== currentBook || chapterNumber !== currentChapter || step !== 'write' || loading) return false;
        return referenceSection?.id === nextSection.id;
      } catch {
        return false;
      } finally {
        advancingSpeech = false;
      }
    }
    const nextBlock = chapter ? nextRequiredBlockIndex(chapter.blocks, block + 1) : -1;
    if (!chapter || nextBlock < 0) {
      message = localizeUi('✓ Đã đọc xong đoạn cuối của phẩm/quyển này.');
      return false;
    }
    advancingSpeech = true;
    try {
      if (isContinuousNormal) {
        block = nextBlock;
        await workspace.selectBlock(nextBlock);
        if (current !== ticket) return false;
        syncView();
      } else {
        await goBlock(nextBlock);
      }
      await tick();
      if (current !== ticket || scope !== currentScope || selected !== currentBook || chapterNumber !== currentChapter || step !== 'write' || loading || block !== nextBlock) return false;
      return true;
    } catch {
      return false;
    } finally {
      advancingSpeech = false;
    }
  }

  const sampleSpeech = createReaderTextToSpeech({
    minimumRate: 0.3,
    getChunks: () => {
      if (isContinuousGhost && ghostSectionSentences.length) {
        return ghostSectionSentences.map(line => line.parts.map(p => p.text).join(''));
      }
      if (sourceSentences && sourceSentences.length) {
        return sourceSentences.map(line => line.parts.map(p => p.text).join(''));
      }
      return chapter ? [copySourceText(chapter.blocks[block])] : [];
    },
    getLocale: () => locale.current,
    getSpeechLocale: () => (locale.current === 'en' ? 'en' : 'vi'),
    initialRate: untrack(() => speechRate),
    onAdvance: handleAdvanceSpeech,
    onState: state => {
      speechState = state;
      if (state !== 'playing' && state !== 'paused') {
        readingSentence = null;
        readingWord = undefined;
      }
    },
    onNotify: text => { message = text; },
    onChunkStart: (index) => {
      readingSentence = index >= 0 ? index : null;
      readingWord = undefined;
    },
    onChunkBoundary: (info) => {
      if (info.chunkIndex < 0 || !speechWordLines[info.chunkIndex]) return;
      readingSentence = info.chunkIndex;
      const words = speechWordLines[info.chunkIndex];
      let offset = 0;
      for (const part of words) {
        const len = part.text.length;
        if (info.charIndex >= offset && info.charIndex < offset + len) {
          if (part.word !== undefined) {
            readingWord = part.word;
          }
          break;
        }
        offset += len;
      }
    },
    onChunkEnd: () => {
      readingWord = undefined;
    }
  });
  function toggleSampleSpeech() {
    if (speechState === 'playing') sampleSpeech.pause();
    else if (speechState !== 'loading') sampleSpeech.play();
  }
  async function openSpeechSettings() {
    sampleSpeech.pause();
    if (nativePlatform() === 'ios') {
      message = localizeUi(locale.current === 'en'
        ? 'Hãy mở Cài đặt iPhone → Trợ năng → Nội dung được đọc để tải giọng tiếng Anh.'
        : 'Hãy mở Cài đặt iPhone → Trợ năng → Nội dung được đọc để tải giọng tiếng Việt.');
      return;
    }
    try { await getNativeReaderSpeech()?.openSettings(); }
    catch {
      message = localizeUi(locale.current === 'en'
        ? 'Hãy mở Cài đặt Android → Chuyển văn bản thành giọng nói để tải giọng tiếng Anh.'
        : 'Hãy mở Cài đặt Android → Chuyển văn bản thành giọng nói để tải giọng tiếng Việt.');
    }
  }
  onMount(() => {
    const hasNativeSpeech = Boolean(getNativeReaderSpeech());
    nativeSpeechSettings = nativePlatform() === 'android' && hasNativeSpeech;
    iosSpeechGuidance = nativePlatform() === 'ios' && hasNativeSpeech;
  });
  $effect(() => {
    selected; chapterNumber; step;
    if (advancingSpeech) return;
    sampleSpeech.stop();
    readingSentence = null;
    readingWord = undefined;
  });
  import { flushSync, onMount, onDestroy, tick, untrack } from 'svelte';
  onDestroy(() => {
    releaseMobileKeyboardGesture();
    cancelAutoAdvance();
    clearGhostMismatch();
    sampleSpeech.destroy();
    finishCloudChoice(false);
    finishLeaveChoice('stay');
  });
  import { routineCopyChoice } from '$lib/browser/routine-copy-navigation';
  import { beforeNavigate, goto } from '$app/navigation';
  import { acquireScrollLock as lockBodyScroll } from '$lib/browser/scroll-lock';
  import { isNativeApp, nativePlatform } from '$lib/browser/native-platform';
  import { requestNativeSoftKeyboard } from '$lib/browser/native-system-bars';
  import { createQuery, useQueryClient } from '@tanstack/svelte-query';
  import { getSessionContext } from '$lib/stores/session.svelte';
  import { fetchWithSessionRefresh, requireBrowserCsrf } from '$lib/browser/session-csrf';
  import { serverStateKeys } from '$lib/browser/server-state';
  import { createCopyStore, createCopyBookRunStore } from '$lib/browser/scripture-copying-storage';
  import { readLatestCopyingSnapshot, sendCopyingSnapshot, type CopyCloudSnapshot } from '$lib/browser/scripture-copying-api';
  import { copyDraftKey, createCopyId, createCopyWorkspace, type CopyDraft, type CopyStore } from '$lib/browser/scripture-copying-workspace';
  import { COPYING_BOOKS, COPY_NOTICE, compareCopy, normalizeCopyText, isBlockedCopyInput, hasOpenCopyNote, type CopyBook, type CopyBookId, type CopyIssue } from '$lib/domain/practice/scripture-copying';

  const session = getSessionContext();
  const queryClient = useQueryClient();
  let mounted = $state(false);
  let completionRun = $state('');
  let completionDialogOpen = $state(false);
  let bookSnapshot = $state<CopyBookRunSnapshot | null>(null);
  let bookRuns: ReturnType<typeof createCopyBookRuns>;
  let completionCheck = '';
  let completionError = $state(false);
  let restarting = $state(false);
  let archivePreview = $state<CopyDraft | null>(null);
  let practiceSync: ReturnType<typeof createPracticeSyncClient> | undefined;
  let selected = $state<CopyBookId>('dia-tang');
  let chapterNumber = $state(1);
  type ReferenceNavigation = { scope: string; bookId: string; version: string; chapter: number; sectionId: string; sequence: number };
  let pendingReferenceNavigation: ReferenceNavigation | null = null;
  let referenceNavigationSequence = 0;
  let referenceNavigating = $state(false);
  let book = $state<CopyBook | null>(null);
  let block = $state(0);
  let sourceFontSize = $state(16);
  let editorFontSize = $state(16);
  function changeSourceFontSize(delta: number) {
    sourceFontSize = Math.max(12, Math.min(32, sourceFontSize + delta));
    try { localStorage.setItem('tt_copy_source_font_size_v1', String(sourceFontSize)); } catch { /* Device preference only. */ }
    lastFollowTop = -1;
    sourceLayoutVersion++;
  }
  async function changeEditorFontSize(delta: number) {
    pageTurnPending = false;
    editorFontSize = Math.max(14, Math.min(40, editorFontSize + delta));
    try { localStorage.setItem('tt_copy_font_size_v1', String(editorFontSize)); } catch { /* Device preference only. */ }
    await tick(); scheduleEditorReflow();
  }
  const fontOptions = [
    { id: 'playwrite-vn', short: 'Playwrite VN', scale: 1.05, name: 'Playwrite VN', family: 'CopyPlaywriteVN, Bookerly, Georgia, serif' },
    { id: 'playpen-sans', short: 'Playpen Sans', name: 'Playpen Sans', family: 'CopyPlaypenSans, Bookerly, Georgia, serif' },
    { id: 'reader', short: 'Bookerly', name: 'Bookerly', family: 'Bookerly, Georgia, serif' },
    { id: 'mali', short: 'Mali', name: 'Mali (viết tay)', family: 'CopyMali, Bookerly, Georgia, serif' },
    { id: 'patrick-hand', short: 'Patrick Hand', name: 'Patrick Hand', family: 'CopyPatrickHand, Bookerly, Georgia, serif' },
  ];
  let selectedFontOverride = $state<string | null>(null);
  const selectedFont = $derived(selectedFontOverride ?? (bookSnapshot?.mode === 'ghost' ? 'playpen-sans' : 'playwrite-vn'));
  const currentFontOption = $derived(fontOptions.find(font => font.id === selectedFont) ?? fontOptions[0]);
  const editorFont = $derived(currentFontOption.family);
  const editorScale = $derived(currentFontOption.scale ?? 1);
  async function chooseFont(event: Event) {
    selectedFontOverride = (event.currentTarget as HTMLSelectElement).value;
    await tick();
    try { await document.fonts.load(`${editorFontSize * editorScale}px ${editorFont}`); } catch { /* Keep the readable fallback. */ }
    scheduleEditorReflow();
  }

  let fontSheetOpen = $state(false);
  let sizeSheetOpen = $state(false);

  async function selectFontAndClose(fontId: string) {
    selectedFontOverride = fontId;
    closeFontSheet();
    await tick();
    try { await document.fonts.load(`${editorFontSize * editorScale}px ${editorFont}`); } catch { /* Keep the readable fallback. */ }
    scheduleEditorReflow();
  }

  async function selectSizeAndClose(size: number) {
    editorFontSize = size;
    closeSizeSheet();
    try { localStorage.setItem('tt_copy_font_size_v1', String(editorFontSize)); } catch { /* Device preference only. */ }
    await tick();
    scheduleEditorReflow();
  }

  let draft = $state<(CopyDraft & { dirty: boolean; saving: boolean }) | null>(null);
  let loading = $state(true);
  let localStatus = $state('');
  let localError = $state(false);
  let localSavePending = $state(false);
  let message = $state('');
  let networkBusy = $state(false);
  let showIntro = $state(true);
  const COPY_BANNER_AUTO_DISMISS_MS = 10_000;
  let localErrorBannerDismissed = $state(false);
  let completionBannerDismissed = $state(false);
  let guestDraft = $state<CopyDraft | null>(null);
  let showGuestBanner = $state(false);

  $effect(() => {
    if (step !== 'write' || !showGuestBanner || !guestDraft?.texts.some(Boolean) || optionsOpen) return;
    const timer = setTimeout(() => {
      showGuestBanner = false;
    }, COPY_BANNER_AUTO_DISMISS_MS);
    return () => clearTimeout(timer);
  });

  $effect(() => {
    if (!message || networkBusy || saveFeedback) return;
    const timer = setTimeout(() => {
      message = '';
    }, COPY_BANNER_AUTO_DISMISS_MS);
    return () => clearTimeout(timer);
  });

  $effect(() => {
    const _err = localError;
    const _status = localStatus;
    void _err;
    void _status;
    localErrorBannerDismissed = false;
  });

  $effect(() => {
    if (step !== 'write' || !localError || !localStatus || !draft || optionsOpen || localErrorBannerDismissed) return;
    const timer = setTimeout(() => {
      localErrorBannerDismissed = true;
    }, COPY_BANNER_AUTO_DISMISS_MS);
    return () => clearTimeout(timer);
  });

  $effect(() => {
    const _book = selected;
    const _chapter = chapterNumber;
    const _runId = bookSnapshot?.runId;
    const _bookDone = bookComplete;
    const _chapterDone = chapterComplete;
    void _book;
    void _chapter;
    void _runId;
    void _bookDone;
    void _chapterDone;
    completionBannerDismissed = false;
  });

  $effect(() => {
    if (step !== 'write' || (!bookComplete && !chapterComplete) || completionError || completionBannerDismissed || completionDialogOpen || optionsOpen) return;
    const timer = setTimeout(() => {
      completionBannerDismissed = true;
    }, COPY_BANNER_AUTO_DISMISS_MS);
    return () => clearTimeout(timer);
  });

  $effect(() => {
    if (step !== 'choose' || !showIntro) return;
    const timer = setTimeout(() => {
      dismissIntro();
    }, COPY_BANNER_AUTO_DISMISS_MS);
    return () => clearTimeout(timer);
  });
  let text = $state('');
  let editorPages = $state<number[]>([0]);
  let editorPage = $state(0);
  let continuousScroll = $state(true);
  function toggleEditorScroll() {
    caretPosition = editor ? editorPages[editorPage] + editor.getSelectionEnd() : caretPosition;
    continuousScroll = !continuousScroll;
    scheduleEditorReflow();
  }
  let legacyGhostEnabled = false;
  const ghostEnabled = $derived(bookSnapshot?.mode === 'ghost');
  let pendingMode = $state<CopyMode | ''>('');
  let finishChoiceOpen = $state(false);
  let finishError = $state('');
  let modeTitle = $state<HTMLHeadingElement>();
  async function selectCopyMode() {
    if (!pendingMode || !book || !bookSnapshot || loading || restarting || networkBusy) return;
    const current = ticket;
    primeMobileKeyboardGesture();
    restarting = true;
    try {
      const snapshot = await bookRuns.selectMode(scope, book, bookSnapshot.runId, pendingMode);
      if (current !== ticket) { releaseMobileKeyboardGesture(); return; }
      bookSnapshot = snapshot;
      pendingMode = '';
      clearGhostMismatch();
    } catch {
      releaseMobileKeyboardGesture();
      if (current === ticket) { message = localizeUi('Chưa lưu được chế độ chép. Bản chép vẫn được giữ nguyên.'); return; }
    } finally { if (current === ticket) restarting = false; }
    if (current === ticket) await beginWriting();
  }
  async function finishCopying(completed = false) {
    if (composing) {
      editor?.flushComposition();
      await tick();
    }
    if (!(completed ? completionDialogOpen && bookComplete && completionRun === bookSnapshot?.runId : finishChoiceOpen) || !book || !bookSnapshot || loading || restarting || networkBusy || referenceNavigating) return;
    const current = ticket, previousRun = bookSnapshot.runId;
    cancelAutoAdvance();
    sampleSpeech.stop();
    restarting = true;
    finishError = '';
    try {
      await workspace.flushLocal();
      if (current !== ticket) return;
      const fresh = await bookRuns.finishRun(scope, book, previousRun);
      if (current !== ticket) return;
      bookSnapshot = fresh;
      latestCopy = null; latestNotice = '';
      const nextChapter = completed ? 1 : chapterNumber;
      finishChoiceOpen = false; completionDialogOpen = false; optionsOpen = false;
      if (chapterNumber !== nextChapter) chapterNumber = nextChapter;
      // Reload the new durable run. A stale workspace cannot write over its new bookRunId.
      await loadLocal(scope, selected, nextChapter);
      if (bookSnapshot?.runId !== fresh.runId) return;
      pendingMode = ''; block = 0; optionsOpen = false; completionDialogOpen = false;
      step = completed ? 'mode' : 'ended';
      await tick(); modeTitle?.focus({ preventScroll: true });
    } catch {
      if (current === ticket) { finishError = localizeUi('Chưa kết thúc được lượt chép. Bản đang chép vẫn được giữ nguyên. Hãy thử lại.'); if (completed) message = finishError; }
    } finally { if (current === ticket) restarting = false; }
  }
  async function leaveCompletedCopy() {
    if (restarting || networkBusy || !completionDialogOpen) return;
    const current = ticket;
    try {
      await workspace.flushLocal();
      if (current !== ticket) return;
      approvedLocalDeparture = localDepartureKey();
      completionDialogOpen = false;
      await goto('/tu-tap');
    } catch {
      if (current === ticket) message = localizeUi('Chưa rời được bản chép. Bản đã hoàn thành vẫn được giữ nguyên.');
    }
  }
  async function startAfterFinish() {
    if (loading || restarting || networkBusy || !book) return;
    pendingMode = ''; block = 0;
    if (chapterNumber !== 1) chapterNumber = 1;
    step = 'mode';
    await tick(); modeTitle?.focus({ preventScroll: true });
  }

  let ghostMismatchWord = $state('');
  let ghostMismatchTimer: ReturnType<typeof setTimeout> | undefined;
  function clearGhostMismatch() {
    ghostMismatchWord = '';
    if (ghostMismatchTimer !== undefined) {
      clearTimeout(ghostMismatchTimer);
      ghostMismatchTimer = undefined;
    }
  }
  function triggerGhostMismatch(expectedWord: string) {
    ghostMismatchWord = expectedWord;
    if (ghostMismatchTimer !== undefined) clearTimeout(ghostMismatchTimer);
    ghostMismatchTimer = setTimeout(() => {
      ghostMismatchWord = '';
      ghostMismatchTimer = undefined;
    }, 1500);
  }
  let caretPosition = $state<number | null>(null);
  let pageTurnPending = false;
  const pageText = $derived(text.slice(editorPages[editorPage], editorPages[editorPage + 1] ?? text.length));
  async function goEditorPage(next: number) {
    if (next < 0 || next >= editorPages.length || composing || restarting) return;
    editorPage = next; pageTurnPending = false;
    await tick();
    editor?.focus({ preventScroll: true });
    editor?.setSelectionRange(0, 0);
    if (editor) editor.resetScroll();
    caretPosition = editorPages[next];
  }
  let issues = $state<CopyIssue[]>([]);
  let checked = $state(false);
  let reviewComplete = $state(false);
  let cloudCursor = $state('');
  let composing = $state(false);
  let editor = $state<ReturnType<typeof RichCopyEditor>>();
  let store = undefined as unknown as CopyStore;
  let workspace = undefined as unknown as ReturnType<typeof createCopyWorkspace>;
  let ticket = 0;
  let editTicket = 0;
  let caretFollowFrame: number | undefined;
  let reflowFrame: number | undefined;
  let reflowPending = false;
  let reflowSequence = 0;
  function scheduleEditorReflow() {
    if (step !== 'write' || !editor) return;
    if (composing) { reflowPending = true; return; }
    if (reflowFrame !== undefined) cancelAnimationFrame(reflowFrame);
    reflowFrame = requestAnimationFrame(() => { reflowFrame = undefined; void reflowEditorPages(); });
  }
  async function reflowEditorPages() {
    const target = editor, current = ++reflowSequence;
    if (!target || composing || step !== 'write') return;
    const focused = target.hasFocus();
    const caret = Math.min(text.length, focused ? editorPages[editorPage] + target.getSelectionEnd() : caretPosition ?? text.length);
    const starts = continuousScroll ? [0] : target.pageStarts(text, editorTextRuns(text));
    if (starts.length === editorPages.length && starts.every((start, index) => start === editorPages[index])) return;
    editorPages = starts;
    editorPage = Math.max(0, starts.findIndex((start, index) => caret >= start && caret < (starts[index + 1] ?? Infinity)));
    pageTurnPending = false;
    await tick();
    if (current !== reflowSequence || editor !== target || composing || step !== 'write') return;
    caretPosition = caret;
    if (focused) {
      target.focus({ preventScroll: true });
      target.setSelectionRange(caret - starts[editorPage], caret - starts[editorPage]);
      target.followCaret();
    }
  }
  function followEditorCaret(scrollToCaret = false) {
    if (!editor || !editor.hasFocus()) return;
    caretPosition = Math.min(text.length, editorPages[editorPage] + editor.getSelectionEnd());
    if (composing && !continuousScroll) return;
    if (caretFollowFrame !== undefined) cancelAnimationFrame(caretFollowFrame);
    const target = editor, current = ticket, currentBlock = block, currentPage = editorPage, pageStart = editorPages[editorPage];
    if (!ghostEnabled && !composing && !caretFormatPinned) {
      const sel = editor.getSelection();
      if (sel && sel[0] === sel[1]) {
        const at = formatAtCursor(userFormatSpans, pageStart + sel[1]);
        activeBold = at.bold;
        activeItalic = at.italic;
      }
    }
    caretFollowFrame = requestAnimationFrame(async () => {
      caretFollowFrame = undefined;
      // Intercepted ghost input restores its selection during the Svelte render.
      await tick();
      if (current !== ticket || block !== currentBlock || editorPage !== currentPage || editorPages[editorPage] !== pageStart
        || editor !== target || step !== 'write' || !target.hasFocus()) return;
      caretPosition = Math.min(text.length, pageStart + target.getSelectionEnd());
      if (composing) {
        if (scrollToCaret && continuousScroll) target.followCaret();
        return;
      }
      const turn = pageTurnPending; pageTurnPending = false;
      const carry = !continuousScroll && turn && target.needsPage() ? copyingCarryStart(target.getValue()) : 0;
      if (carry > 0) {
        const nextStart = editorPages[editorPage] + carry;
        editorPages = [...editorPages.slice(0, editorPage + 1), nextStart, ...editorPages.slice(editorPage + 1)];
        editorPage++;
        await tick();
        if (current !== ticket || block !== currentBlock || editorPage !== currentPage + 1 || editorPages[editorPage] !== nextStart
          || editor !== target || composing || step !== 'write' || !target.hasFocus()) return;
        target.focus({ preventScroll: true });
        target.setSelectionRange(target.getValue().length, target.getValue().length);
        target.resetScroll();
        caretPosition = editorPages[editorPage] + target.getValue().length;
      } else if (scrollToCaret) target.followCaret();
    });
  }
  let rejectedInput = false;
  let acceptedText = '';
  let previousOwner = '';
  let latestScope = '';
  let viewScope = '';
  let latestCopy = $state<CopyCloudSnapshot | null>(null);
  let latestNotice = $state('');
  let unsentEdition = $state<string | null>(null);
  let cloudChoiceOpen = $state(false);
  let resolveCloudChoice: ((openCloud: boolean) => void) | undefined;
  let leaveChoiceOpen = $state(false);
  let resolveLeaveChoice: ((choice: 'stay' | 'local' | 'save') => void) | undefined;
  let saveFeedback = $state<{ tone: 'success' | 'error'; title: string; body: string } | null>(null);
  let approvedLocalDeparture = '';
  const canPaste = $derived(canPasteCopy(session.value.authenticated, session.value.user?.role));
  const owner = $derived(session.value.authenticated ? session.value.user?.id ?? '' : '');
  const scope = $derived(owner ? `account:${owner}` : 'guest');
  const chapter = $derived(book?.id === selected ? book.chapters[chapterNumber - 1] : undefined);
  const chapterCompletion = $derived(chapter && draft && draft.sutraId === selected && draft.chapter === chapterNumber ? copyingChapterCompletion(chapter.blocks, draft.texts, cachedCompletion) : { accepted: false, percent: 0 });

  const chapterComplete = $derived(chapterCompletion.accepted);
  const chapterAtEnd = $derived(Boolean(chapter && draft && copyingChapterReachedEnd(chapter.blocks, draft.texts)));
  const bookComplete = $derived(Boolean(bookSnapshot?.complete && book && book.chapters.every((item, index) =>
    copyingChapterReachedEnd(item.blocks, bookSnapshot!.drafts[index]?.texts ?? []))));
  const bookChapterAccepted = $derived(book && bookSnapshot ? bookSnapshot.drafts.map((item, index) =>
    copyingChapterCompletion(book!.chapters[index].blocks, item.texts).accepted) : []);
  const completedChapters = $derived(bookChapterAccepted.filter((accepted, index) =>
    index === chapterNumber - 1 ? chapterComplete : accepted).length);
  const nextIncompleteChapter = $derived(bookChapterAccepted.findIndex((accepted, index) => index === chapterNumber - 1 ? !chapterComplete : !accepted) + 1);
  async function recordCompletion() {
    if (!mounted || loading || !book || !draft || !chapterComplete || draft.sutraId !== selected || draft.chapter !== chapterNumber) return;
    const current = ticket, selectedBook = book, principal = scope, userId = owner;
    try {
      await workspace.flushLocal();
      if (current !== ticket) return;
      let snapshot = await bookRuns.read(principal, selectedBook);
      if (current !== ticket || !snapshot) return;
      // Commit the last native IME word before opening a modal, without requiring a Space/Enter.
      if (composing && snapshot.complete && selectedBook.chapters.every((item, index) => copyingChapterReachedEnd(item.blocks, snapshot!.drafts[index].texts))) {
        editor?.blur();
        await tick(); await workspace.flushLocal();
        if (current !== ticket || composing) return;
        snapshot = await bookRuns.read(principal, selectedBook);
        if (current !== ticket || !snapshot) return;
      }
      bookSnapshot = snapshot;
      const finished = snapshot.complete && selectedBook.chapters.every((item, index) => copyingChapterReachedEnd(item.blocks, snapshot.drafts[index].texts));
      const recorded = finished && !snapshot.legacyCompleted && recordCompletedBookCopy(createPrincipalStorage(window.localStorage, userId), selectedBook, snapshot.drafts, snapshot.runId);
      completionRun = finished ? snapshot.runId : ''; completionError = false;
      if (recorded && step === 'write') {
        cancelAutoAdvance(); sampleSpeech.stop();
        message = ''; completionDialogOpen = true;
      }
    } catch { if (current === ticket) completionError = true; }
  }
  $effect(() => {
    if (mounted) practiceSync?.setSession(session.value);
  });
  $effect(() => {
    if (!mounted || loading || restarting || !draft || !book) return;
    const check = `${scope}:${selected}:${chapterNumber}:${draft.bookRunId}:${chapterComplete}:${chapterAtEnd}:${composing}`;
    if (check === completionCheck) return;
    completionCheck = check;
    if (chapterComplete && chapterAtEnd) void recordCompletion();
    else if (bookSnapshot?.complete) bookSnapshot = { ...bookSnapshot, complete: false };
  });
  async function restartCopy() {
    cancelAutoAdvance();
    if (restarting || networkBusy || composing || !draft || !book || !bookComplete || completionRun !== bookSnapshot?.runId) return;
    const current = ticket;
    restarting = true;
    try {
      await workspace.flushLocal();
      if (current !== ticket) return;
      const { loadCopyBook } = await import('$lib/browser/scripture-copying-sources');
      const currentBook = (await loadCopyBook(selected, undefined, locale.current))!;
      if (current !== ticket) return;
      const nextSnapshot = await bookRuns.startNewEdition(scope, book, currentBook);
      if (current !== ticket) return;
      bookSnapshot = nextSnapshot;
      completionRun = ''; completionDialogOpen = false; archivePreview = null;
      focusAfterChapter = { scope, book: selected, chapter: 1 };
      if (chapterNumber === 1) await loadLocal(scope, selected, 1);
      else chapterNumber = 1;
      localStatus = localizeUi('Đã mở lượt chép mới trên máy');
      step = 'mode'; pendingMode = '';
      await tick(); editor?.focus({ preventScroll: true });
    } catch {
      if (current === ticket) message = localizeUi('Chưa mở được lượt mới. Bản chép đã hoàn thành vẫn được giữ nguyên.');
    } finally { if (current === ticket) restarting = false; }
  }
  async function previewPrevious(runId: string) {
    const current = ticket;
    try { const previous = await workspace.readPreviousRun(runId); if (current === ticket) archivePreview = previous; }
    catch { message = localizeUi('Không đọc được lượt chép trước trên máy.'); }
  }

  const cloud = createQuery(() => ({
    queryKey: [...serverStateKeys.scriptureCopying.chapter(owner, selected, chapterNumber), cloudCursor],
    enabled: false, retry: false, refetchOnWindowFocus: false, refetchOnReconnect: false,
    queryFn: async ({ signal }) => {
      if (!owner) throw new Error(localizeUi("Vui lòng đăng nhập."));
      const response = await fetchWithSessionRefresh(`/api/practice/copying?sutra=${selected}&chapter=${chapterNumber}&cursor=${encodeURIComponent(cloudCursor)}`, { signal, credentials: 'include', cache: 'no-store' });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error?.message ?? localizeUi("Không đọc được bản hệ thống."));
      return body as { copies: Array<{ runId: string; sourceVersion: string; revision: number; savedAt: string; complete: boolean }>; nextCursor: string | null };
    },
  }));

  function syncView() {
    draft = workspace.snapshot();
    if (draft.dirty && (message === localizeUi('Đã lưu thành công trên máy chủ.')
      || message === localizeUi('Bản hiện tại đã lưu lên hệ thống. Không có thay đổi mới.')
      || message === localizeUi('Bản hiện tại đã lưu lên hệ thống.'))) message = '';
  }
  function refreshEditor() {
    if (!draft) return;
    composing = false; reflowPending = false;
    block = Math.max(0, Math.min(draft.block, draft.texts.length - 1));
    const continuousNormal = !ghostEnabled && typeof workspace?.editChapter === 'function';
    const continuousGhost = ghostEnabled && typeof workspace?.editChapter === 'function';
    if (continuousNormal) {
      text = joinChapterCopyBlocks(draft.texts);
    } else if (continuousGhost && book) {
      const sec = findCopyReferenceSection(buildCopyReferenceSections(book), draft.chapter, block, preferredSectionId);
      const blocks = book.chapters[draft.chapter - 1]?.blocks ?? [];
      text = joinSectionCopyBlocks(blocks, draft.texts, sec?.ranges);
    } else {
      text = draft.texts[block] ?? '';
    }
    acceptedText = text; issues = []; checked = false;
    editorPages = [0]; editorPage = 0; pageTurnPending = false; archivePreview = null; caretPosition = null;
    if (continuousNormal && typeof window !== 'undefined' && draft.runId) {
      loadFormatSpans(draft.runId, draft.chapter);
    }
  }
  async function loadLocal(nextScope: string, id: CopyBookId, number: number, nextLocale: 'vi' | 'en' = locale.current) {
    const referenceTarget = pendingReferenceNavigation?.scope === nextScope && pendingReferenceNavigation.bookId === id
      && pendingReferenceNavigation.chapter === number ? pendingReferenceNavigation : null;
    pendingReferenceNavigation = null;
    cancelAutoAdvance();
    finishLeaveChoice('stay');
    saveFeedback = null; finishChoiceOpen = false; finishError = ''; completionDialogOpen = false;
    const keepSameBookSnapshot = Boolean(
      bookSnapshot
      && viewScope === nextScope
      && book?.id === id
      && book.version.startsWith('en-') === (nextLocale === 'en')
    );
    if (viewScope && viewScope !== nextScope) {
      draft = null; book = null; archivePreview = null; unsentEdition = null; latestCopy = null; latestNotice = ''; optionsOpen = false;
      finishCloudChoice(false);
    }
    viewScope = nextScope;
    composing = false; reflowPending = false;
    const shouldFocus = focusAfterChapter?.scope === nextScope && focusAfterChapter.book === id && focusAfterChapter.chapter === number;
    focusAfterChapter = null;
    const current = ++ticket;
    cloudCursor = '';
    workspace.cancel(); loading = true; networkBusy = false; restarting = false; localSavePending = false; message = ''; guestDraft = null; showGuestBanner = false; issues = []; if (!keepSameBookSnapshot) bookSnapshot = null; completionCheck = '';
     editTicket++;
    try {
      const { loadCopyBook, copyBookEditionKeys } = await import('$lib/browser/scripture-copying-sources');
      if (latestScope !== nextScope) {
        latestScope = nextScope; latestCopy = null; latestNotice = '';
        finishCloudChoice(false);
        if (nextScope !== 'guest' && navigator.onLine) {
          try {
            const copy = await queryClient.fetchQuery({
              queryKey: serverStateKeys.scriptureCopying.latest(nextScope.slice('account:'.length)),
              queryFn: ({ signal }) => readLatestCopyingSnapshot(signal), staleTime: Infinity, retry: false,
            });
            if (current !== ticket) return;
            if (copy) {
              const source = await loadCopyBook(copy.sutraId, copy.sourceVersion);
              if (current !== ticket) return;
              const savedChapter = source?.chapters[copy.chapter - 1];
              if (!source || !savedChapter || copy.texts.length !== savedChapter.blocks.length) throw new Error('invalid_copy_source');
              if (copy.sourceVersion.startsWith('en-') === (nextLocale === 'en')) {
                latestCopy = copy;
                const localKey = copyDraftKey(nextScope, id, number, copy.sourceVersion);
                const existingLocal = await store.read(localKey).catch(() => null);
                if (current !== ticket) return;
                const hasLocalWork = Boolean(existingLocal?.texts.some(Boolean));
                if (!hasLocalWork && !referenceTarget && (id !== copy.sutraId || number !== copy.chapter)) {
                  selected = copy.sutraId; chapterNumber = copy.chapter;
                  return;
                }
              }
            }
          } catch {
            if (current !== ticket) return;
            // Continue with the device draft when the automatic cloud lookup fails.
          }
        }
      }
      const currentBook = (await loadCopyBook(id, undefined, nextLocale))!;
      const editions = copyBookEditionKeys(currentBook);
      if (current !== ticket) return;
      await workspace.flushLocal();
      if (current !== ticket) return;
      const candidate = latestCopy?.sutraId === id && latestCopy.chapter === number && latestCopy.sourceVersion.startsWith('en-') === (nextLocale === 'en') ? latestCopy : null;
      const loaded = keepSameBookSnapshot && !latestCopy && book
        ? book
        : (await loadCopyBook(id, (await bookRuns.selectEdition(nextScope, editions)).version, nextLocale))!;
      if (current !== ticket) return;
      let snapshot = await bookRuns.ensure(nextScope, loaded);
      if (!snapshot.mode && snapshot.drafts.some(value => value.texts.some(Boolean))) {
        // Existing installed drafts keep their last display preference; no text is normalized or cleared.
        snapshot = await bookRuns.selectMode(nextScope, loaded, snapshot.runId, legacyGhostEnabled ? 'ghost' : 'normal');
      }
      if (current !== ticket) return;
      await workspace.open(nextScope, id, number, loaded.version, loaded.chapters[number - 1].blocks.length);
      if (current !== ticket) return;
      if (referenceTarget?.sequence === referenceNavigationSequence && referenceTarget.version === loaded.version && step === 'write') {
        const section = buildCopyReferenceSections(loaded).find(item => item.id === referenceTarget.sectionId);
        const saved = workspace.snapshot();
        const nextBlock = section && copyReferenceDraftBlock(section, loaded.chapters[number - 1].blocks, saved.texts, saved.block);
        if (nextBlock === undefined) throw new Error('invalid_copy_reference_source');
        preferredSectionId = section?.id;
        if (nextBlock !== saved.block) await workspace.selectBlock(nextBlock);
        if (current !== ticket) return;
      } else {
        const saved = workspace.snapshot();
        const blocks = loaded.chapters[number - 1].blocks;
        if (snapshot.mode === 'ghost') {
          if (isOptionalCopyOnlyBlock(blocks[saved.block] ?? '')) {
            const nextReq = nextRequiredBlockIndex(blocks, saved.block);
            if (nextReq >= 0 && nextReq !== saved.block) await workspace.selectBlock(nextReq);
            if (current !== ticket) return;
          }
        } else if (saved.block > 0 && saved.texts.every(t => !t)) {
          const resolvedSection = findCopyReferenceSection(buildCopyReferenceSections(loaded), number, saved.block, preferredSectionId, 0);
          const startBlock = resolvedSection && copyReferenceDraftBlock(resolvedSection, blocks, saved.texts, saved.block);
          if (startBlock !== undefined && startBlock !== saved.block) {
            await workspace.selectBlock(startBlock);
            if (current !== ticket) return;
          }
        }
      }
      book = loaded; bookSnapshot = snapshot; syncView(); refreshEditor();
      if (referenceTarget && snapshot.mode !== 'ghost') {
        sectionFollowStartOffset = text.length;
      } else if (!referenceTarget) {
        sectionFollowStartOffset = 0;
        pinSourceToTop = false;
      }
      pendingMode = '';
      if (step === 'write' && !snapshot.mode) step = 'mode';
      unsentEdition = await bookRuns.readUnsentEdition(nextScope, currentBook);
      if (current !== ticket) return;
      if (candidate) {
        if (snapshot.previousRuns.some(run => run.chapterRunIds.includes(candidate.runId))) {
          latestCopy = null;
          latestNotice = localizeUi('Bản lưu gần nhất thuộc lượt chép trước. Lượt đang chép trên máy được giữ nguyên.');
        } else if (!draft?.pending && (!draft?.dirty && !draft?.texts.some(Boolean) || JSON.stringify(draft.texts) === JSON.stringify(candidate.texts))) {
          await openLatestCopy(candidate, current);
          if (current !== ticket) return;
        }
      }
      localError = false; localStatus = draft!.texts.some(Boolean) ? localizeUi("Đã lưu trên máy") : localizeUi("Sẵn sàng tự lưu trên máy");
      if (nextScope !== 'guest') {
        const candidate = await store.read(copyDraftKey('guest', id, number, loaded.version));
        if (current === ticket) {
          guestDraft = candidate;
          showGuestBanner = Boolean(candidate?.texts.some(Boolean));
        }
      }
    } catch {
      if (current !== ticket) return;
      draft = null; book = null; bookSnapshot = null; localError = true;
      localStatus = localizeUi("Không thể đọc bộ nhớ ứng dụng. Bản cũ được giữ nguyên. Hãy thử mở lại.");
    } finally { if (current === ticket) loading = false; }
    if (shouldFocus && current === ticket && step === 'write' && draft && !localError) {
      await tick();
      if (current !== ticket || step !== 'write') return;
      editor?.focus({ preventScroll: true });
      editor?.setSelectionRange(pageText.length, pageText.length);
      scheduleEditorReflow();
    }
  }
  $effect(() => {
    const currentScope = scope, currentBook = selected, currentChapter = chapterNumber, currentLocale = locale.current;
    if (mounted) {
      void queryClient.cancelQueries({ queryKey: serverStateKeys.scriptureCopying.all });
      if (previousOwner !== currentScope) queryClient.removeQueries({ queryKey: serverStateKeys.scriptureCopying.all });
      previousOwner = currentScope;
      untrack(() => void loadLocal(currentScope, currentBook, currentChapter, currentLocale));
    }
  });

  async function openLatestCopy(copy: CopyCloudSnapshot, current = ticket) {
    if (current !== ticket || !draft || !book || scope !== latestScope || draft.sutraId !== copy.sutraId || draft.chapter !== copy.chapter) return;
    const { loadCopyBook } = await import('$lib/browser/scripture-copying-sources');
    const source = await loadCopyBook(copy.sutraId, copy.sourceVersion);
    if (current !== ticket) return;
    if (!source || !source.chapters[copy.chapter - 1] || copy.texts.length !== source.chapters[copy.chapter - 1].blocks.length) throw new Error('invalid_copy_source');
    const currentBook = (await loadCopyBook(copy.sutraId, undefined, copy.sourceVersion.startsWith('en-') ? 'en' : 'vi'))!;
    if (current !== ticket) return;
    if (source.version !== draft.sourceVersion) {
      const restoredSnapshot = await bookRuns.read(scope, source);
      if (current !== ticket) return;
      if (restoredSnapshot?.previousRuns.some(run => run.chapterRunIds.includes(copy.runId))) {
        latestCopy = null; latestNotice = localizeUi('Bản lưu gần nhất thuộc lượt chép trước. Lượt đang chép trên máy được giữ nguyên.'); return;
      }
      if (draft.dirty || draft.unsentBackupRunId) {
        await bookRuns.rememberUnsentEdition(scope, currentBook, draft.sourceVersion);
        if (current !== ticket) return;
        unsentEdition = draft.sourceVersion;
      }
      await workspace.flushLocal();
      if (current !== ticket) return;
      let snapshot = await bookRuns.ensure(scope, source);
      if (current !== ticket) return;
      if (!snapshot.mode) {
        snapshot = await bookRuns.selectMode(scope, source, snapshot.runId, bookSnapshot?.mode ?? (legacyGhostEnabled ? 'ghost' : 'normal'));
        if (current !== ticket) return;
      }
      await workspace.open(scope, copy.sutraId, copy.chapter, source.version, source.chapters[copy.chapter - 1].blocks.length);
      if (current !== ticket) return;
      book = source; bookSnapshot = snapshot; syncView();
    } else if (bookSnapshot && !bookSnapshot.mode && copy.texts.some(Boolean)) {
      bookSnapshot = await bookRuns.selectMode(scope, book, bookSnapshot.runId, legacyGhostEnabled ? 'ghost' : 'normal');
      if (current !== ticket) return;
    }
    if (!draft.pending && draft.runId === copy.runId && draft.revision === copy.revision && draft.savedAt === copy.savedAt
      && JSON.stringify(draft.texts) === JSON.stringify(copy.texts) && !draft.dirty) {
      latestCopy = null; latestNotice = localizeUi('Đã mở bản lưu gần nhất trên máy chủ.'); return;
    }
    const firstIncomplete = book.chapters[copy.chapter - 1].blocks.findIndex((source, index) => !copyingBlockCompleted(source, copy.texts[index]));
    await workspace.replaceFromCloud({ ...$state.snapshot(draft), runId: copy.runId, practiceRunId: copy.runId,
      texts: [...copy.texts], savedTexts: [...copy.texts], revision: copy.revision, savedAt: copy.savedAt, pending: null,
      block: draft.runId === copy.runId ? draft.block : Math.max(0, firstIncomplete) });
    if (current !== ticket) return;
    await bookRuns.activateEdition(scope, currentBook, copy.sourceVersion);
    if (current !== ticket) return;
    syncView(); refreshEditor(); latestCopy = null;
    latestNotice = localizeUi('Đã mở bản lưu gần nhất trên máy chủ.');
  }
  function finishCloudChoice(openCloud: boolean) {
    if (step !== 'write' && bookSnapshot?.mode) primeMobileKeyboardGesture();
    cloudChoiceOpen = false;
    const resolve = resolveCloudChoice; resolveCloudChoice = undefined; resolve?.(openCloud);
  }
  async function recoverUnsentCopy() {
    if (!draft || (!draft.unsentBackupRunId && (!unsentEdition || unsentEdition === book?.version)) || loading || networkBusy || restarting) return;
    const current = ticket;
    restarting = true;
    try {
      if (!draft.unsentBackupRunId && unsentEdition) {
        const principal = scope, id = selected, version = unsentEdition;
        const { loadCopyBook } = await import('$lib/browser/scripture-copying-sources');
        const currentBook = (await loadCopyBook(id, undefined, locale.current))!, previousBook = await loadCopyBook(id, version);
        if (current !== ticket) return;
        if (!previousBook) throw new Error('invalid_copy_source');
        await workspace.flushLocal();
        if (current !== ticket) return;
        if (draft.dirty) await bookRuns.rememberUnsentEdition(principal, currentBook, draft.sourceVersion);
        if (current !== ticket) return;
        await bookRuns.activateEdition(principal, currentBook, version);
        if (current !== ticket) return;
        latestCopy = null; latestNotice = '';
        await loadLocal(principal, id, chapterNumber);
        if (scope === principal && book?.version === version) message = localizeUi('Đã mở nháp chưa gửi trên thiết bị. Bấm Lưu khi bạn muốn gửi lên máy chủ.');
        return;
      }
      const backup = await workspace.readUnsentBackup();
      if (current !== ticket) return;
      if (backup?.bookRunId && backup.bookRunId !== draft.bookRunId) {
        archivePreview = backup;
        message = localizeUi('Đây là bản của lượt trước. Chỉ mở để xem, không thay bản đang chép hoặc cộng lại công phu.');
        return;
      }
      await workspace.restoreUnsentBackup();
      if (current !== ticket) return;
      syncView(); refreshEditor(); localError = false;
      message = localizeUi('Đã mở nháp chưa gửi trên thiết bị. Bấm Lưu khi bạn muốn gửi lên máy chủ.');
    } catch { if (current === ticket) message = localizeUi('Chưa mở được nháp. Các bản chép trên máy được giữ nguyên.'); }
    finally { if (current === ticket) restarting = false; }
  }

  function review() {
    if (!chapter) return;
    restoreFocusAfterReview = Boolean((editor?.hasFocus() || keyboardOpen) && !softKeyboardHidden);
    cancelAutoAdvance();
    checked = true;
    if (composing) editor?.flushComposition();
    cancelAutoAdvance();
    const result = isContinuousGhost
      ? compareChapterCopy(
          referenceSection?.ranges.length
            ? referenceSection.ranges.map(r => copySourceText(chapter.blocks[r.block] ?? '').slice(r.start, r.end))
            : chapter.blocks,
          text,
          0,
        )
      : !ghostEnabled && typeof workspace?.editChapter === 'function'
        ? compareChapterCopy(chapter.blocks, text, effectiveAnchorBlock())
        : compareCopy(chapter.blocks[block], text);
    issues = result.issues;
    reviewComplete = result.complete;
  }
  function disallow(event: Event) {
    if (canPaste) return;
    event.preventDefault(); message = localizeUi("Chức năng chép kinh yêu cầu tự gõ; không hỗ trợ sao chép, dán hoặc kéo thả văn bản.");
  }
  function beforeInput(event: InputEvent) {
    if (restarting || referenceNavigating) { event.preventDefault(); return; }
    rejectedInput = !canPaste && isBlockedCopyInput(event.inputType);
    if (rejectedInput) disallow(event);
  }
  function input(value: string, inputType = '') {
    if (restarting || referenceNavigating) return;
    if (!canPaste && (rejectedInput || isBlockedCopyInput(inputType))) {
      text = acceptedText; rejectedInput = false; return;
    }
    const prevText = text;
    const continuous = !ghostEnabled && Boolean(chapter) && typeof workspace?.editChapter === 'function';
    const continuousGhost = ghostEnabled && Boolean(chapter) && typeof workspace?.editChapter === 'function';
    if (continuous || continuousGhost) {
      text = value;
      editorPages = [0];
    } else {
      const edited = editCopyingPage(text, editorPages, editorPage, value);
      text = edited.text; editorPages = edited.starts;
    }
    if (!ghostEnabled) {
      pinSourceToTop = false;
      if (text.length < sectionFollowStartOffset) sectionFollowStartOffset = text.length;
      const isHistoryEdit = inputType === 'historyUndo' || inputType === 'historyRedo';
      userFormatSpans = updateFormatSpansOnEdit(
        userFormatSpans,
        prevText,
        text,
        isHistoryEdit ? false : activeBold,
        isHistoryEdit ? false : activeItalic,
      );
      if (continuous) saveFormatSpans(userFormatSpans);
      caretFormatPinned = false;
    }
    acceptedText = text; checked = false; issues = []; pageTurnPending = true;
    followEditorCaret(true);
    const current = ticket, edit = ++editTicket;
    localStatus = localizeUi("Đang lưu trên máy…");
    localSavePending = true;
    let writing: Promise<void>;
    const speechActive = speechState === 'playing' || speechState === 'paused';
    if (continuous && chapter) {
      const caret = caretPosition ?? editor?.getSelectionEnd() ?? text.length;
      const anchor = effectiveAnchorBlock();
      const slices = chapterCopySlices(chapter.blocks, text, anchor);
      const at = copyingBlockOffsetAtCaret(chapter.blocks, text, caret, anchor, slices);
      if (preferredReferenceSection) {
        const maxPreferredBlock = Math.max(...preferredReferenceSection.ranges.map(r => r.block));
        if (at.block > maxPreferredBlock && text.slice(sectionFollowStartOffset).trim().length > 0) {
          preferredSectionId = undefined;
          if (!speechActive) block = at.block;
        } else if (preferredReferenceSection.ranges.some(r => r.block === at.block) && !speechActive) {
          block = at.block;
        }
      } else if (!speechActive) {
        block = at.block;
      }
      writing = workspace.editChapter(slices, block);
    } else if (continuousGhost && chapter) {
      const ranges = referenceSection?.ranges;
      const slices = mergeSectionCopyIntoBlocks(chapter.blocks, draft?.texts ?? [], text, ranges, effectiveAnchorBlock(), chapterCopySlices);
      const caret = caretPosition ?? editor?.getSelectionEnd() ?? text.length;
      const rangeSources = ranges?.length
        ? ranges.map(r => copySourceText(chapter.blocks[r.block] ?? '').slice(r.start, r.end))
        : chapter.blocks;
      const localAt = copyingBlockOffsetAtCaret(rangeSources, text, caret, 0, chapterCopySlices(rangeSources, text, 0));
      if (!speechActive) {
        block = ranges?.length ? (ranges[localAt.block]?.block ?? block) : localAt.block;
      }
      writing = workspace.editChapter(slices, block);
    } else {
      writing = workspace.edit(block, text);
    }
    syncView();
    checkTypingAutoAdvance(text, inputType);
    void writing.then(() => {
      if (current === ticket && edit === editTicket) { localSavePending = false; localError = false; localStatus = localizeUi("Đã lưu trên máy"); }
    }, () => {
      if (current === ticket && edit === editTicket) { localSavePending = false; localError = true; localStatus = localizeUi("Không thể lưu trên máy. Phần vừa nhập có thể mất khi đóng ứng dụng."); }
    });
    // Review is explicit: never open an error panel or shrink the writing page while typing.
  }
  function closeReview() {
    checked = false;
    issues = [];
    if (restoreFocusAfterReview) {
      restoreFocusAfterReview = false;
      restoreEditorKeyboardFocus();
    }
  }
  async function pointTo(issue: CopyIssue) {
    closeReview();
    editorPage = Math.max(0, editorPages.findIndex((start, index) => issue.start >= start && issue.start < (editorPages[index + 1] ?? Infinity)));
    pageTurnPending = false;
    await tick();
    editor?.focus({ preventScroll: true });
    editor?.setSelectionRange(issue.start - editorPages[editorPage], issue.end - editorPages[editorPage]);
    editor?.scrollSelectionIntoView?.();
    caretPosition = issue.start;
  }
  async function goBlock(next: number, keepPreferred = false) {
    cancelAutoAdvance();
    if (!advancingSpeech) sampleSpeech?.stop?.();
    if (!chapter || next < 0 || next >= chapter.blocks.length || restarting || networkBusy) return;
    if (!keepPreferred) preferredSectionId = undefined;
    composing = false;
    const current = ticket;
    try {
      const selection = workspace.selectBlock(next);
      syncView();
      refreshEditor();
      await selection;
      if (current !== ticket) return;
      await tick();
      scheduleEditorReflow();
    } catch {
      if (current !== ticket) return;
      localError = true;
      localStatus = localizeUi("Không thể lưu trên máy. Hãy giữ màn hình này và thử lại.");
    }
  }
  async function copyReference(all = false) {
    if (!canPaste || !chapter) return;
    try {
      await navigator.clipboard.writeText(copySourceText(all ? chapter.blocks.join('\n\n') : chapter.blocks[block]));
      message = localizeUi(all ? 'Đã sao chép toàn bộ kinh mẫu của phẩm/quyển.' : 'Đã sao chép đoạn kinh mẫu.');
    } catch { message = localizeUi('Không thể truy cập clipboard. Bạn có thể chọn kinh mẫu và sao chép trực tiếp.'); }
  }
  async function pasteReference(pasted: string): Promise<boolean> {
    if (!canPaste || !chapter || !draft || normalizeCopyText(pasted) !== normalizeCopyText(chapter.blocks.join('\n\n'))) return false;
    if (restarting || networkBusy || composing) return true;
    const current = ticket;
    if (draft.texts.some(Boolean) && !await confirmCopyAction(localizeUi('Dán toàn bộ kinh mẫu sẽ thay bản chép trên máy của phẩm/quyển này. Tiếp tục?'))) return true;
    if (current !== ticket || !canPaste || !draft || !chapter || restarting || networkBusy || composing) return true;
    restarting = true; localSavePending = true;
    try {
      await workspace.replaceLocal({ ...$state.snapshot(draft), texts: chapter.blocks.map(copySourceText), block: 0 });
      if (current !== ticket) return true;
      syncView(); refreshEditor(); localError = false; localStatus = localizeUi('Đã lưu trên máy');
      message = localizeUi('Đã dán toàn bộ kinh mẫu vào các đoạn tương ứng trên máy. Chưa lưu lên hệ thống.');
      await tick(); scheduleEditorReflow();
    } catch { if (current === ticket) { localError = true; message = localizeUi('Chưa dán được toàn bộ kinh mẫu. Bản chép cũ vẫn được giữ nguyên.'); } }
    finally { if (current === ticket) { restarting = false; localSavePending = false; } }
    return true;
  }
  function login() {
    message = localizeUi("Bản chép đang tự lưu trên thiết bị. Vui lòng đăng nhập để lưu lên hệ thống. Đăng nhập xong, hãy bấm lưu lại.");
    window.dispatchEvent(new CustomEvent('quangtu:login-required'));
  }
  async function save(showSuccessDialog = true): Promise<boolean> {
    if (composing) {
      editor?.flushComposition();
      await tick();
    }
    if (!draft || loading || networkBusy || restarting || referenceNavigating) return false;
    if (!owner) { login(); return false; }
    if (!navigator.onLine) {
      message = localizeUi("Chưa có mạng. Bản chép vẫn ở trên máy. Hãy kết nối mạng và bấm Lưu lên hệ thống.");
      saveFeedback = { tone: 'error', title: localizeUi('Chưa thể lưu bản chép'), body: message };
      return false;
    }
    if (!draft.dirty) {
      message = draft.savedAt ? localizeUi("Bản hiện tại đã lưu lên hệ thống. Không có thay đổi mới.") : localizeUi("Chưa có nội dung mới để lưu lên hệ thống.");
      if (showSuccessDialog || !draft.savedAt) {
        saveFeedback = { tone: draft.savedAt ? 'success' : 'error', title: localizeUi(draft.savedAt ? 'Đã lưu bản chép' : 'Chưa thể lưu bản chép'), body: message };
      }
      return !!draft.savedAt;
    }
    const current = ticket, userId = owner;
    networkBusy = true; message = localizeUi("Đang lưu lên hệ thống…");
    try {
      const csrfToken = await requireBrowserCsrf();
      if (current !== ticket || owner !== userId) return false;
      const ack = await workspace.save({ userId, csrfToken });
      if (current !== ticket || owner !== userId) return false;
      syncView(); localError = false; localStatus = localizeUi("Đã lưu trên máy");
      message = draft?.dirty
        ? localizeUi("Đã lưu bản đã gửi lên hệ thống. Có thay đổi mới chỉ lưu trên máy; bấm lưu lần nữa để lưu phần mới.")
        : ack ? localizeUi('Đã lưu thành công trên máy chủ.') : localizeUi("Bản hiện tại đã lưu lên hệ thống.");
      if (showSuccessDialog) {
        saveFeedback = { tone: 'success', title: localizeUi('Đã lưu bản chép'), body: message };
      }
      if (ack && draft) {
        queryClient.setQueryData<CopyCloudSnapshot>(serverStateKeys.scriptureCopying.latest(userId), {
          sutraId: selected, chapter: chapterNumber, runId: draft.runId, sourceVersion: draft.sourceVersion,
          texts: [...draft.savedTexts], revision: ack.revision, savedAt: ack.savedAt,
          completedBlocks: chapter?.blocks.filter((source, index) => copyingTextCompletion(source, draft!.savedTexts[index]).accepted).length ?? 0,
          complete: !!chapter && copyingChapterCompletion(chapter.blocks, draft.savedTexts).accepted,
        });
        latestCopy = null;
      }
      await queryClient.invalidateQueries({ queryKey: serverStateKeys.scriptureCopying.chapter(userId, selected, chapterNumber), refetchType: 'none' });
      return !!draft?.savedAt && !draft?.dirty;
    } catch (error) {
      if (current !== ticket) return false;
      syncView();
      message = localizeUi("Chưa xác nhận lưu lên hệ thống. Bản chép vẫn được giữ trên máy. {0} Bấm lưu để thử lại.", error instanceof Error ? error.message : '');
      saveFeedback = { tone: 'error', title: localizeUi('Chưa thể lưu bản chép'), body: message };
      return false;
    } finally { if (current === ticket) { networkBusy = false; restarting = false; } }
  }
  async function adoptGuest() {
    if (!guestDraft || !draft || !owner || networkBusy || restarting || composing) return;
    if (draft.texts.some(Boolean)) { message = localizeUi("Tài khoản đã có bản chép trên máy. Bản khách được giữ riêng để tránh ghi đè."); return; }
    const current = ticket;
    if (!await confirmCopyAction(localizeUi("Tiếp tục bản chép khách trong tài khoản này? Thao tác này chỉ lưu trên máy; chưa gửi lên hệ thống."))) return;
    if (current !== ticket || !guestDraft || !draft || !owner || networkBusy || restarting || composing || draft.texts.some(Boolean)) return;
    restarting = true;
    try {
      const nextRunId = createCopyId();
      copyFormatSpans(guestDraft.runId, nextRunId, guestDraft.chapter);
      await workspace.replaceLocal({ ...$state.snapshot(guestDraft), bookRunId: draft.bookRunId, practiceRunId: guestDraft.practiceRunId ?? guestDraft.runId, runId: nextRunId, revision: 0, savedTexts: [], savedAt: null, pending: null });
      if (current !== ticket) return;
      syncView(); refreshEditor(); guestDraft = null; showGuestBanner = false; message = localizeUi("Đã nhận bản khách trên máy. Bấm Lưu lên hệ thống khi bạn muốn lưu vào tài khoản.");
    } catch { if (current === ticket) message = localizeUi("Không thể lưu bản khách vào bộ nhớ tài khoản. Bản khách vẫn được giữ nguyên."); }
    finally { if (current === ticket) restarting = false; }
  }
  async function keepSeparateCopy() {
    if (!draft || networkBusy || restarting || composing) return;
    const current = ticket;
    if (!await confirmCopyAction(localizeUi("Giữ nguyên nội dung trên máy thành một lượt chép riêng? Bản hệ thống cũ được giữ nguyên. Chỉ gửi lượt mới khi bạn bấm Lưu lên hệ thống."))) return;
    if (current !== ticket || !draft || networkBusy || restarting || composing) return;
    restarting = true;
    try {
      const nextRunId = createCopyId();
      copyFormatSpans(draft.runId, nextRunId, draft.chapter);
      await workspace.replaceLocal({ ...$state.snapshot(draft), practiceRunId: draft.practiceRunId ?? draft.runId, runId: nextRunId, revision: 0, savedTexts: [], savedAt: null, pending: null });
      if (current !== ticket) return;
      syncView(); message = localizeUi("Đã giữ thành lượt riêng trên máy. Chưa gửi lên hệ thống.");
    } catch { if (current === ticket) { localError = true; localStatus = localizeUi("Không thể lưu lượt riêng trên máy. Nội dung đang chép vẫn được giữ trên màn hình."); } }
    finally { if (current === ticket) restarting = false; }
  }
  async function listCloud(cursor = '') {
    if (!owner) { login(); return; }
    message = ''; cloudCursor = cursor;
    await tick();
    await cloud.refetch();
  }
  async function restore(runId: string) {
    if (!owner || !draft || networkBusy || restarting || composing) return;
    const current = ticket;
    if (!await confirmCopyAction(localizeUi("Mở bản hệ thống để tiếp tục? Bản đang chép trên máy sẽ được thay thế sau khi bạn xác nhận bản đã tải."))) return;
    if (current !== ticket || !owner || !draft || networkBusy || restarting || composing) return;
    networkBusy = true; restarting = true;
    try {
      const response = await fetchWithSessionRefresh(`/api/practice/copying?sutra=${selected}&chapter=${chapterNumber}&run=${encodeURIComponent(runId)}`, { credentials: 'include', cache: 'no-store' });
      const body = await response.json();
      if (!response.ok || !body.copy) throw new Error(body.error?.message ?? localizeUi("Không tìm thấy bản lưu."));
      if (current !== ticket) return;
      const copy = body.copy;
      const { loadCopyBook } = await import('$lib/browser/scripture-copying-sources');
      if (current !== ticket) return;
      const restoredBook = await loadCopyBook(selected, copy.sourceVersion);
      if (current !== ticket) return;
      if (!restoredBook) throw new Error(localizeUi("Bản này dùng phiên bản kinh khác; không thay bản trên máy."));
      const restoredChapter = restoredBook.chapters[chapterNumber - 1];
      if (!restoredChapter || !Array.isArray(copy.texts) || copy.texts.length !== restoredChapter.blocks.length || !copy.texts.every((value: unknown) => typeof value === 'string')) throw new Error(localizeUi('Bản lưu không hợp lệ; bản đang chép được giữ nguyên.'));
      const restoredSnapshot = await bookRuns.read(scope, restoredBook);
      if (current !== ticket) return;
      if (restoredSnapshot?.previousRuns.some(run => run.chapterRunIds.includes(copy.runId)) && restoredBook.version === book?.version) {
        archivePreview = { ...draft, runId: copy.runId, texts: copy.texts };
        message = localizeUi('Đây là bản của lượt trước. Chỉ mở để xem, không thay bản đang chép hoặc cộng lại công phu.');
        return;
      }
      if (!await confirmCopyAction(localizeUi("Đã tải được bản hệ thống. Thay bản đang chép trên máy bằng bản này?")) || current !== ticket || !draft) return;
      if (restoredBook.version !== book?.version) {
        await workspace.flushLocal();
        if (current !== ticket) return;
        let snapshot = await bookRuns.ensure(scope, restoredBook);
        if (current !== ticket) return;
        if (!snapshot.mode) {
          snapshot = await bookRuns.selectMode(scope, restoredBook, snapshot.runId, bookSnapshot?.mode ?? (legacyGhostEnabled ? 'ghost' : 'normal'));
          if (current !== ticket) return;
        }
        await workspace.open(scope, selected, chapterNumber, restoredBook.version, restoredChapter.blocks.length);
        if (current !== ticket) return;
        book = restoredBook; bookSnapshot = snapshot; syncView();
      } else if (bookSnapshot && !bookSnapshot.mode && copy.texts.some(Boolean)) {
        bookSnapshot = await bookRuns.selectMode(scope, restoredBook, bookSnapshot.runId, legacyGhostEnabled ? 'ghost' : 'normal');
        if (current !== ticket) return;
      }
      await workspace.replaceFromCloud({ ...draft!, runId: copy.runId, practiceRunId: copy.runId, texts: copy.texts, savedTexts: copy.texts, revision: copy.revision, savedAt: copy.savedAt, pending: null, block: 0 });
      if (current !== ticket) return;
      const currentBook = (await loadCopyBook(selected, undefined, restoredBook.version.startsWith('en-') ? 'en' : 'vi'))!;
      if (current !== ticket) return;
      await bookRuns.activateEdition(scope, currentBook, restoredBook.version);
      if (current !== ticket) return;
      syncView(); refreshEditor(); localStatus = localizeUi("Đã lưu trên máy"); localError = false; message = localizeUi("Đã mở bản hệ thống trên thiết bị này.");
    } catch (error) { if (current === ticket) message = error instanceof Error ? error.message : localizeUi("Không thể mở bản lưu."); }
    finally { if (current === ticket) { networkBusy = false; restarting = false; } }
  }
  function formatTime(value: string) { return new Date(value).toLocaleString(localizeUi.locale()); }
  let copyConfirmationPending = false;
  let approvedNavigationUrl: string | null = null;
  async function confirmCopyAction(prompt: string): Promise<boolean> {
    if (copyConfirmationPending) return false;
    copyConfirmationPending = true;
    try { return await confirmInApp(prompt); }
    finally { copyConfirmationPending = false; }
  }
  function localDepartureKey() {
    return draft ? JSON.stringify([scope, draft.runId, draft.texts, draft.pending]) : '';
  }
  function needsLeavePrompt() {
    return !!draft && (localError || localSavePending || (activeWriteVisited && draft.dirty && localDepartureKey() !== approvedLocalDeparture));
  }
  function finishLeaveChoice(choice: 'stay' | 'local' | 'save') {
    leaveChoiceOpen = false;
    const resolve = resolveLeaveChoice; resolveLeaveChoice = undefined; resolve?.(choice);
  }
  async function allowDeparture(): Promise<boolean> {
    if (networkBusy || restarting || leaveChoiceOpen || cloudChoiceOpen || copyConfirmationPending) return false;
    if (!needsLeavePrompt()) return true;
    cancelAutoAdvance();
    const current = ticket;
    leaveChoiceOpen = true;
    const choice = await new Promise<'stay' | 'local' | 'save'>(resolve => { resolveLeaveChoice = resolve; });
    if (current !== ticket || choice === 'stay') return false;
    if (choice === 'save') return save(false);
    try {
      await workspace.flushLocal();
      if (current !== ticket) return false;
      approvedLocalDeparture = localDepartureKey();
      localError = false; localSavePending = false;
      return true;
    } catch {
      if (current === ticket) { localError = true; message = localizeUi('Chưa lưu xong trên máy. Hãy giữ màn hình này và thử lại.'); }
      return false;
    }
  }
  beforeNavigate(navigation => {
    if (approvedNavigationUrl && navigation.to?.url.href === approvedNavigationUrl) {
      approvedNavigationUrl = null;
      return;
    }
    if (!needsLeavePrompt() && !networkBusy) return;
    navigation.cancel();
    // Trình duyệt sở hữu cảnh báo khi đóng/tải lại trang; không thể chờ hộp thoại bất đồng bộ.
    if (navigation.willUnload || !navigation.to) return;
    const current = ticket;
    const target = navigation.to.url.href;
    const delta = navigation.type === 'popstate' ? navigation.delta : undefined;
    void (async () => {
      if (!await allowDeparture() || current !== ticket) return;
      approvedNavigationUrl = target;
      if (delta) window.history.go(delta);
      else {
        try { await goto(target); }
        catch { approvedNavigationUrl = null; }
      }
    })();
  });
  onMount(() => {
    // Each visit starts with Bookerly; font changes apply to the current session.
    try {
      const savedSize = localStorage.getItem('tt_copy_font_size_v1');
      if (savedSize !== null) {
        const numeric = Number(savedSize);
        if (Number.isFinite(numeric)) editorFontSize = Math.max(14, Math.min(40, numeric));
      }
    } catch { /* Device preference only. */ }
    try {
      const savedSourceSize = localStorage.getItem('tt_copy_source_font_size_v1');
      if (savedSourceSize !== null) {
        const numeric = Number(savedSourceSize);
        if (Number.isFinite(numeric)) sourceFontSize = Math.max(12, Math.min(32, numeric));
      }
    } catch { /* Device preference only. */ }
    try { legacyGhostEnabled = localStorage.getItem('tt_copy_ghost_v1') === '1'; } catch { /* Device preference only. */ }
    try { practiceSync = createPracticeSyncClient(fetchWithSessionRefresh); }
    catch { /* Bộ nhớ công phu bị chặn không làm mất workspace IndexedDB độc lập. */ }
    store = createCopyStore();
    bookRuns = createCopyBookRuns(createCopyBookRunStore());
    workspace = createCopyWorkspace(store, sendCopyingSnapshot);
    try { showIntro = localStorage.getItem('tt_copy_notice_v1') !== '1'; } catch { /* The notice stays visible. */ }
    const choice = routineCopyChoice(new URL(window.location.href), owner || null);
    const bookChoice = COPYING_BOOKS.find(item => item.id === choice);
    if (bookChoice) selected = bookChoice.id;
    mounted = true;
    const beforeUnload = (event: BeforeUnloadEvent) => {
      if (needsLeavePrompt() || networkBusy) { event.preventDefault(); event.returnValue = ''; }
    };
    const flushOnHide = () => {
      if (document.visibilityState === 'hidden') void workspace.flushLocal().catch(() => undefined);
    };
    const flushOnPageHide = () => {
      void workspace.flushLocal().catch(() => undefined);
    };
    window.addEventListener('beforeunload', beforeUnload);
    document.addEventListener('visibilitychange', flushOnHide);
    window.addEventListener('pagehide', flushOnPageHide);
    return () => {
      practiceSync?.setSession({ authenticated: false, user: null, csrfToken: null });
      completionScores.clear(); lastSplit = undefined;
      ticket++; workspace.cancel(); 
      if (caretFollowFrame !== undefined) cancelAnimationFrame(caretFollowFrame);
      reflowSequence++;
      if (reflowFrame !== undefined) cancelAnimationFrame(reflowFrame);
      window.removeEventListener('beforeunload', beforeUnload);
      document.removeEventListener('visibilitychange', flushOnHide);
      window.removeEventListener('pagehide', flushOnPageHide);
      void queryClient.cancelQueries({ queryKey: serverStateKeys.scriptureCopying.all });
      queryClient.removeQueries({ queryKey: serverStateKeys.scriptureCopying.all });
    };
  });
  function dismissIntro() { showIntro = false; try { localStorage.setItem('tt_copy_notice_v1', '1'); } catch { /* Optional preference only. */ } }

  let step = $state<'choose' | 'guide' | 'mode' | 'ended' | 'write'>('choose');
  let activeWriteVisited = $state(false);
  $effect(() => {
    if (step === 'write') activeWriteVisited = true;
  });
  const selectedBookInfo = $derived(COPYING_BOOKS.find(item => item.id === selected));

  let progressRows = $state<Array<{ number: number; title: string } & ReturnType<typeof copyingChapterProgress>>>([]);
  let progressBusy = $state(false);
  let progressError = $state(false);
  const progressTotal = $derived(progressRows.reduce((sum, row) => sum + row.total, 0));
  const progressPercent = $derived(progressTotal ? Math.round(progressRows.reduce((sum, row) => sum + row.percent * row.total, 0) / progressTotal) : 0);
  $effect(() => {
    const selectedBook = book, principalScope = scope;
    progressRows = []; progressError = false; progressBusy = false;
    if (step !== 'choose' || !mounted || loading || !selectedBook || selectedBook.id !== selected) return;
    let cancelled = false;
    progressBusy = true;
    void (async () => {
      try {
        await workspace.flushLocal();
        const reuseSnapshot = bookSnapshot
          && bookSnapshot.drafts.length === selectedBook.chapters.length
          && bookSnapshot.drafts[0]?.sutraId === selectedBook.id
          && bookSnapshot.drafts[0]?.sourceVersion === selectedBook.version;
        const rows = reuseSnapshot
          ? selectedBook.chapters.map((item, idx) => ({
            number: item.number,
            title: item.title,
            ...copyingChapterProgress(item.blocks, bookSnapshot!.drafts[idx] ?? null),
          }))
          : await Promise.all(selectedBook.chapters.map(async item => {
            const stored = await store.read(copyDraftKey(principalScope, selectedBook.id, item.number, selectedBook.version));
            return { number: item.number, title: item.title, ...copyingChapterProgress(item.blocks, stored) };
          }));
        if (!cancelled) progressRows = rows;
      } catch { if (!cancelled) progressError = true; }
      finally { if (!cancelled) progressBusy = false; }
    })();
    return () => { cancelled = true; };
  });
  let sourceVisible = $state(true);
  let sourceToolsOpen = $state(false);
  let toolbarVisible = $state(true);
  let softKeyboardHidden = $state(false);
  let keyboardFocusProxy = $state<HTMLInputElement>();
  let preferredSectionId = $state<string | undefined>(undefined);
  function isTouchMobileDevice(): boolean {
    if (typeof window === 'undefined') return false;
    return isNativeApp() || window.matchMedia('(pointer:coarse)').matches || navigator.maxTouchPoints > 0;
  }
  function primeMobileKeyboardGesture() {
    if (isTouchMobileDevice() && keyboardFocusProxy) {
      keyboardFocusProxy.focus({ preventScroll: true });
    }
  }
  function releaseMobileKeyboardGesture() {
    if (keyboardFocusProxy && document.activeElement === keyboardFocusProxy) {
      keyboardFocusProxy.blur();
    }
  }
  function focusEditorForTyping(triggerNativeKeyboard = true) {
    if (softKeyboardHidden || step !== 'write' || !editor) return;
    const targetOffset = pageText.length;
    editor.focus({ preventScroll: true });
    editor.setSelectionRange(targetOffset, targetOffset);
    editor.followCaret();
    caretPosition = (editorPages[editorPage] ?? 0) + targetOffset;
    if (triggerNativeKeyboard && isTouchMobileDevice()) {
      void requestNativeSoftKeyboard();
    }
  }
  function toggleSoftKeyboard() {
    if (!softKeyboardHidden) {
      if (composing) editor?.flushComposition();
      softKeyboardHidden = true;
      editor?.blur();
      return;
    }
    flushSync(() => {
      softKeyboardHidden = false;
    });
    if (editor) {
      editor.focus({ preventScroll: true });
      const end = editor.getSelectionEnd() ?? pageText.length;
      editor.setSelectionRange(end, end);
      if (isTouchMobileDevice()) void requestNativeSoftKeyboard();
    }
  }
  let sourceTocOpen = $state(false);
  let sourceTocElement = $state<HTMLDialogElement>();
  let restoreFocusAfterToc = false;
  let restoreFocusAfterSheet = false;
  let restoreFocusAfterReview = false;
  function restoreEditorKeyboardFocus() {
    if (softKeyboardHidden || step !== 'write' || !editor) return;
    const end = editor.getSelectionEnd();
    editor.focus({ preventScroll: true });
    editor.setSelectionRange(end, end);
    void tick().then(() => {
      if (softKeyboardHidden || step !== 'write' || !editor) return;
      if (!editor.hasFocus()) {
        editor.focus({ preventScroll: true });
        editor.setSelectionRange(end, end);
      }
    });
  }
  function openSourceToc() {
    restoreFocusAfterToc = Boolean((editor?.hasFocus() || keyboardOpen) && !softKeyboardHidden);
    cancelAutoAdvance();
    if (composing) editor?.flushComposition();
    sourceTocOpen = true;
  }
  function closeSourceToc(shouldRestore = restoreFocusAfterToc) {
    restoreFocusAfterToc = false;
    // Close the native top layer while connected; Svelte removes the node before action teardown.
    if (sourceTocElement?.isConnected && sourceTocElement.open && typeof sourceTocElement.close === 'function') {
      sourceTocElement.close();
    }
    sourceTocOpen = false;
    if (shouldRestore) restoreEditorKeyboardFocus();
  }
  function openFontSheet() {
    restoreFocusAfterSheet = Boolean((editor?.hasFocus() || keyboardOpen) && !softKeyboardHidden);
    cancelAutoAdvance();
    if (composing) editor?.flushComposition();
    fontSheetOpen = true;
    sizeSheetOpen = false;
  }
  function closeFontSheet() {
    fontSheetOpen = false;
    if (restoreFocusAfterSheet) {
      restoreFocusAfterSheet = false;
      restoreEditorKeyboardFocus();
    }
  }
  function openSizeSheet() {
    restoreFocusAfterSheet = Boolean((editor?.hasFocus() || keyboardOpen) && !softKeyboardHidden);
    cancelAutoAdvance();
    if (composing) editor?.flushComposition();
    sizeSheetOpen = true;
    fontSheetOpen = false;
  }
  function closeSizeSheet() {
    sizeSheetOpen = false;
    if (restoreFocusAfterSheet) {
      restoreFocusAfterSheet = false;
      restoreEditorKeyboardFocus();
    }
  }
  $effect(() => {
    scope; selected; chapterNumber; book?.version; step;
    sourceTocOpen = false;
  });
  let editorToolsOpen = $state(false);
  const editorToolsLabel = $derived(localizeUi(editorToolsOpen ? 'Thu gọn' : 'Tùy chọn'));
  let sourceElement = $state<HTMLDivElement>();
  let sourceLayoutVersion = $state(0);
  let pinSourceToTop = $state(false);
  let sectionFollowStartOffset = $state(0);
  let lastFollowPanel: HTMLElement | undefined;
  let lastFollowTop = -1;
  $effect(() => {
    const panel = sourceElement;
    if (!panel || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => { lastFollowTop = -1; sourceLayoutVersion++; });
    observer.observe(panel);
    return () => observer.disconnect();
  });
  const chapterLayoutsForChapter = $derived.by(() => {
    if (!book || book.version.startsWith('en-')) return undefined;
    return book.layouts?.[chapterNumber - 1] ?? sourceLayouts[selected as keyof typeof sourceLayouts]?.[chapterNumber - 1];
  });
  const chapterAllSentences = $derived.by(() => {
    if (loading || !chapter || !draft || draft.sutraId !== selected || draft.chapter !== chapterNumber) return [];
    return copyingChapterSentences(chapter.blocks, chapterLayoutsForChapter);
  });
  const sourceSentences = $derived.by(() => {
    if (!chapter) return [];
    const source = chapter.blocks[block];
    const layout = chapterLayoutsForChapter?.[block];
    if (typeof source !== 'string') return [];
    return copyingSentences(chapter.blocks, block, layout ? copySourceLayoutLines(source, layout) : undefined);
  });
  const isContinuousNormal = $derived(!ghostEnabled && Boolean(chapter && draft));
  const isContinuousGhost = $derived(ghostEnabled && Boolean(chapter && draft && typeof workspace?.editChapter === 'function'));
  const chapterMaxLength = $derived(chapter ? chapter.blocks.reduce((sum, blk) => sum + blk.length * 2 + 1000, 0) : 20000);
  const referenceSections = $derived(book ? buildCopyReferenceSections(book) : []);
  const preferredReferenceSection = $derived(preferredSectionId ? referenceSections.find(item => item.id === preferredSectionId && item.chapter === chapterNumber) : undefined);
  const caretAtBlock = $derived.by(() => {
    if (!isContinuousNormal || loading || !chapter || !draft || draft.sutraId !== selected || draft.chapter !== chapterNumber) return null;
    const rawCaret = caretPosition ?? text.length;
    const anchor = effectiveAnchorBlock();
    const resolved = copyingBlockOffsetAtCaret(chapter.blocks, text, rawCaret, anchor, chapterCopySlices(chapter.blocks, text, anchor));
    if (preferredReferenceSection && !preferredReferenceSection.ranges.some(r => r.block === resolved.block)) {
      const sectionTyped = rawCaret >= sectionFollowStartOffset ? text.slice(sectionFollowStartOffset, rawCaret) : text.slice(0, rawCaret);
      const maxPreferredBlock = Math.max(...preferredReferenceSection.ranges.map(r => r.block));
      if (resolved.block > maxPreferredBlock && sectionTyped.trim()) {
        return resolved;
      }
      if (!sectionTyped.trim()) {
        return { block, typed: '' };
      }
      const sectionRanges = preferredReferenceSection.ranges;
      const sectionSources = sectionRanges.map(r => copySourceText(chapter.blocks[r.block] ?? '').slice(r.start, r.end));
      const sub = copyingBlockOffsetAtCaret(sectionSources, sectionTyped, sectionTyped.length, 0);
      return { block: sectionRanges[sub.block]?.block ?? block, typed: sub.typed };
    }
    if (block !== resolved.block && !(draft?.texts[block] ?? '') && (caretPosition === null || caretPosition >= text.length)) {
      return { block, typed: '' };
    }
    return resolved;
  });
  const activeFollowBlock = $derived(caretAtBlock?.block ?? block);
  const activeBlockSentences = $derived.by(() => {
    if (!isContinuousNormal || !chapter) return sourceSentences;
    const source = chapter.blocks[activeFollowBlock];
    const layout = chapterLayoutsForChapter?.[activeFollowBlock];
    if (typeof source !== 'string') return [];
    return copyingSentences(chapter.blocks, activeFollowBlock, layout ? copySourceLayoutLines(source, layout) : undefined);
  });
  const sourceWordLines = $derived(copyingSourceWordLines(activeBlockSentences));
  const followText = $derived(caretPosition === null ? text : text.slice(0, caretPosition));
  const activeFollowTyped = $derived(caretAtBlock?.typed ?? followText);
  const referenceActiveSource = $derived(
    speechState === 'playing' && readingSentence !== null && !isContinuousGhost
      ? { chapter: chapterNumber, block, sourceText: chapter ? copySourceText(chapter.blocks[block] ?? '') : '', sentences: sourceSentences }
      : { chapter: chapterNumber, block: activeFollowBlock, sourceText: chapter ? copySourceText(chapter.blocks[activeFollowBlock] ?? '') : '', sentences: activeBlockSentences }
  );
  const currentPosition = $derived.by(() => {
    const range = preferredReferenceSection?.ranges.find(r => r.block === activeFollowBlock);
    if (range && range.start > 0 && activeBlockSentences.length > 0) {
      const firstSentence = activeBlockSentences.findIndex((_, sentenceIndex) => {
        const offset = copyReferenceSourceOffset(referenceActiveSource, { sentence: sentenceIndex });
        return offset !== undefined && offset >= range.start;
      });
      if (firstSentence > 0) {
        const pos = copyingCursorPosition(activeBlockSentences.slice(firstSentence), activeFollowTyped);
        return { sentence: pos.sentence + firstSentence, word: pos.word };
      }
    }
    return copyingCursorPosition(activeBlockSentences, activeFollowTyped);
  });
  const currentSentence = $derived(currentPosition.sentence);
  const currentWord = $derived(currentPosition.word);
  // Kinh mẫu và Chữ mờ cùng theo nháp thực; ưu tiên mục Mục lục vừa chọn ở đoạn giao thoa.
  const activeReferenceSection = $derived(
    isContinuousGhost
      ? (findCopyReferenceSection(referenceSections, chapterNumber, block, preferredSectionId) ?? referenceSections[0])
      : findCopyReferenceSection(referenceSections, chapterNumber, activeFollowBlock, preferredSectionId, copyReferenceSourceOffset(
          referenceActiveSource, speechState === 'playing' && readingSentence !== null
            ? { sentence: readingSentence, word: readingWord } : currentPosition
        ))
  );
  const referenceSection = $derived(activeReferenceSection);
  const referenceIndex = $derived(Math.max(0, referenceSections.findIndex(item => item.id === referenceSection?.id)));
  const referenceNavigationReady = $derived(Boolean(book) && step === 'write' && !loading && !networkBusy && !restarting && !referenceNavigating && referenceSections.length > 0);
  const referenceCounter = $derived(localizeUi(
    COPYING_BOOKS.find(item => item.id === selected)?.unit === 'quyển' ? 'Quyển {0}/{1}' : 'Phẩm {0}/{1}',
    referenceIndex + 1, referenceSections.length,
  ));
  const referenceProjection = $derived(book && referenceSection
    ? projectCopyReferenceSection(book, referenceSection, book.version.startsWith('en-') ? undefined : sourceLayouts[selected as keyof typeof sourceLayouts])
    : { lines: [] });
  const ghostSectionSentences = $derived.by(() => {
    if (!ghostEnabled || !book || !chapter || book.id !== selected || !referenceSection || referenceSection.chapter !== chapterNumber) {
      return sourceSentences;
    }
    return copyReferenceSectionSentences(referenceProjection);
  });
  const speechWordLines = $derived(copyingSourceWordLines(isContinuousGhost && ghostSectionSentences.length ? ghostSectionSentences : sourceSentences));
  const sourceSentenceGroups = $derived(annotateCopyReferenceProjection(referenceProjection, referenceActiveSource).lines);
  const sectionCompletion = $derived.by(() => {
    if (!book || !referenceSection) return null;
    const curTexts = draft && draft.sutraId === selected && draft.chapter === referenceSection.chapter
      ? draft.texts : (bookSnapshot?.drafts[referenceSection.chapter - 1]?.texts ?? []);
    return copyingSectionCompletion(book, referenceSection, curTexts, cachedCompletion);
  });
  const sectionWordStats = $derived.by(() => {
    if (!book || !referenceSection || !sectionCompletion) return { typed: 0, total: 0 };
    const chBlocks = book.chapters[referenceSection.chapter - 1]?.blocks ?? [];
    return {
      typed: sectionCompletion.matched,
      total: sectionCompletion.total || chBlocks.reduce((s, b) => s + normalizeCopyText(b).split(' ').filter(Boolean).length, 0),
    };
  });
  const activeSectionComplete = $derived(Boolean(draft && sectionCompletion?.accepted));
  async function chooseReference(index: number) {
    const item = referenceSections[index];
    if (!book || !chapter || !item || !draft || book.id !== selected || draft.sutraId !== selected
      || draft.chapter !== chapterNumber || !referenceNavigationReady) return;
    const current = ticket, sequence = ++referenceNavigationSequence;
    const target: ReferenceNavigation = { scope, bookId: book.id, version: book.version, chapter: item.chapter, sectionId: item.id, sequence };
    const keepKeyboard = restoreFocusAfterToc && !softKeyboardHidden;
    referenceNavigating = true;
    closeSourceToc(false);
    if (!advancingSpeech) sampleSpeech.stop();
    cancelAutoAdvance();
    try {
      // Lưu nháp cũ trước khi đổi owner; không mang text của phẩm cũ sang phẩm mới.
      await workspace.flushLocal();
      if (current !== ticket || sequence !== referenceNavigationSequence || scope !== target.scope || selected !== target.bookId
        || book?.id !== target.bookId || book.version !== target.version || step !== 'write') return;
      localError = false;
      if (!ghostEnabled) {
        pinSourceToTop = true;
        sectionFollowStartOffset = chapterNumber === item.chapter ? text.length : 0;
        if (sourceElement) sourceElement.scrollTop = 0;
      }
      if (chapterNumber !== item.chapter) {
        preferredSectionId = item.id;
        pendingReferenceNavigation = target;
        latestCopy = null; latestNotice = '';
        onSelectChapter(item.chapter, keepKeyboard);
        return;
      }
      preferredSectionId = item.id;
      const nextBlock = copyReferenceDraftBlock(item, chapter.blocks, draft.texts, block);
      if (nextBlock === undefined) return;
      if (isContinuousGhost) {
        block = nextBlock;
        const selection = workspace.selectBlock(nextBlock);
        syncView();
        refreshEditor();
        editor?.resetScroll();
        await selection;
      } else if (!ghostEnabled && typeof workspace?.editChapter === 'function') {
        caretPosition = null;
        if (nextBlock !== block) {
          block = nextBlock;
          await workspace.selectBlock(nextBlock);
          syncView();
        }
      } else if (nextBlock !== block) {
        await goBlock(nextBlock, true);
      }
      if (current !== ticket || sequence !== referenceNavigationSequence || step !== 'write') return;
      lastFollowTop = -1; sourceLayoutVersion++;
      await tick();
      if (!ghostEnabled && sourceElement) sourceElement.scrollTop = 0;
      scheduleEditorReflow();
      if (keepKeyboard) restoreEditorKeyboardFocus();
    } catch {
      if (current === ticket) {
        localError = true;
        localStatus = localizeUi('Không thể lưu trên máy. Hãy giữ màn hình này và thử lại.');
      }
    } finally {
      if (sequence === referenceNavigationSequence) referenceNavigating = false;
    }
  }
  function referenceIsComplete(item: CopyReferenceSection): boolean {
    if (!book || book.id !== selected) return false;
    const chapterDraft = draft && draft.sutraId === selected && draft.chapter === item.chapter
      ? draft
      : bookSnapshot?.drafts[item.chapter - 1];
    if (!chapterDraft) return false;
    return copyingSectionCompletion(book, item, chapterDraft.texts).accepted;
  }
  let userFormatSpans = $state<UserFormatSpan[]>([]);
  let activeBold = $state(false);
  let activeItalic = $state(false);
  let caretFormatPinned = false;
  let loadedFormatKey = '';
  function formatSpansStorageKey(runId: string, chapterNum: number) {
    return `tt_copy_fmt_v1:${runId}:${chapterNum}`;
  }
  function loadFormatSpans(runId: string, chapterNum: number) {
    const key = formatSpansStorageKey(runId, chapterNum);
    if (key === loadedFormatKey) return;
    loadedFormatKey = key;
    activeBold = false; activeItalic = false; caretFormatPinned = false;
    try {
      const storage = getBrowserStorage();
      const raw = storage?.getItem(key);
      const parsed = raw ? JSON.parse(raw) : [];
      userFormatSpans = Array.isArray(parsed) ? parsed : [];
    } catch { userFormatSpans = []; }
  }
  function saveFormatSpans(spans: UserFormatSpan[]) {
    if (!draft?.runId || typeof window === 'undefined') return;
    try {
      const storage = getBrowserStorage();
      if (!storage) return;
      const key = formatSpansStorageKey(draft.runId, draft.chapter);
      if (spans.length) storage.setItem(key, JSON.stringify(spans));
      else storage.removeItem?.(key);
    } catch { /* Device preference only. */ }
  }
  function copyFormatSpans(fromRunId: string | undefined, toRunId: string, chapterNum: number) {
    if (!fromRunId || fromRunId === toRunId || typeof window === 'undefined') return;
    try {
      const storage = getBrowserStorage();
      const raw = storage?.getItem(formatSpansStorageKey(fromRunId, chapterNum));
      if (raw) storage?.setItem(formatSpansStorageKey(toRunId, chapterNum), raw);
    } catch { /* Device preference only. */ }
  }
  $effect(() => {
    const scopeKey = `${scope}:${selected}:${chapterNumber}:${draft?.runId ?? ''}`;
    if (!draft?.runId) {
      userFormatSpans = []; loadedFormatKey = ''; activeBold = false; activeItalic = false; caretFormatPinned = false;
    } else if (!isContinuousNormal) {
      void scopeKey; void block;
      userFormatSpans = []; loadedFormatKey = ''; activeBold = false; activeItalic = false; caretFormatPinned = false;
    } else {
      loadFormatSpans(draft.runId, draft.chapter);
    }
  });
  function toggleInlineFormat(field: 'bold' | 'italic') {
    if (ghostEnabled) return;
    if (composing) editor?.flushComposition();
    const pageStart = editorPages[editorPage] ?? 0;
    const sel = editor?.getSelection();
    const relStart = sel ? sel[0] : Math.max(0, (caretPosition ?? text.length) - pageStart);
    const relEnd = sel ? sel[1] : relStart;
    const start = pageStart + Math.min(relStart, relEnd);
    const end = pageStart + Math.max(relStart, relEnd);
    if (end > start) {
      const target = field === 'bold' ? !activeBold : !activeItalic;
      userFormatSpans = toggleFormatSpansRange(userFormatSpans, start, end, field, target);
      if (isContinuousNormal) saveFormatSpans(userFormatSpans);
      if (field === 'bold') activeBold = target;
      else activeItalic = target;
      caretFormatPinned = false;
      void tick().then(() => {
        editor?.focus({ preventScroll: true });
        editor?.setSelectionRange(relStart, relEnd);
      });
    } else {
      if (field === 'bold') activeBold = !activeBold;
      else activeItalic = !activeItalic;
      caretFormatPinned = true;
    }
  }
  function editorTextRuns(value: string): TypedRun[] {
    if (ghostEnabled) return formatTypedCopy(isContinuousGhost ? ghostSectionSentences : sourceSentences, value);
    const base: TypedRun[] = value.split('\n').map((lineText, index, lines) => ({
      text: index < lines.length - 1 ? `${lineText}\n` : lineText,
      line: index,
      align: 'justify',
      bold: false,
    }));
    return overlayUserFormatRuns(base, userFormatSpans);
  }
  const typedRuns = $derived.by(() => {
    let offset = 0;
    const start = editorPages[editorPage], end = editorPages[editorPage + 1] ?? text.length;
    return editorTextRuns(text).flatMap(run => {
      const left = Math.max(start, offset), right = Math.min(end, offset + run.text.length);
      const clipped = right > left ? [{ ...run, text: run.text.slice(left - offset, right - offset) }] : [];
      offset += run.text.length; return clipped;
    });
  });
  const fullGhostRuns = $derived(formatGhostRuns(isContinuousGhost ? ghostSectionSentences : sourceSentences));
  const canonicalGhostText = $derived(fullGhostRuns.map(run => run.text).join(''));
  const canonicalTraceEligible = $derived(ghostEnabled ? canonicalizeGhostPrefix(canonicalGhostText, text).matched : false);
  const canonicalGhostRuns = $derived.by(() => {
    if (!ghostEnabled) return [];
    if (continuousScroll) return fullGhostRuns;
    const start = editorPages[editorPage], end = editorPages[editorPage + 1] ?? Infinity;
    return clipGhostRuns(fullGhostRuns, start, end);
  });
  const ghostRuns = $derived.by(() => {
    if (!ghostEnabled) return [];
    const alignedRuns = (!text || canonicalGhostText.startsWith(text))
      ? fullGhostRuns
      : (alignGhostRuns(fullGhostRuns, text) ?? fullGhostRuns);
    if (continuousScroll) return alignedRuns;
    const start = editorPages[editorPage], end = editorPages[editorPage + 1] ?? Infinity;
    return clipGhostRuns(alignedRuns, start, end);
  });
  $effect(() => {
    void sourceLayoutVersion;
    const pinnedTop = pinSourceToTop && !ghostEnabled;
    const word = currentWord;
    const index = currentSentence, panel = sourceElement, fontSize = sourceFontSize, sentences = activeBlockSentences;
    if (step !== 'write' || !sourceVisible || !panel || !sentences.length) return;
    let cancelled = false, frame: number | undefined;
    void tick().then(() => {
      if (cancelled) return;
      frame = requestAnimationFrame(() => {
      if (sourceElement !== panel || activeBlockSentences !== sentences || currentSentence !== index || currentWord !== word || step !== 'write') return;
      if (pinnedTop) {
        panel.scrollTop = 0;
        lastFollowPanel = panel;
        lastFollowTop = 0;
        return;
      }
      const sentence = panel.querySelector<HTMLElement>('[data-copy-sentence="' + index + '"]');
      if (!sentence) return;
      const anchor = sentence.querySelector<HTMLElement>('[data-copy-word="' + word + '"]') ?? sentence;
      const bounds = panel.getBoundingClientRect(), rect = anchor.getBoundingClientRect();
      const margin = Math.min(fontSize, panel.clientHeight * 0.15);
      if (rect.top >= bounds.top + margin && rect.bottom <= bounds.bottom - margin) return;
      const offset = panel.clientHeight < fontSize * 4
        ? Math.max(0, (panel.clientHeight - rect.height) / 2)
        : panel.clientHeight * 0.25;
      const top = Math.max(0, Math.min(panel.scrollHeight - panel.clientHeight,
        panel.scrollTop + rect.top - bounds.top - offset));
      if (Math.abs(panel.scrollTop - top) < 1) return;
      lastFollowPanel = panel; lastFollowTop = top;
      const instant = keyboardOpen || window.matchMedia('(max-width:700px)').matches || window.matchMedia('(prefers-reduced-motion: reduce)').matches || Math.abs(top - panel.scrollTop) > panel.clientHeight * 2;
      if (instant) panel.scrollTop = top;
      else panel.scrollTo({ top, behavior: uiScrollBehavior() });
      });
    });
    return () => { cancelled = true; if (frame !== undefined) cancelAnimationFrame(frame); };
  });
  $effect(() => {
    if (speechState !== 'playing' || readingSentence === null || !sourceVisible || !sourceElement) return;
    const targetIdx = readingSentence;
    const panel = sourceElement;
    const sentence = panel.querySelector<HTMLElement>('[data-copy-sentence="' + targetIdx + '"]');
    if (!sentence) return;
    const anchor = readingWord !== undefined ? (sentence.querySelector<HTMLElement>('[data-copy-word="' + readingWord + '"]') ?? sentence) : sentence;
    const bounds = panel.getBoundingClientRect(), rect = anchor.getBoundingClientRect();
    if (rect.top >= bounds.top + bounds.height * 0.15 && rect.bottom <= bounds.bottom - bounds.height * 0.25) return;
    const top = Math.max(0, Math.min(panel.scrollHeight - panel.clientHeight, panel.scrollTop + rect.top - bounds.top - panel.clientHeight * 0.3));
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    panel.scrollTo({ top, behavior: reduced ? 'auto' : uiScrollBehavior() });
  });
  let optionsOpen = $state(false);
  let keyboardOpen = $state(false);
  let writingViewportHeight = $state(0);
  const normalKeyboard = $derived(!ghostEnabled && keyboardOpen);
  let fullscreen = $state(false);
  let fullscreenAvailable = $state(false);
  function isIosWebView(): boolean {
    if (nativePlatform() === 'ios') return true;
    if (typeof window === 'undefined') return false;
    const win = window as { webkit?: { messageHandlers?: unknown } };
    return document.documentElement.dataset.nativeApp === 'true' && Boolean(win.webkit?.messageHandlers);
  }
  function canRequestFullscreen(): boolean {
    // iOS WebKit fullscreen puts its controls and the cutout over the writing header.
    // Native Android handles system bars without DOM fullscreen so IME resize/show stays reliable.
    return !isIosWebView() && nativePlatform() !== 'android' && Boolean(document.fullscreenEnabled && document.documentElement.requestFullscreen);
  }
  async function toggleFullscreen() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch { message = localizeUi('Trình duyệt chưa cho phép mở toàn màn hình.'); }
  }
  let authOpen = $state(false);
  async function toggleOptions() {
    optionsOpen = !optionsOpen;
    if (optionsOpen) cancelAutoAdvance();
    await tick();
    const target = optionsOpen ? document.querySelector<HTMLElement>('#copy-options button') : Array.from(document.querySelectorAll<HTMLElement>('[data-copy-options-trigger]')).find(button => button.getClientRects().length);
    target?.focus({ preventScroll: true });
  }
  let selectionTitle = $state<HTMLHeadingElement>();
  let preparationTitle = $state<HTMLHeadingElement>();
  let writingTitle = $state<HTMLHeadingElement>();
  async function prepareCopying(id?: CopyBookId) {
    if (!mounted || networkBusy || restarting) return;
    if (id) { latestCopy = null; latestNotice = ''; selected = id; chapterNumber = 1; }
    step = 'guide'; optionsOpen = false;
    await tick(); preparationTitle?.focus();
  }
  $effect(() => {
    if (!mounted || step === 'write') return;
    document.dispatchEvent(new CustomEvent('qts:practice-header', {
      detail: { active: true, title: localizeUi('Chép kinh'), onBack: step === 'guide' || step === 'mode' || step === 'ended' ? chooseAgain : () => void goto('/tu-tap') },
    }));
    return () => document.dispatchEvent(new CustomEvent('qts:practice-header', { detail: { active: false } }));
  });
  async function beginWriting() {
    if (loading || !chapter || !draft || networkBusy) return;
    if (latestCopy) {
      const current = ticket, copy = latestCopy;
      cloudChoiceOpen = true;
      const openCloud = await new Promise<boolean>(resolve => { resolveCloudChoice = resolve; });
      if (current !== ticket) return;
      latestCopy = null;
      if (openCloud) {
        restarting = true;
        try { await openLatestCopy(copy, current); }
        catch { if (current === ticket) { latestCopy = copy; latestNotice = localizeUi('Chưa mở được bản lưu. Nháp trên máy được giữ nguyên.'); } return; }
        finally { if (current === ticket) restarting = false; }
        if (current !== ticket) return;
      } else latestNotice = localizeUi('Tiếp tục nháp trên thiết bị. Chưa gửi phần mới lên máy chủ.');
    }
    if (!bookSnapshot?.mode) {
      releaseMobileKeyboardGesture();
      pendingMode = ''; step = 'mode';
      await tick(); modeTitle?.focus({ preventScroll: true });
      return;
    }
    // Request within the button gesture, before tick consumes user activation.
    if (canRequestFullscreen() && !document.fullscreenElement) {
      void document.documentElement.requestFullscreen().catch(() => {});
    }
    flushSync(() => {
      softKeyboardHidden = false;
      continuousScroll = true;
      step = 'write'; optionsOpen = false; sourceToolsOpen = false; editorToolsOpen = false;
      approvedLocalDeparture = '';
      if (latestNotice) message = latestNotice;
    });
    focusEditorForTyping(true);
    await tick();
    if (step === 'write' && !softKeyboardHidden && editor && !editor.hasFocus()) {
      focusEditorForTyping(true);
    }
    scheduleEditorReflow();
  }
  function primeChapterTransitionView(nextChapter: number, targetSectionId?: string) {
    const sameBook = Boolean(book && book.id === selected);
    const nextBlocks = sameBook ? (book!.chapters[nextChapter - 1]?.blocks ?? []) : [];
    const cachedTexts = sameBook ? (bookSnapshot?.drafts[nextChapter - 1]?.texts ?? []) : [];
    if (ghostEnabled && sameBook && nextBlocks.length) {
      const sec = findCopyReferenceSection(referenceSections, nextChapter, 0, targetSectionId);
      text = cachedTexts.length ? joinSectionCopyBlocks(nextBlocks, cachedTexts, sec?.ranges) : '';
    } else {
      text = cachedTexts.length ? joinChapterCopyBlocks(cachedTexts) : '';
    }
    acceptedText = text;
    issues = [];
    checked = false;
    editorPages = [0];
    editorPage = 0;
    pageTurnPending = false;
    archivePreview = null;
    caretPosition = null;
    editor?.resetScroll();
  }
  function onSelectChapter(nextChapter: number, keepFocus = false) {
    if (chapterNumber === nextChapter) return;
    if (composing) editor?.flushComposition();
    latestCopy = null; latestNotice = '';
    if (!pendingReferenceNavigation) preferredSectionId = undefined;
    if (keepFocus || editor?.hasFocus() || keyboardOpen) {
      focusAfterChapter = { scope, book: selected, chapter: nextChapter };
    }
    block = 0;
    primeChapterTransitionView(nextChapter, pendingReferenceNavigation?.chapter === nextChapter ? pendingReferenceNavigation.sectionId : preferredSectionId);
    chapterNumber = nextChapter;
  }
  async function chooseAgain() {
    if (networkBusy || restarting) return;
    if (!await allowDeparture()) return;
    cancelAutoAdvance();
    step = 'choose'; optionsOpen = false;
    await tick(); selectionTitle?.focus({ preventScroll: true });
  }
  function writingKeys(event: KeyboardEvent) {
    if (step !== 'write' || event.isComposing || authOpen || checked || cloudChoiceOpen || leaveChoiceOpen || finishChoiceOpen || completionDialogOpen || saveFeedback) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      if (optionsOpen) void toggleOptions(); else void chooseAgain();
      return;
    }
    if (event.key !== 'Tab') return;
    const root = (optionsOpen ? document.getElementById('copy-options') : event.currentTarget) as HTMLElement;
    const controls = [...root.querySelectorAll<HTMLElement>('button:not(:disabled),select:not(:disabled),textarea:not(:disabled),a[href],[tabindex="0"]')].filter(node => node.getClientRects().length > 0);
    const first = controls[0], last = controls[controls.length - 1];
    if (event.shiftKey && (document.activeElement === first || document.activeElement === writingTitle)) { event.preventDefault(); last?.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
  }
  $effect(() => {
    if (step !== 'write') return;
    const releaseScroll = lockBodyScroll();
    fullscreenAvailable = canRequestFullscreen();
    const fullscreenChanged = () => { fullscreen = Boolean(document.fullscreenElement); };
    fullscreenChanged();
    document.addEventListener('fullscreenchange', fullscreenChanged);
    document.body.classList.add('copying-workspace-open');
    const shellElements = [...document.querySelectorAll<HTMLElement>('.qts-header,.qts-nav,.tt-topbar,.qts-bottom-nav,[data-guest-notice-banner],.qts-footer,.pt-mini-player,.pt-mp-restore-float')];
    const previousInert = shellElements.map(node => node.inert);
    shellElements.forEach(node => { node.inert = true; });
    const authChanged = (event: Event) => {
      authOpen = Boolean((event as CustomEvent<{ open: boolean }>).detail?.open);
      document.body.classList.toggle('copying-auth-open', authOpen);
      shellElements.forEach((node, index) => {
        if (node.matches('.qts-header,.qts-nav,.tt-topbar')) node.inert = authOpen ? previousInert[index] : true;
      });
    };
    window.addEventListener('quangtu:login-modal-state', authChanged);
    const viewport = window.visualViewport;
    const ios = nativePlatform() === 'ios'
      || (document.documentElement.dataset.nativeApp === 'true' && Boolean((window as { webkit?: { messageHandlers?: unknown } }).webkit?.messageHandlers));
    const coarsePointer = window.matchMedia('(pointer:coarse)');
    let fullHeight = Math.max(window.innerHeight, viewport?.height ?? 0);
    let lastViewport = '';
    let prevHeight = viewport?.height ?? window.innerHeight;
    let prevKeyboardOpen = keyboardOpen;
    const update = () => {
      const height = viewport?.height ?? window.innerHeight;
      const editing = Boolean(document.activeElement?.closest('#copy-text'));
      if (!editing) fullHeight = Math.max(fullHeight, window.innerHeight, height);
      const touchKeyboard = coarsePointer.matches || navigator.maxTouchPoints > 0;
      const nextKeyboardOpen = touchKeyboard && editing && fullHeight - height > 120;
      // WKWebView đã phản ánh độ dịch bàn phím trong body; bù một lần để giữ vùng chép ở đầu màn hình.
      const top = ios ? -document.body.getBoundingClientRect().top : (viewport?.offsetTop ?? 0);
      const signature = `${height}:${top}:${window.innerWidth}:${nextKeyboardOpen}`;
      if (signature === lastViewport) return;
      const heightChanged = Math.abs(height - prevHeight) > 4 || nextKeyboardOpen !== prevKeyboardOpen;
      lastViewport = signature;
      prevHeight = height;
      prevKeyboardOpen = nextKeyboardOpen;
      writingViewportHeight = height;
      keyboardOpen = nextKeyboardOpen;
      document.documentElement.style.setProperty('--copy-viewport-height', (viewport?.height ?? window.innerHeight) + 'px');
      document.documentElement.style.setProperty('--copy-viewport-top', top + 'px');
      lastFollowTop = -1;
      sourceLayoutVersion++;
      void tick().then(() => { followEditorCaret(heightChanged); scheduleEditorReflow(); });
    };
    untrack(update);
    viewport?.addEventListener('resize', update);
    viewport?.addEventListener('scroll', update);
    if (ios) window.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    coarsePointer.addEventListener('change', update);
    document.addEventListener('focusin', update);
    document.addEventListener('focusout', update);
    return () => {
      releaseScroll();
      document.removeEventListener('fullscreenchange', fullscreenChanged);
      if (document.fullscreenElement === document.documentElement) void document.exitFullscreen().catch(() => {});
      document.body.classList.remove('copying-workspace-open', 'copying-auth-open');
      window.removeEventListener('quangtu:login-modal-state', authChanged);
      shellElements.forEach((node, index) => { node.inert = previousInert[index]; });
      document.documentElement.style.removeProperty('--copy-viewport-height');
      document.documentElement.style.removeProperty('--copy-viewport-top');
      viewport?.removeEventListener('resize', update);
      viewport?.removeEventListener('scroll', update);
      if (ios) window.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
      coarsePointer.removeEventListener('change', update);
      document.removeEventListener('focusin', update);
      document.removeEventListener('focusout', update);
    };
  });

</script>

<svelte:head><title>{localizeUi("Chép kinh — Tu Tập Phật Pháp")}</title><meta name="description" content={localizeUi("Tự tay chép kinh, rà soát sai thiếu và tự lưu trên thiết bị. Chỉ lưu lên tài khoản khi bạn bấm lưu.")} /></svelte:head>

<div class="copy-page" data-paper={theme.paper} class:copy-writing={step === 'write'} class:copy-ios={step === 'write' && isIosWebView()} class:keyboard-open={keyboardOpen} class:normal-keyboard={normalKeyboard} class:normal-keyboard-short={normalKeyboard && writingViewportHeight < 420} class:normal-keyboard-tiny={normalKeyboard && writingViewportHeight < 300} style:--copy-line-height={lineSpacing} data-testid="copying-page" data-practice-route-back={step !== 'write' ? true : undefined} role={step === 'write' ? 'dialog' : undefined} aria-modal={step === 'write' ? true : undefined} aria-label={step === 'write' ? localizeUi('Không gian chép kinh') : undefined} tabindex="-1" onkeydown={writingKeys}>
  <input bind:this={keyboardFocusProxy} class="sr-keyboard-proxy" type="text" inputmode="text" tabindex="-1" aria-hidden="true" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" />
  {#if step === 'choose'}
    <header class="choose-header"><span class="eyebrow">{localizeUi("TỪNG CHỮ CHUYÊN TÂM")}</span><h1 bind:this={selectionTitle} tabindex="-1">{localizeUi("Chép kinh")}</h1><p>{localizeUi("Chọn một bộ kinh, dành một khoảng lặng để tự tay chép lời kinh.")}</p></header>
    <ol class="stepper" aria-label={localizeUi('Các bước chép kinh')}><li aria-current="step"><span>1</span>{localizeUi('Chọn kinh')}</li><li><span>2</span>{localizeUi('Hướng dẫn')}</li><li><span>3</span>{localizeUi('Chép kinh')}</li></ol>
    <section class="selection-section" aria-labelledby="choose-sutra-title">
      <h2 id="choose-sutra-title">{localizeUi('Bạn muốn chép bộ kinh nào?')}</h2>
      <nav class="books" aria-label={localizeUi("Chọn bộ kinh")}>
        {#each COPYING_BOOKS as item, index}
          <button type="button" class:active={selected === item.id} aria-pressed={selected === item.id} disabled={!mounted || loading || networkBusy} onclick={() => void prepareCopying(item.id)}>
            <span class="book-number">0{index + 1}</span><strong>{localizeUi(item.title)}</strong><small>{item.count} {localizeUi(item.unit)}</small>
            {#if selected === item.id}<Check size={18} class="selected-mark" aria-hidden="true" />{/if}
          </button>
        {/each}
      </nav>
      <div class="chapter-choice-card">
        <div class="chapter-choice"><label for="copy-chapter">{localizeUi("Phẩm / quyển")}</label><select id="copy-chapter" disabled={loading || networkBusy} value={chapterNumber} onchange={e => onSelectChapter(Number(e.currentTarget.value))}>{#if book}{#each book.chapters as item (item.number)}<option value={item.number}>{item.title}</option>{/each}{/if}</select></div>
        <section class="selection-progress" aria-labelledby="copy-progress-title" aria-busy={loading || progressBusy}>
          <h2 id="copy-progress-title" class="sr-only">{localizeUi('Tiến độ chép kinh')}</h2>
          <button class="progress-row" type="button" title={book?.title} disabled={loading || progressBusy || progressError || localError || !draft || networkBusy} onclick={() => void prepareCopying()}>
            <span>{book?.title || localizeUi('Tiến độ chép kinh')}</span><strong>{loading || progressBusy ? '…' : progressError || localError ? '—' : progressPercent + '%'}</strong>
          </button>
          <div class="progress-rail" aria-hidden="true"><span style:width={(loading || progressBusy || progressError || localError ? 0 : progressPercent) + '%'}></span></div>
          {#if progressError || localError}<span class="sr-only" role="status">{localizeUi('Chưa đọc được tiến độ trên thiết bị. Bản chép được giữ nguyên.')}</span>{/if}
        </section>
        {#if latestNotice}<p class="resume-note" role="status">{latestNotice}</p>{/if}
        {#if loading}<p role="status" class="muted">{localizeUi("Đang mở bản chép trên máy…")}</p>{:else if localError}<p role="alert" class="error">{localStatus}</p>{:else if draft?.texts.some(Boolean)}<p class="resume-note">{localizeUi('Có bản chép trên máy · Tiếp tục từ đoạn {0}', block + 1)}</p>{/if}
      </div>
      <button class="primary start-copying" data-testid="start-copying" type="button" disabled={loading || !chapter || !draft || networkBusy} onclick={() => void prepareCopying()}><BookOpen size={20} aria-hidden="true" />{localizeUi('Xem hướng dẫn và tiếp tục')}<ChevronRight size={19} aria-hidden="true" /></button>
      <p class="selection-hint">{localizeUi('Tự lưu trên thiết bị. Đăng nhập khi bạn muốn lưu vào tài khoản.')}</p>
    </section>
    {#if showIntro}<aside class="notice" aria-labelledby="copy-notice-title"><div class="notice-body"><h2 id="copy-notice-title">{localizeUi("Bản chép được lưu ở đâu?")}</h2><p>{localizeUi(COPY_NOTICE)}</p></div><button type="button" onclick={dismissIntro}>{localizeUi("Đã hiểu")}</button></aside>{/if}
  {:else if step === 'mode'}
    <header class="choose-header"><h1 bind:this={modeTitle} tabindex="-1">{localizeUi('Chọn cách chép kinh')}</h1><p class="copy-book-title">{selectedBookInfo ? localizeUi(selectedBookInfo.title) : ''}</p></header>
    <section class="selection-section mode-selection" aria-labelledby="copy-mode-legend">
      <p>{localizeUi('Mỗi lượt chép sử dụng một chế độ. Muốn đổi chế độ, hãy kết thúc lượt hiện tại và bắt đầu lại từ đầu.')}</p>
      <fieldset disabled={loading || restarting || networkBusy}><legend id="copy-mode-legend">{localizeUi('Chế độ chép')}</legend><div class="copy-mode-options">
        <label class="copy-mode-choice"><input type="radio" name="copy-mode" aria-label={localizeUi('Chép chữ thường')} value="normal" bind:group={pendingMode} /><span><strong>{localizeUi('Chép chữ thường')}</strong><span>{localizeUi('Tự do gõ chữ và xuống dòng. Kinh mẫu theo từ bạn gõ, kể cả không dấu.')}</span></span></label>
        <label class="copy-mode-choice"><input type="radio" name="copy-mode" aria-label={localizeUi('Chép chữ mờ')} value="ghost" bind:group={pendingMode} /><span><strong>{localizeUi('Chép chữ mờ')}</strong><span>{localizeUi('Gõ theo chữ gợi ý. Bố cục, dấu cách và xuống dòng theo kinh mẫu.')}</span></span></label>
      </div></fieldset>
      {#if message}<p class="error" role="alert">{message}</p>{/if}
      <button class="primary start-copying" type="button" disabled={!pendingMode || loading || restarting || networkBusy} onclick={() => void selectCopyMode()}>{localizeUi(restarting ? 'Đang mở bản chép…' : 'Bắt đầu chép')}</button>
    </section>
  {:else if step === 'ended'}
    <header class="choose-header"><h1 bind:this={modeTitle} tabindex="-1">{localizeUi('Đã kết thúc lượt chép')}</h1><p>{localizeUi('Bản cũ được giữ để xem lại. Lượt mới bắt đầu từ đầu và được chọn lại chế độ.')}</p></header>
    <section class="selection-section ended-copying">{#if localError}<p role="alert" class="error">{localStatus}</p>{/if}<button class="primary" type="button" disabled={loading || restarting || networkBusy} onclick={() => void startAfterFinish()}>{localizeUi('Bắt đầu lượt mới')}</button></section>
  {:else if step === 'guide'}
    <header class="choose-header"><span class="eyebrow">{localizeUi('BƯỚC 2 · CHUẨN BỊ')}</span><h1 bind:this={preparationTitle} tabindex="-1">{localizeUi('Hướng dẫn trước khi chép kinh')}</h1><p class="copy-book-title">{selectedBookInfo ? localizeUi(selectedBookInfo.title) : ''}</p></header>
    <ol class="stepper" aria-label={localizeUi('Các bước chép kinh')}><li><span>1</span>{localizeUi('Chọn kinh')}</li><li aria-current="step"><span>2</span>{localizeUi('Hướng dẫn')}</li><li><span>3</span>{localizeUi('Chép kinh')}</li></ol>
    <CopyingPreparation />
    <section class="selection-section" aria-labelledby="copy-preparation-book">
      <h2 id="copy-preparation-book">{selectedBookInfo ? localizeUi(selectedBookInfo.title) : ''}</h2>
      <div class="chapter-choice"><label for="copy-chapter">{localizeUi('Phẩm / quyển')}</label><select id="copy-chapter" disabled={networkBusy} value={chapterNumber} onchange={e => onSelectChapter(Number(e.currentTarget.value))}>{#if book}{#each book.chapters as item}<option value={item.number}>{item.title}</option>{/each}{/if}</select></div>
      {#if loading}<p role="status" class="muted">{localizeUi('Đang mở bản chép trên máy…')}</p>{:else if localError}<p role="alert" class="error">{localStatus}</p>{:else if draft?.texts.some(Boolean)}<p class="resume-note">{localizeUi('Có bản chép trên máy · Tiếp tục từ đoạn {0}', block + 1)}</p>{/if}
      <button class="primary start-copying" data-testid="confirm-copying-guide" type="button" disabled={loading || !chapter || !draft || networkBusy} onclick={beginWriting}><PenLine size={20} aria-hidden="true" />{localizeUi('Tôi đã đọc, tiếp tục chép')}<ChevronRight size={19} aria-hidden="true" /></button>
      {#if latestNotice}<p class="resume-note" role="status">{latestNotice}</p>{/if}
      <p class="selection-hint">{localizeUi('Tự lưu trên thiết bị. Đăng nhập khi bạn muốn lưu vào tài khoản.')}</p>
    </section>
  {:else}
    <header class="writing-bar" inert={optionsOpen}>
      <button class="icon-button" type="button" aria-label={localizeUi('Đổi kinh hoặc phẩm')} title={localizeUi('Đổi kinh hoặc phẩm')} disabled={networkBusy || referenceNavigating} onclick={chooseAgain}><ChevronLeft size={22} aria-hidden="true" /></button>
      <div class="writing-title">
        <span class="sr-only">{localizeUi('BƯỚC 3 · CHÉP KINH')}</span>
        <h1 bind:this={writingTitle} tabindex="-1">{localizeUi('Chép kinh')} · {localizeUi(ghostEnabled ? 'Chữ mờ' : 'Chữ thường')}</h1>
        <p title={book?.title} class:normal-keyboard-context={normalKeyboard}><span class="normal-keyboard-book">{book?.title}</span></p>
      </div>
      <div class="writing-actions">
        {#if fullscreenAvailable}<button class="icon-button fullscreen-button" type="button" title={localizeUi(fullscreen ? 'Thoát toàn màn hình' : 'Toàn màn hình')} aria-label={localizeUi(fullscreen ? 'Thoát toàn màn hình' : 'Toàn màn hình')} onclick={toggleFullscreen}>{#if fullscreen}<Minimize size={19} aria-hidden="true" />{:else}<Maximize size={19} aria-hidden="true" />{/if}</button>{/if}
        <button class="icon-button toolbar-toggle-btn" type="button" class:active={toolbarVisible} disabled={networkBusy || referenceNavigating} aria-label={localizeUi('Công cụ bản chép')} title={localizeUi('Công cụ bản chép')} aria-expanded={toolbarVisible} aria-pressed={toolbarVisible} aria-controls="copy-toolbar-drawer" onpointerdown={event => { if (editor?.hasFocus()) event.preventDefault(); }} onclick={() => toolbarVisible = !toolbarVisible}><Wrench size={18} strokeWidth={1.9} aria-hidden="true" /></button>
        <button class="icon-button" type="button" disabled={networkBusy || referenceNavigating} aria-label={localizeUi('Tùy chọn và bản đã lưu')} title={localizeUi('Tùy chọn và bản đã lưu')} data-copy-options-trigger aria-expanded={optionsOpen} aria-controls="copy-options" onclick={toggleOptions}><Settings size={20} strokeWidth={1.8} aria-hidden="true" /></button>
        <button class="primary save-button top-save-button" type="button" aria-label={networkBusy ? localizeUi('Đang lưu lên máy chủ') : localizeUi('Lưu lên máy chủ')} aria-busy={networkBusy} disabled={loading || !draft || networkBusy || restarting || referenceNavigating} onclick={() => void save()}><Save size={16} aria-hidden="true" /><span>{localizeUi(networkBusy ? 'Lưu…' : 'Lưu')}</span></button>
      </div>
    </header>
    {#if toolbarVisible}
      <div id="copy-toolbar-drawer" class="toolbar-drawer" inert={optionsOpen}>
        {#if !ghostEnabled}
          <div class="editor-tools normal-tools tools-open" id="copy-editor-tools" role="toolbar" aria-label={localizeUi('Công cụ bản chép')}>
            <button
              type="button"
              class="tool-btn is-compact tool-font font-select-btn"
              aria-label={localizeUi('Phông chữ: {0}', currentFontOption.name)}
              title={localizeUi('Phông chữ: {0}', currentFontOption.name)}
              aria-haspopup="dialog"
              aria-expanded={fontSheetOpen}
              onpointerdown={event => { if (editor?.hasFocus()) event.preventDefault(); }}
              onclick={openFontSheet}
            >
              <span class="tool-chip"><span class="btn-text">{currentFontOption.short}</span><ChevronDown size={11} aria-hidden="true" /></span>
            </button>
            <button
              type="button"
              class="tool-btn is-compact tool-size size-select-btn"
              aria-label={localizeUi('Cỡ chữ bản chép: {0}px', editorFontSize)}
              aria-haspopup="dialog"
              aria-expanded={sizeSheetOpen}
              onpointerdown={event => { if (editor?.hasFocus()) event.preventDefault(); }}
              onclick={openSizeSheet}
            >
              <span class="tool-chip"><span class="btn-text">{editorFontSize}</span><ChevronDown size={11} aria-hidden="true" /></span>
            </button>
            <button
              type="button"
              class="tool-btn is-compact tool-square editor-fmt-btn editor-fmt-bold"
              class:active={activeBold}
              aria-pressed={activeBold}
              aria-label={localizeUi('Chữ đậm')}
              title={localizeUi('Chữ đậm')}
              onpointerdown={event => { if (editor?.hasFocus()) event.preventDefault(); }}
              onmousedown={event => { if (editor?.hasFocus()) event.preventDefault(); }}
              onclick={() => toggleInlineFormat('bold')}
            ><span class="tool-chip"><strong>B</strong></span></button>
            <button
              type="button"
              class="tool-btn is-compact tool-square editor-fmt-btn editor-fmt-italic"
              class:active={activeItalic}
              aria-pressed={activeItalic}
              aria-label={localizeUi('Chữ nghiêng')}
              title={localizeUi('Chữ nghiêng')}
              onpointerdown={event => { if (editor?.hasFocus()) event.preventDefault(); }}
              onmousedown={event => { if (editor?.hasFocus()) event.preventDefault(); }}
              onclick={() => toggleInlineFormat('italic')}
            ><span class="tool-chip"><em>I</em></span></button>
            <button
              type="button"
              class="tool-btn is-compact tool-square sample-speech"
              class:active={speechState === 'playing'}
              disabled={speechState === 'loading'}
              aria-busy={speechState === 'loading'}
              aria-pressed={speechState === 'playing'}
              aria-label={localizeUi(speechState === 'playing' ? 'Dừng đọc' : 'Đọc để chép')}
              title={localizeUi(speechState === 'playing' ? 'Dừng đọc' : 'Đọc để chép')}
              onpointerdown={event => { if (editor?.hasFocus()) event.preventDefault(); }}
              onclick={toggleSampleSpeech}
            ><span class="tool-chip">{#if speechState === 'playing'}<Square size={13} fill="currentColor" aria-hidden="true" />{:else}<Volume2 size={15} strokeWidth={1.9} aria-hidden="true" />{/if}</span></button>
            <button
              type="button"
              class="tool-btn is-compact tool-finish danger editor-finish-btn"
              disabled={loading || !draft || networkBusy || restarting || referenceNavigating}
              aria-label={localizeUi('Kết thúc chép')}
              onpointerdown={event => { if (editor?.hasFocus()) event.preventDefault(); }}
              onmousedown={event => { if (editor?.hasFocus()) event.preventDefault(); }}
              onclick={() => { if (composing) editor?.flushComposition(); cancelAutoAdvance(); finishError = ''; finishChoiceOpen = true; }}
            ><span class="tool-chip">{localizeUi('Kết thúc')}</span></button>
          </div>
        {:else}
          <div class="editor-tools ghost-tools tools-open" id="copy-editor-tools" role="toolbar" aria-label={localizeUi('Công cụ bản chép')}>
            <button
              type="button"
              class="tool-btn is-compact tool-ghost-wide font-select-btn"
              aria-label={localizeUi('Phông chữ: {0}', currentFontOption.name)}
              aria-haspopup="dialog"
              aria-expanded={fontSheetOpen}
              onpointerdown={event => { if (editor?.hasFocus()) event.preventDefault(); }}
              onclick={openFontSheet}
            >
              <span class="tool-chip"><span class="btn-text">{localizeUi('Phông chữ')}: {currentFontOption.short}</span><ChevronDown size={11} aria-hidden="true" /></span>
            </button>
            <button
              type="button"
              class="tool-btn is-compact tool-ghost-item size-select-btn"
              aria-label={localizeUi('Cỡ chữ bản chép: {0}px', editorFontSize)}
              aria-haspopup="dialog"
              aria-expanded={sizeSheetOpen}
              onpointerdown={event => { if (editor?.hasFocus()) event.preventDefault(); }}
              onclick={openSizeSheet}
            >
              <span class="tool-chip"><span class="btn-text">{editorFontSize}px</span><ChevronDown size={11} aria-hidden="true" /></span>
            </button>
            <button
              type="button"
              class="tool-btn is-compact tool-ghost-item sample-speech"
              class:active={speechState === 'playing'}
              disabled={speechState === 'loading'}
              aria-busy={speechState === 'loading'}
              aria-pressed={speechState === 'playing'}
              aria-label={localizeUi(speechState === 'playing' ? 'Dừng đọc' : 'Đọc để chép')}
              onpointerdown={event => { if (editor?.hasFocus()) event.preventDefault(); }}
              onclick={toggleSampleSpeech}
            ><span class="tool-chip">{#if speechState === 'playing'}<Square size={13} fill="currentColor" aria-hidden="true" />{:else}<Volume2 size={14} strokeWidth={1.9} aria-hidden="true" />{/if}<span>{localizeUi(speechState === 'playing' ? 'Dừng' : 'Đọc')}</span></span></button>
            <button
              type="button"
              class="tool-btn is-compact tool-finish danger editor-finish-btn"
              disabled={loading || !draft || networkBusy || restarting || referenceNavigating}
              aria-label={localizeUi('Kết thúc chép')}
              onpointerdown={event => { if (editor?.hasFocus()) event.preventDefault(); }}
              onclick={() => { if (composing) editor?.flushComposition(); cancelAutoAdvance(); finishError = ''; finishChoiceOpen = true; }}
            ><span class="tool-chip">{localizeUi('Kết thúc')}</span></button>
          </div>
        {/if}
      </div>
    {/if}
    {#if localError && localStatus && !optionsOpen && (!draft || !localErrorBannerDismissed)}<div class="message error" role="alert"><p>{localStatus}</p></div>{/if}
    {#if message && !optionsOpen && !saveFeedback}<div class="message" role="status"><p>{message}</p></div>{/if}
    {#if showGuestBanner && guestDraft?.texts.some(Boolean)}
      <aside class="guest-draft" role="status">
        <p>{localizeUi("Có bản chép khách trên thiết bị này. Bản đó chưa được lưu vào tài khoản.")}</p>
        <button type="button" class="guest-adopt-btn" onclick={adoptGuest} disabled={networkBusy}>{localizeUi("Tiếp tục bản chép khách trong tài khoản")}</button>
      </aside>
    {/if}
    {#if !chapter || !draft}
      <p role="status" class="loading-copy-status">{localizeUi("Đang mở bản chép trên máy…")}</p>
    {:else}
      <p class="copy-chapter-location" title={chapter.title}>{chapter.title}</p>
      <progress class="chapter-progress" max={100} value={chapterCompletion.percent} aria-label={localizeUi('Tiến độ chép kinh')} title={localizeUi('Đạt từ 90% được ghi nhận hoàn thành. Rà soát chỉ để tham khảo.')}></progress>
      {#if (bookComplete || chapterComplete) && (completionError || !completionBannerDismissed)}<div class="completion-banner" class:book-complete={bookComplete}><div><strong>{localizeUi(bookComplete ? 'Đã chép trọn bộ kinh' : 'Đã chép xong phẩm/quyển này')}</strong><p role="status">{localizeUi(completionError ? 'Chưa ghi được công phu. Hãy thử lại trước khi mở lượt mới.' : bookComplete ? bookSnapshot?.legacyCompleted ? 'Bản chép cũ và lịch sử công phu được giữ nguyên.' : 'Đã ghi nhận 1 lượt vào Công phu của tôi. Bản chép được giữ nguyên.' : 'Chỉ ghi nhận 1 lượt công phu khi hoàn thành trọn bộ kinh.')}</p></div>{#if completionError}<button type="button" onclick={() => void recordCompletion()}>{localizeUi('Thử lại')}</button>{:else if bookComplete}<div class="book-run-actions"><button class="primary" type="button" disabled={restarting || networkBusy || completionRun !== bookSnapshot?.runId} onclick={restartCopy}>{localizeUi('Bắt đầu lượt {0}', (bookSnapshot?.previousRuns.length ?? 0) + 2)}</button><button type="button" onclick={() => { archivePreview = draft; optionsOpen = true; }}>{localizeUi('Xem bản đã chép')}</button><a href="/tien-do-tu-tap">{localizeUi('Công phu của tôi')}</a></div>{:else if book && chapterNumber < book.chapters.length}<button type="button" onclick={() => onSelectChapter(chapterNumber + 1, true)}>{localizeUi('Sang phẩm/quyển tiếp theo')}</button>{:else if nextIncompleteChapter > 0}<button type="button" onclick={() => onSelectChapter(nextIncompleteChapter, true)}>{localizeUi('Tiếp tục phẩm/quyển chưa hoàn thành: {0}', nextIncompleteChapter)}</button>{/if}</div>{/if}
      <div class="writing-grid" inert={optionsOpen} class:source-hidden={!sourceVisible || ghostEnabled} class:ghost-enabled={ghostEnabled}>
        {#if !ghostEnabled && sourceVisible}
        <section class="source-panel" aria-labelledby="copy-source-title">
          <div class="source-top-row source-heading">
            <div class="source-badge">
              <span id="copy-source-title">{localizeUi('Kinh mẫu')}</span>
              {#if sectionWordStats.total > 0}<span class="source-sync-stat">· {sectionWordStats.typed}/{sectionWordStats.total} {localizeUi('từ')}</span>{/if}
            </div>
            <div class="source-zoom-group" role="group" aria-label={localizeUi('Cỡ chữ kinh mẫu')}>
              <button type="button" class="source-zoom-btn" aria-label={localizeUi('Giảm cỡ chữ')} title={localizeUi('Giảm cỡ chữ kinh mẫu')} disabled={sourceFontSize <= 12} onclick={() => changeSourceFontSize(-2)}><span class="source-zoom-chip">A−</span></button>
              <button type="button" class="source-zoom-btn" aria-label={localizeUi('Tăng cỡ chữ')} title={localizeUi('Tăng cỡ chữ kinh mẫu')} disabled={sourceFontSize >= 32} onclick={() => changeSourceFontSize(2)}><span class="source-zoom-chip">A+</span></button>
            </div>
          </div>
          {#if speechState === 'playing' || speechState === 'paused' || speechState === 'loading'}<p class="speech-status" role="status"><span aria-hidden="true"></span>{localizeUi(speechState === 'playing' ? 'Đang đọc kinh mẫu' : speechState === 'paused' ? 'Đã dừng · Đọc tiếp để tiếp tục' : 'Đang chuẩn bị đọc…')}</p>{/if}
          <!-- svelte-ignore a11y_no_noninteractive_tabindex (The reference scroll area must be keyboard accessible.) -->
          <div id="copy-source-text" bind:this={sourceElement} class="source tt-scroll-thin notranslate" translate="no" lang={locale.current === 'en' ? 'en' : 'vi'} class:admin-copy={canPaste} role="document" tabindex="0" aria-label={localizeUi('Nội dung kinh mẫu')} style:font-size={sourceFontSize + 'px'} oncopy={disallow} oncut={disallow} oncontextmenu={disallow}>
            {#each sourceSentenceGroups as group}<p class="source-paragraph" style:text-align={group.align}>{#each group.groups as run}<span class="source-line" class:source-line--current={run.sentence !== undefined && run.sentence === currentSentence} class:source-line--reading={run.sentence !== undefined && speechState === 'playing' && run.sentence === readingSentence} data-copy-sentence={run.sentence} aria-current={run.sentence !== undefined && run.sentence === currentSentence ? 'true' : undefined}>{#each run.parts as part}<span data-copy-word={part.word} class:source-guidance={part.italic} class:source-word--current={run.sentence !== undefined && run.sentence === currentSentence && part.word === currentWord} class:source-word--reading={run.sentence !== undefined && speechState === 'playing' && run.sentence === readingSentence && (readingWord === undefined || part.word === readingWord)}>{#if part.bold}<strong>{part.text}</strong>{:else}{part.text}{/if}</span>{/each}</span>{/each}</p>{/each}
          </div>
        </section>
        <div class="pane-divider" aria-label={localizeUi('Bản chép của bạn')}>
          <span class="divider-label">✍ {localizeUi('Bản chép của bạn')}</span>
        </div>
        {/if}
        <section class="editor-panel" aria-labelledby="copy-editor-title">
          {#if !ghostEnabled}
            <div class="tablet-paper-head">
              <label id="copy-editor-title" for="copy-text" class="divider-label">✍ {localizeUi('Bản chép của bạn')}</label>
            </div>
          {:else}
            <span id="copy-editor-title" class="sr-only">{localizeUi('Bản chép của bạn')}</span>
          {/if}
          <RichCopyEditor
            editingContext={isContinuousNormal
              ? JSON.stringify([scope, selected, chapterNumber, 'continuous'])
              : isContinuousGhost
                ? JSON.stringify([scope, selected, chapterNumber, referenceSection?.id ?? 'continuous', 'ghost'])
                : JSON.stringify([scope, selected, chapterNumber, block, editorPage])}
            readonly={loading || restarting || draft.sutraId !== selected || draft.chapter !== chapterNumber}
            lang={locale.current === 'en' ? 'en' : 'vi'}
            inputMode={softKeyboardHidden ? 'none' : 'text'}
            autoAlign={false}
            allowPaste={canPaste}
            bind:this={editor}
            value={pageText}
            runs={typedRuns}
            {ghostRuns}
            {canonicalGhostRuns}
            traceCanonical={canonicalTraceEligible}
            showGhost={ghostEnabled}
            mismatch={Boolean(ghostMismatchWord)}
            onmismatch={triggerGhostMismatch}
            font={editorFont}
            scale={editorScale}
            size={editorFontSize}
            label={localizeUi('Tự gõ bản chép của bạn')}
            placeholder={localizeUi('Chậm rãi gõ từng lời kinh…')}
            invalid={issues.length > 0}
            maxlength={(isContinuousNormal || isContinuousGhost) ? chapterMaxLength : Math.max(0, chapter.blocks[block].length * 2 + 1000 - (text.length - pageText.length))}
            onreferencepaste={pasteReference}
            onlayout={scheduleEditorReflow}
            onvalue={(next, type) => { clearGhostMismatch(); input(next, type); }}
            onbeforeinput={beforeInput}
            ondisallow={disallow}
            oncaret={() => followEditorCaret(false)}
            onformatshortcut={toggleInlineFormat}
            oncomposing={active => { composing = active; if (active) cancelAutoAdvance(); if (!active) { pageTurnPending = true; followEditorCaret(false); if (reflowPending) { reflowPending = false; scheduleEditorReflow(); } checkTypingAutoAdvance(text, ''); } }}
          />{#if ghostMismatchWord}<span class="copy-mismatch-hint" role="status" aria-live="polite">{localizeUi('Cần gõ:')} <strong>{ghostMismatchWord}</strong></span>{/if}<span id="copy-input-help" class="sr-only">{localizeUi(canPaste ? "Quản trị viên có thể dán văn bản để kiểm tra." : "Không hỗ trợ dán hoặc kéo thả. Bạn có thể sửa, xóa và gõ dấu tiếng Việt.")}</span>
          {#if ghostEnabled && !isContinuousGhost && copyingTextCompletion(chapter.blocks[block], text).accepted}
            <div class="review-actions">
              <strong>{#if autoAdvancePending || autoAdvancingBlock}{localizeUi('✓ Đã xong · Đang chuyển đoạn tiếp theo…')}{:else}{localizeUi('✓ Đạt yêu cầu chép')}{/if}</strong>
              {#if nextRequiredBlockIndex(chapter.blocks, block + 1) >= 0}<button type="button" class="btn-next-block" onclick={() => void triggerAutoAdvanceBlock()}>{localizeUi('Sang đoạn tiếp theo')} →</button>{/if}
            </div>
          {/if}
        </section>
      </div>
      <div class="session-bar" inert={optionsOpen}>
        <span>{text.length} {localizeUi('ký tự')} · <output class="reference-counter">{referenceCounter}</output>{#if localStatus && (!localError || optionsOpen)}<span class="session-local-status"> · <span role="status">{localStatus}</span></span>{/if}{#if canPaste}{' · '}<span class="session-admin-badge">{localizeUi('Quản trị · Cho phép dán')}</span>{/if}</span>
        <span>{#if ghostEnabled}<span class="session-mode-note">{localizeUi('Chữ mờ · Đã chọn cho lượt này')}</span><span class="session-mode-sep" aria-hidden="true"> · </span>{/if}{currentFontOption.short} {editorFontSize}px</span>
      </div>
      <div class="bottom-action-bar" inert={optionsOpen}>
        <button type="button" class="bottom-btn" disabled={!referenceNavigationReady} aria-haspopup="dialog" aria-expanded={sourceTocOpen} aria-controls="copy-reference-toc" aria-label={localizeUi('Mục lục')} onpointerdown={event => { if (editor?.hasFocus()) event.preventDefault(); }} onmousedown={event => { if (editor?.hasFocus()) event.preventDefault(); }} onclick={openSourceToc}>
          <span class="bottom-pill"><List size={13} aria-hidden="true" /><span>{localizeUi('Mục lục')}</span></span>
        </button>
        <button type="button" class="bottom-btn" disabled={restarting} aria-label={localizeUi('Rà soát đoạn này')} onpointerdown={event => { if (editor?.hasFocus()) event.preventDefault(); }} onmousedown={event => { if (editor?.hasFocus()) event.preventDefault(); }} onclick={review}>
          <span class="bottom-pill">{localizeUi('Rà soát')}</span>
        </button>
        <button type="button" class="bottom-btn" class:active={softKeyboardHidden} aria-pressed={softKeyboardHidden} aria-label={localizeUi(softKeyboardHidden ? 'Mở phím' : 'Ẩn phím')} title={localizeUi(softKeyboardHidden ? 'Mở phím' : 'Ẩn phím')} onpointerdown={event => { if (editor?.hasFocus()) event.preventDefault(); }} onclick={toggleSoftKeyboard}>
          <span class="bottom-pill"><Keyboard size={13} aria-hidden="true" /><span>{localizeUi(softKeyboardHidden ? 'Mở phím' : 'Ẩn phím')}</span></span>
        </button>
        {#if book && referenceSections.length > 0 && referenceIndex + 1 < referenceSections.length}
          <button type="button" class="bottom-btn primary-gold" class:section-ready={chapterComplete || activeSectionComplete} disabled={!referenceNavigationReady} aria-label={localizeUi('Sang phẩm/quyển tiếp theo')} onpointerdown={event => { if (editor?.hasFocus()) event.preventDefault(); }} onclick={() => void chooseReference(referenceIndex + 1)}>
            <span class="bottom-pill">{localizeUi('Phẩm tiếp')} →</span>
          </button>
        {:else if book && chapterNumber < book.chapters.length}
          <button type="button" class="bottom-btn primary-gold" class:section-ready={chapterComplete || activeSectionComplete} disabled={loading || networkBusy || restarting} aria-label={localizeUi('Sang phẩm/quyển tiếp theo')} onpointerdown={event => { if (editor?.hasFocus()) event.preventDefault(); }} onclick={() => onSelectChapter(chapterNumber + 1, true)}>
            <span class="bottom-pill">{localizeUi('Phẩm tiếp')} →</span>
          </button>
        {:else}
          <button type="button" class="bottom-btn primary-gold" disabled={loading || !draft || networkBusy || restarting} onclick={() => void save()}>
            <span class="bottom-pill">{localizeUi('Lưu')}</span>
          </button>
        {/if}
      </div>
    {/if}
    {#if completionDialogOpen}
      <dialog class="copy-save-dialog" data-dialog-glass use:modalDialog aria-labelledby="copy-complete-title" oncancel={event => { event.preventDefault(); }}>
        <h2 id="copy-complete-title">{localizeUi('Đã chép xong 1 biến kinh')}</h2>
        <p>{localizeUi('Đã ghi nhận vào Công phu của tôi. Bản vừa chép được giữ để xem lại.')}</p>
        {#if message}<p class="error" role="alert">{message}</p>{/if}
        <div class="copy-save-actions"><button type="button" disabled={restarting || networkBusy} onclick={() => void leaveCompletedCopy()}>{localizeUi('Về trang Tu tập')}</button><button class="primary" type="button" disabled={restarting || networkBusy} aria-busy={restarting} onclick={() => void finishCopying(true)}>{localizeUi('Chép lượt tiếp theo')}</button></div>
      </dialog>
    {/if}
    {#if finishChoiceOpen}
      <dialog class="copy-save-dialog" data-dialog-glass use:modalDialog oncancel={event => { event.preventDefault(); if (!restarting) finishChoiceOpen = false; }} aria-labelledby="copy-finish-title">
        <h2 id="copy-finish-title">{localizeUi('Kết thúc lượt chép?')}</h2>
        <p>{localizeUi('Kết thúc lượt này, bạn sẽ phải chép lại từ đầu khi mở lượt mới. Toàn bộ tiến độ hiện tại không được chuyển sang lượt mới. Bản cũ vẫn được giữ để xem lại.')}</p>
        {#if finishError}<p class="error" role="alert">{finishError}</p>{/if}
        <div class="copy-save-actions"><button type="button" disabled={restarting} onclick={() => finishChoiceOpen = false}>{localizeUi('Chép tiếp')}</button><button class="primary" type="button" disabled={restarting} aria-busy={restarting} onclick={() => void finishCopying()}>{localizeUi(restarting ? 'Đang kết thúc…' : 'Kết thúc chép')}</button></div>
      </dialog>
    {/if}
    {#if checked}
      <dialog class="copy-review" data-dialog-glass aria-labelledby="copy-review-title" use:modalDialog oncancel={event => { event.preventDefault(); closeReview(); }}>
        <header class="copy-review-header">
          <h2 id="copy-review-title" tabindex="-1" data-modal-focus>{localizeUi('Rà soát đoạn này')}</h2>
          <button class="icon-button" type="button" aria-label={localizeUi('Đóng rà soát')} onclick={closeReview}><X size={20} aria-hidden="true" /></button>
          {#if issues.length}<p>{localizeUi('{0} vị trí cần rà soát', issues.length)}</p>{/if}
        </header>
        <div class="copy-review-body">
          {#if issues.length}
            <ol class="copy-review-list" aria-label={localizeUi('Vị trí cần sửa')}>
              {#each issues as issue, index (issue)}
                <li><button type="button" onclick={() => pointTo(issue)}>
                  <span aria-hidden="true">{String(index + 1).padStart(2, '0')}</span>
                  <span>{#if issue.kind === 'wrong'}{localizeUi('Bạn gõ: {0}', issue.actual)}<br />{localizeUi('Kinh mẫu: {0}', issue.expected)}{:else if issue.kind === 'missing'}{localizeUi('Thiếu “{0}”', issue.expected)}{:else}{localizeUi('Thừa “{0}”', issue.actual)}{/if}</span>
                  <ChevronRight size={16} aria-hidden="true" />
                </button></li>
              {/each}
            </ol>
          {:else}
            {#if reviewComplete}<Check class="review-complete-mark" size={28} aria-hidden="true" />{/if}
            <p role="status">{localizeUi(reviewComplete ? 'Đoạn này đã chép đúng bản kinh.' : 'Chưa thấy lỗi trong phần đã gõ. Phần đuôi chưa gõ được tính là chưa chép.')}</p>
            <p class="muted">{localizeUi('Phần trong ngoặc ( ) là hướng dẫn, không bắt buộc chép.')}</p>
          {/if}
        </div>
        <footer class="copy-review-footer">
          <button type="button" onclick={closeReview}>{localizeUi('Đóng')}</button>
          {#if issues.length}
            <button class="primary" type="button" onclick={() => pointTo(issues[0])}>{localizeUi('Về chỗ cần sửa')}</button>
          {:else if reviewComplete && chapter && block < chapter.blocks.length - 1}
            <button class="primary" type="button" onclick={() => { closeReview(); void triggerAutoAdvanceBlock(); }}>{localizeUi('Chép đoạn tiếp theo')}</button>
          {/if}
        </footer>
      </dialog>
    {/if}
    {#if optionsOpen}
      <button type="button" class="options-backdrop" tabindex="-1" aria-label={localizeUi('Đóng nền tùy chọn')} onclick={toggleOptions}></button>
      <div id="copy-options" class="options-panel" role="dialog" aria-modal="true" aria-labelledby="copy-options-title" style:--copy-line-height={lineSpacing}>
        <div class="panel-heading"><h2 id="copy-options-title">{localizeUi('Cài đặt chép kinh')}</h2><button class="icon-button" type="button" aria-label={localizeUi('Đóng tùy chọn')} onclick={toggleOptions}><X size={21} aria-hidden="true" /></button></div>
        {#if !ghostEnabled && chapter && draft}
          <section class="normal-copy-actions storage-details" aria-label={localizeUi('Chép kinh')}>
            <div class="normal-copy-action-buttons">
              <button type="button" disabled={restarting} aria-label={localizeUi('Rà soát đoạn này')} onclick={async () => { await toggleOptions(); review(); }}>{localizeUi('Rà soát')}</button>
              <button type="button" disabled={loading || !draft || networkBusy || restarting || referenceNavigating} onclick={async () => { await toggleOptions(); if (composing) editor?.flushComposition(); cancelAutoAdvance(); finishError = ''; finishChoiceOpen = true; }}>{localizeUi('Kết thúc chép')}</button>
            </div>
            <div class="normal-copy-reference-buttons">
              <button type="button" disabled={!referenceNavigationReady} aria-haspopup="dialog" aria-expanded={sourceTocOpen} aria-controls="copy-reference-toc" onclick={async () => { await toggleOptions(); sourceTocOpen = true; }}><List size={18} aria-hidden="true" />{localizeUi('Mục lục')}</button>
              <button type="button" aria-expanded={sourceVisible} aria-controls="copy-source-text" onclick={() => sourceVisible = !sourceVisible}>{localizeUi(sourceVisible ? 'Thu gọn' : 'Hiện kinh mẫu')}</button>
              <button type="button" class="sample-speech" disabled={speechState === 'loading'} aria-busy={speechState === 'loading'} aria-pressed={speechState === 'playing'} onclick={toggleSampleSpeech}>{#if speechState === 'playing'}<Square size={17} fill="currentColor" aria-hidden="true" />{:else}<Volume2 size={22} strokeWidth={1.8} aria-hidden="true" />{/if}{localizeUi(speechState === 'loading' ? 'Đang chuẩn bị đọc…' : speechState === 'playing' ? 'Dừng đọc' : speechState === 'paused' ? 'Đọc tiếp' : 'Đọc để chép')}</button>
            </div>
          </section>
        {/if}
        <div class="mobile-account-actions">
          <button class="primary save-button" type="button" disabled={loading || !draft || networkBusy || restarting || referenceNavigating} onclick={() => void save()}>{networkBusy ? localizeUi("Đang xử lý…") : draft?.pending ? localizeUi("Thử lưu lại lên hệ thống") : localizeUi("Lưu lên hệ thống")}</button>
          {#if fullscreenAvailable}<button class="icon-button" type="button" title={localizeUi(fullscreen ? 'Thoát toàn màn hình' : 'Toàn màn hình')} aria-label={localizeUi(fullscreen ? 'Thoát toàn màn hình' : 'Toàn màn hình')} onclick={toggleFullscreen}>{#if fullscreen}<Minimize size={19} aria-hidden="true" />{:else}<Maximize size={19} aria-hidden="true" />{/if}</button>{/if}
        </div>
        {#if message}<div class="options-message" role="status"><p>{message}</p></div>{/if}
        <section class="storage-details">
          <h3>{localizeUi('Đọc để chép')}</h3>
          <p>{localizeUi('Dùng trình đọc Kinh sách. Ưu tiên giọng ngoại tuyến đã cài trên thiết bị.')}</p>
          <div class="setting-row"><span>{localizeUi('Giọng đọc')}</span>{#if nativeSpeechSettings}<button type="button" onclick={openSpeechSettings}>{localizeUi('Cài đặt giọng thiết bị')}<ChevronRight size={16} aria-hidden="true" /></button>{:else if iosSpeechGuidance}<span class="muted">{localizeUi('Cài đặt iPhone → Trợ năng → Nội dung được đọc')}</span>{:else}<span class="muted">{localizeUi('Mặc định thiết bị')}</span>{/if}</div>
          <div class="setting-row"><label for="copy-speech-rate">{localizeUi('Tốc độ đọc')}</label>
          <select id="copy-speech-rate" bind:value={speechRate} onchange={(event) => sampleSpeech.setRate(Number(event.currentTarget.value))}>{#each [0.3, 0.5, 0.8, 1, 1.2, 1.5] as rate (rate)}<option value={rate}>{rate}×</option>{/each}</select></div>
        </section>
        {#if chapter && draft}
          <section class="storage-details">
            <fieldset class="paper-picker">
              <legend>{localizeUi('Nền giao diện')}</legend>
              <div>
                {#each paperChoices as choice (choice)}
                  <button type="button" class:chosen={paperChoice === choice} aria-pressed={paperChoice === choice} onclick={() => choosePaper(choice)}>
                    <span class="paper-swatch" data-paper={choice} aria-hidden="true"></span>
                    {localizeUi(paperLabels[choice])}
                    {#if paperChoice === choice}<Check size={16} aria-hidden="true" />{/if}
                  </button>
                {/each}
              </div>
            </fieldset>
          </section>
          <section class="mobile-writing-options storage-details">
            <h3>{localizeUi('Hiển thị')}</h3>
            <label for="mobile-copy-font">{localizeUi('Phông chữ')}</label>
            <select id="mobile-copy-font" value={selectedFont} onchange={chooseFont}>{#each fontOptions as font}<option value={font.id}>{localizeUi(font.name)}</option>{/each}</select>
            <label for="mobile-source-size">{localizeUi('Cỡ chữ kinh mẫu')}</label>
            <select id="mobile-source-size" value={sourceFontSize} onchange={e => sourceFontSize = Number(e.currentTarget.value)}>{#each [14,16,18,20,22,24,26,28,30,32,34,36,38,40] as size}<option value={size}>{size}px</option>{/each}</select>
            <label for="mobile-editor-size">{localizeUi('Cỡ chữ bản chép')}</label>
            <select id="mobile-editor-size" value={editorFontSize} onchange={e => changeEditorFontSize(Number(e.currentTarget.value) - editorFontSize)}>{#each [14,16,18,20,22,24,26,28,30,32,34,36,38,40] as size}<option value={size}>{size}px</option>{/each}</select>
            <label for="copy-line-spacing">{localizeUi('Khoảng cách dòng')}</label>
            <select id="copy-line-spacing" bind:value={lineSpacing} onchange={scheduleEditorReflow}>{#each [1.5,1.8,1.9,2,2.2,2.5,3] as spacing (spacing)}<option value={spacing}>{spacing}×</option>{/each}</select>
          </section>
        {/if}
        <section class="storage-details">{#if canPaste}<div class="admin-copy-actions"><button type="button" onclick={() => copyReference()}>{localizeUi('Sao chép đoạn kinh mẫu')}</button><button type="button" onclick={() => copyReference(true)}>{localizeUi('Sao chép toàn bộ kinh mẫu')}</button></div>{/if}<p>{localizeUi('Đạt từ 90% được ghi nhận hoàn thành. Rà soát chỉ để tham khảo.')}</p><h3>{localizeUi('Bản chép được lưu ở đâu?')}</h3><p>{localizeUi(COPY_NOTICE)}</p><p>{draft?.savedAt ? localizeUi('Bản hệ thống: {0}', formatTime(draft.savedAt)) : localizeUi('Chưa lưu lên hệ thống')}</p><p>{!owner ? localizeUi('Đăng nhập để lưu vào tài khoản.') : localizeUi('Bạn có thể lưu cả khi chép dở.')}</p>{#if draft?.pending || draft?.savedAt}<button type="button" disabled={networkBusy} onclick={keepSeparateCopy}>{localizeUi('Giữ bản trên máy thành lượt chép riêng')}</button>{/if}{#if guestDraft?.texts.some(Boolean)}<button type="button" class="adopt-guest-option-btn" disabled={networkBusy} onclick={() => { toggleOptions(); void adoptGuest(); }}>{localizeUi('Tiếp tục bản chép khách trong tài khoản')}</button>{/if}</section>
        {#if draft?.unsentBackupRunId || (unsentEdition && unsentEdition !== book?.version)}<section class="storage-details"><h3>{localizeUi('Nháp chưa gửi trên thiết bị')}</h3><p>{localizeUi('Nháp được giữ riêng trước khi mở bản máy chủ.')}</p><button type="button" disabled={loading || networkBusy || restarting} onclick={recoverUnsentCopy}>{localizeUi('Mở nháp chưa gửi')}</button></section>{/if}
        {#if draft?.previousRuns?.length || archivePreview}<section class="storage-details"><h3>{localizeUi('Lượt chép trước trên máy')}</h3>{#if draft?.previousRuns?.length}<div class="previous-runs">{#each draft.previousRuns.slice(-1) as runId (runId)}<button type="button" onclick={() => previewPrevious(runId)}>{localizeUi('Xem lượt chép gần nhất')}</button>{/each}</div>{/if}{#if archivePreview}<p>{localizeUi('Bản chép cũ được giữ nguyên; lượt hiện tại không thay đổi.')}</p><div class="archive-preview">{#each archivePreview.texts as copied, index (index)}<p>{copied}</p>{/each}</div>{/if}</section>{/if}
        <section class="cloud-panel"><h3>{localizeUi('Bản đã lưu trong tài khoản')}</h3><p>{localizeUi('Bản lưu gần nhất tự mở khi vào mục này. Chưa bấm Lưu thì nội dung chỉ ở trên máy.')}</p><button type="button" onclick={() => listCloud()} disabled={cloud.isFetching || networkBusy}>{localizeUi('Xem bản đã lưu trên hệ thống')}</button>{#if cloud.isFetching}<p role="status">{localizeUi('Đang tải danh sách…')}</p>{/if}{#if cloud.error}<p class="error" role="alert">{cloud.error.message}</p>{/if}{#if owner && cloud.data}<ul>{#each cloud.data.copies as copy}<li><span>{formatTime(copy.savedAt)} · {copy.complete ? localizeUi('Đã hoàn thành') : localizeUi('Đang chép')}</span><button type="button" disabled={networkBusy} onclick={() => restore(copy.runId)}>{localizeUi('Mở bản này')}</button></li>{:else}<li>{localizeUi('Không có bản lưu khác của phẩm/quyển này.')}</li>{/each}</ul>{#if cloud.data.nextCursor}<button type="button" disabled={cloud.isFetching || networkBusy} onclick={() => listCloud(cloud.data!.nextCursor!)}>{localizeUi('Xem bản cũ hơn')}</button>{/if}{/if}</section>
        <p class="edition-note">{localizeUi('Bản chép theo văn bản đang có trong Tu tập, gồm cả nghi thức mở đầu/kết thúc của từng phẩm/quyển. Đối chiếu theo đúng bản này; không tự sửa cách viết cổ.')}</p>
      </div>
    {/if}
  {/if}

  {#if saveFeedback}
    <dialog class="copy-save-dialog copy-save-feedback" data-dialog-glass class:copy-save-feedback--error={saveFeedback.tone === 'error'} use:modalDialog oncancel={(event) => { event.preventDefault(); saveFeedback = null; }} aria-labelledby="copy-save-feedback-title">
      <div class="copy-save-dialog-header">
        <h2 id="copy-save-feedback-title">{saveFeedback.title}</h2>
        <button class="icon-button copy-save-dialog-close" type="button" aria-label={localizeUi('Đóng')} onclick={() => saveFeedback = null}><X size={20} aria-hidden="true" /></button>
      </div>
      <p role={saveFeedback.tone === 'error' ? 'alert' : 'status'}>{saveFeedback.body}</p>
      <div class="copy-save-dialog-actions">
        <button class="primary" type="button" data-modal-focus onclick={() => saveFeedback = null}>{localizeUi('Đóng')}</button>
      </div>
    </dialog>
  {/if}
  {#if leaveChoiceOpen}
    <dialog class="copy-save-dialog" data-dialog-glass use:modalDialog oncancel={(event) => { event.preventDefault(); finishLeaveChoice('stay'); }} aria-labelledby="copy-leave-title">
      <div class="copy-save-dialog-header">
        <h2 id="copy-leave-title">{localizeUi('Lưu bản chép trước khi rời?')}</h2>
        <button class="icon-button copy-save-dialog-close" type="button" aria-label={localizeUi('Ở lại')} onclick={() => finishLeaveChoice('stay')}><X size={20} aria-hidden="true" /></button>
      </div>
      <p>{localizeUi(localError || localSavePending ? 'Bản chép chưa lưu xong trên thiết bị. Bạn có muốn lưu lên máy chủ trước khi rời?' : 'Bản chép đã tự lưu trên máy. Bạn có muốn lưu lên máy chủ để mở tiếp trên thiết bị khác?')}</p>
      <div class="copy-save-dialog-actions">
        <button type="button" onclick={() => finishLeaveChoice('local')}>{localizeUi('Rời không lưu')}</button>
        <button class="primary" type="button" onclick={() => finishLeaveChoice('save')}>{localizeUi('Lưu và rời')}</button>
      </div>
    </dialog>
  {/if}
  {#if cloudChoiceOpen}
    <dialog class="copy-save-dialog" data-dialog-glass use:modalDialog oncancel={(event) => { event.preventDefault(); finishCloudChoice(false); }} aria-labelledby="copy-cloud-choice-title">
      <h2 id="copy-cloud-choice-title">{localizeUi('Có phần chép mới chưa lưu lên máy chủ')}</h2>
      <p>{localizeUi('Bạn muốn mở bản đã lưu hay tiếp tục phần mới trên thiết bị? Nháp mới vẫn được giữ khi mở bản máy chủ.')}</p>
      <div class="copy-save-dialog-actions">
        <button type="button" onclick={() => finishCloudChoice(false)}>{localizeUi('Giữ nháp trên thiết bị')}</button>
        <button class="primary" type="button" onclick={() => finishCloudChoice(true)}>{localizeUi('Mở bản đã lưu')}</button>
      </div>
    </dialog>
  {/if}
  {#if sourceTocOpen}
    <dialog class="copy-reference-toc-dialog" data-dialog-glass id="copy-reference-toc" bind:this={sourceTocElement} use:modalDialog aria-labelledby="copy-reference-toc-heading" tabindex="-1" onclick={(event) => { if (event.target === event.currentTarget) closeSourceToc(); }} oncancel={(event) => { event.preventDefault(); closeSourceToc(); }} onkeydown={(event) => event.stopPropagation()}>
      <div class="sheet-handle" aria-hidden="true"></div>
      <header class="copy-reference-toc-heading"><h2 id="copy-reference-toc-heading">{localizeUi('Mục lục kinh mẫu')}</h2><button class="icon-button" type="button" data-modal-focus aria-label={localizeUi('Đóng')} onclick={() => closeSourceToc()}><X size={20} aria-hidden="true" /></button></header>
      <nav class="tt-scroll-thin" aria-label={localizeUi('Mục lục kinh mẫu')}>
        {#each referenceSections as item, position (item.id)}
          <button type="button" class:current={item.id === referenceSection?.id} aria-current={item.id === referenceSection?.id ? 'true' : undefined} disabled={!referenceNavigationReady} onclick={() => chooseReference(position)}>
            <span>{position + 1}. {item.title}{referenceIsComplete(item) ? ' ✓' : ''}</span>
            {#if item.id === referenceSection?.id}<small><Check size={14} aria-hidden="true" />{localizeUi('Đang xem')}</small>{/if}
          </button>
        {/each}
      </nav>
    </dialog>
  {/if}
  {#if fontSheetOpen}
    <dialog class="bottom-sheet-dialog" data-dialog-glass use:modalDialog onclick={(event) => { if (event.target === event.currentTarget) closeFontSheet(); }} oncancel={(event) => { event.preventDefault(); closeFontSheet(); }}>
      <div class="sheet-handle" aria-hidden="true"></div>
      <div class="sheet-header">
        <h3>{localizeUi('Chọn phông chữ')}</h3>
        <button type="button" class="icon-button" onclick={closeFontSheet} aria-label={localizeUi('Đóng')}><X size={20} aria-hidden="true" /></button>
      </div>
      <div class="sheet-list" role="listbox" aria-label={localizeUi('Danh sách phông chữ')}>
        {#each fontOptions as font (font.id)}
          <button
            type="button"
            class="sheet-item"
            class:selected={font.id === selectedFont}
            role="option"
            aria-selected={font.id === selectedFont}
            onclick={() => void selectFontAndClose(font.id)}
          >
            <span class="sheet-item-label" style:font-family={font.family}>{localizeUi(font.name)}</span>
            {#if font.id === selectedFont}
              <Check size={18} class="check-mark" aria-hidden="true" />
            {/if}
          </button>
        {/each}
      </div>
    </dialog>
  {/if}

  {#if sizeSheetOpen}
    <dialog class="bottom-sheet-dialog" data-dialog-glass use:modalDialog onclick={(event) => { if (event.target === event.currentTarget) closeSizeSheet(); }} oncancel={(event) => { event.preventDefault(); closeSizeSheet(); }}>
      <div class="sheet-handle" aria-hidden="true"></div>
      <div class="sheet-header">
        <h3>{localizeUi('Chọn cỡ chữ bản chép')}</h3>
        <button type="button" class="icon-button" onclick={closeSizeSheet} aria-label={localizeUi('Đóng')}><X size={20} aria-hidden="true" /></button>
      </div>
      <div class="sheet-grid" role="listbox" aria-label={localizeUi('Danh sách cỡ chữ')}>
        {#each [14, 16, 18, 20, 22, 24, 26, 28, 30, 32, 34, 36, 38, 40] as size (size)}
          <button
            type="button"
            class="sheet-size-btn"
            class:selected={size === editorFontSize}
            role="option"
            aria-selected={size === editorFontSize}
            onclick={() => void selectSizeAndClose(size)}
          >
            {size}px
          </button>
        {/each}
      </div>
    </dialog>
  {/if}
</div>

<style>
  /* Thin 4px scrollbars without OS arrow buttons */
  .tt-scroll-thin::-webkit-scrollbar,.sheet-list::-webkit-scrollbar,.sheet-grid::-webkit-scrollbar,.copy-review-body::-webkit-scrollbar{width:4px;height:4px}
  .tt-scroll-thin::-webkit-scrollbar-button,.sheet-list::-webkit-scrollbar-button,.sheet-grid::-webkit-scrollbar-button,.copy-review-body::-webkit-scrollbar-button{display:none;width:0;height:0}
  .tt-scroll-thin::-webkit-scrollbar-track,.sheet-list::-webkit-scrollbar-track,.sheet-grid::-webkit-scrollbar-track,.copy-review-body::-webkit-scrollbar-track{background:transparent}
  .tt-scroll-thin::-webkit-scrollbar-thumb,.sheet-list::-webkit-scrollbar-thumb,.sheet-grid::-webkit-scrollbar-thumb,.copy-review-body::-webkit-scrollbar-thumb{background:color-mix(in srgb,var(--text2) 32%,transparent);border-radius:999px}
  .tt-scroll-thin::-webkit-scrollbar-thumb:hover,.sheet-list::-webkit-scrollbar-thumb:hover,.sheet-grid::-webkit-scrollbar-thumb:hover,.copy-review-body::-webkit-scrollbar-thumb:hover{background:var(--gold)}
  @supports not selector(::-webkit-scrollbar){
    .tt-scroll-thin,.sheet-list,.sheet-grid,.copy-review-body{scrollbar-width:thin;scrollbar-color:color-mix(in srgb,var(--text2) 32%,transparent) transparent}
  }

  /* Bottom sheet picker */
  .bottom-sheet-dialog{position:fixed;inset:auto 0 0 0;margin:0 auto;width:100%;max-width:500px;box-sizing:border-box;padding:12px 18px max(18px,env(safe-area-inset-bottom,0px));background:var(--card);border:1px solid var(--border);border-bottom:none;border-radius:22px 22px 0 0;box-shadow:0 -8px 32px rgba(0,0,0,.28);animation:sheetSlideUp .22s cubic-bezier(.16,1,.3,1);z-index:1000}
  .bottom-sheet-dialog::backdrop{background:var(--practice-dialog-backdrop,rgba(0,0,0,.5));backdrop-filter:blur(4px)}
  @keyframes sheetSlideUp{from{transform:translateY(100%);opacity:0}to{transform:translateY(0);opacity:1}}
  .sheet-handle{width:36px;height:4px;border-radius:2px;background:var(--border2);margin:0 auto 10px}
  .sheet-header{display:flex;align-items:center;justify-content:space-between;margin-bottom:12px}
  .sheet-header h3{margin:0;font-size:16px;font-weight:700;color:var(--text)}
  .sheet-list{display:flex;flex-direction:column;gap:6px;max-height:50vh;max-height:50dvh;overflow-y:auto}
  .sheet-item{display:flex;align-items:center;justify-content:space-between;min-height:46px;padding:10px 14px;border-radius:var(--radius-sm);border:1px solid var(--border);background:var(--bg2);color:var(--text);font-size:15px;cursor:pointer;transition:background .15s,border-color .15s}
  .sheet-item.selected{background:var(--gold-light);border-color:var(--gold);color:var(--brown);font-weight:700}
  .sheet-item :global(.check-mark){color:var(--gold)}
  .sheet-grid{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;max-height:50vh;max-height:50dvh;overflow-y:auto;padding:4px 0}
  .sheet-size-btn{min-height:46px;display:flex;align-items:center;justify-content:center;border:1px solid var(--border);border-radius:var(--radius-sm);background:var(--bg2);color:var(--text);font-size:15px;font-weight:600;cursor:pointer;transition:background .15s,border-color .15s}
  .sheet-size-btn.selected{background:var(--gold);border-color:var(--gold);color:var(--on-gold);font-weight:700}

  .completion-banner.book-complete{flex-direction:column;align-items:stretch}
  .book-complete strong{display:block;text-align:center;font-weight:700}
  .book-run-actions{display:flex;gap:calc(var(--space-page) * .4);flex-wrap:wrap;align-items:center}
  .book-run-actions a{display:inline-flex;align-items:center;justify-content:center;min-height:44px;padding:calc(var(--space-page) * .4);border:1px solid var(--border);border-radius:var(--radius-control);color:var(--text);text-decoration:none}
  .choose-header h1,.selection-section h2,.notice h2{font-weight:700;text-align:center}
  .choose-header p,.notice p,.storage-details>p,.cloud-panel>p,.edition-note{text-align:justify}
  .choose-header .copy-book-title,#copy-preparation-book{font-weight:700;text-align:center;text-transform:uppercase;margin-inline:auto}

  /* Giấy vẫn sáng trong chế độ tối; chữ trên giấy dùng màu mực riêng. */
  .copy-writing .review-actions strong{color:var(--copy-paper-ink)}
  .source-paragraph{margin:0 0 .15em;white-space:pre-line;text-align-last:auto}
  .source-paragraph[style*="justify"]{text-align-last:left}
  .source-paragraph .source-line{margin:0;white-space:normal}
  .source-guidance{font-style:italic}
  .source-word--current{background:var(--gold);color:var(--on-gold);border-radius:var(--radius-sm);text-decoration:none}
  .admin-copy-actions{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px}
  .completion-banner{display:flex;align-items:center;justify-content:space-between;gap:6px 10px;flex-shrink:0;padding:6px 10px;margin:3px 0 4px;border:1px solid var(--gold);border-radius:var(--radius-sm);background:var(--gold-light);font-size:11.5px}
  .completion-banner p{font-size:11px;line-height:1.35;margin:2px 0 0;color:var(--text2)}
  .completion-banner button{flex-shrink:0;font-size:11.5px;font-weight:600;padding:6px 10px}
  .previous-runs{display:flex;gap:8px;flex-wrap:wrap}
  .archive-preview{max-height:40vh;overflow:auto;white-space:pre-wrap;overflow-wrap:anywhere;border:1px solid var(--border);border-radius:10px;padding:12px}
  .selection-progress{margin-top:14px}
  .progress-row{display:flex;align-items:center;justify-content:space-between;gap:16px;width:100%;padding:13px 16px;text-align:left;border:1px solid var(--border);border-radius:12px;background:var(--bg2)}
  .progress-row span{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:14px;font-weight:600}
  .progress-row strong{flex-shrink:0;font-size:16px;color:var(--brown);font-variant-numeric:tabular-nums}

  :global(.copying-workspace-open:not(.copying-auth-open) .qts-header),:global(.copying-workspace-open:not(.copying-auth-open) .qts-nav),:global(.copying-workspace-open:not(.copying-auth-open) .tt-topbar),:global(.copying-workspace-open .qts-bottom-nav),:global(:root[data-native-app='true'] .copying-workspace-open .qts-bottom-nav),:global(.copying-workspace-open [data-guest-notice-banner]),:global(.copying-workspace-open .qts-footer),:global(.copying-workspace-open .pt-mini-player),:global(.copying-workspace-open .pt-mp-restore-float){display:none!important}
  .copy-page:not(.copy-writing){padding-top:var(--space-page)}
  .copy-page{max-width:1040px;margin:0 auto;padding:26px 24px 100px;color:var(--text);font-family:var(--font-ui,inherit);--copy-paper:var(--bg);--copy-paper-ink:var(--text);--copy-paper-rule:var(--border2)}
  button,select{font:inherit;color:inherit;min-height:44px;border:1px solid var(--border);border-radius:12px;background:var(--bg2);padding:10px 14px}
  button{cursor:pointer}
  button:disabled{cursor:default;opacity:.45}
  button:focus-visible,select:focus-visible,.source:focus-visible{outline:3px solid var(--gold);outline-offset:2px}
  h1,h2,h3,p{margin:0}
  p{line-height:1.6}
  h2{font-size:19px}
  h3{font-size:16px}
  .muted,.selection-hint,.edition-note{color:var(--text2);font-size:12px}
  .error{color:var(--danger-text)}
  .eyebrow{font-size:10px;letter-spacing:.13em;color:var(--text2)}
  .choose-header{text-align:center}
  .choose-header h1{font:700 var(--font-size-section-title)/1.3 var(--font-app);margin:8px 0}
  .choose-header p{color:var(--text2);max-width:550px;font-size:15px;margin-inline:auto;text-align:center}
  .choose-header h1:focus,.writing-title h1:focus{outline:none}
  .stepper{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));align-items:center;gap:10px;list-style:none;padding:0;max-width:520px;margin:18px auto 20px}
  .stepper li{display:flex;align-items:center;justify-content:center;gap:9px;color:var(--text2);font-size:var(--font-size-label);font-weight:600}
  .stepper li[aria-current]{color:var(--brown);font-weight:700}
  .stepper span{display:grid;place-items:center;width:28px;height:28px;background:var(--bg3);border-radius:50%;border:1px solid var(--border)}
  .stepper li[aria-current] span{background:var(--gold);color:var(--on-gold,#fff);border-color:var(--gold)}
  .selection-section{border:1px solid var(--border);background:var(--card);border-radius:var(--radius-card);padding:20px;box-shadow:var(--shadow-sm)}
  .books{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;margin:14px 0 18px}
  .books button{position:relative;display:grid;grid-template-columns:28px minmax(0,1fr);align-items:start;text-align:left;padding:14px 36px 14px 14px;gap:3px 12px;border:1.5px solid var(--border);border-radius:var(--radius-control);min-height:82px;background:var(--bg);transition:border-color .15s,background .15s}
  .books button.active{border-color:var(--gold);background:var(--gold-light);box-shadow:var(--shadow-sm)}
  .books strong{font-family:var(--font-reader,serif);font-size:var(--font-size-card-title);line-height:1.45;text-transform:uppercase}
  .book-number,.books small{color:var(--text2);font-size:12px}
  .books .book-number{grid-row:1 / 3;display:grid;place-items:center;width:28px;height:28px;border-radius:var(--radius-sm);background:var(--bg3);color:var(--brown);font-weight:700;flex-shrink:0;margin-top:2px}
  .books small{grid-column:2}
  .books button.active .book-number{background:var(--gold);color:var(--on-gold)}
  .books :global(.selected-mark){position:absolute;right:12px;top:15px;color:var(--brown)}
  .chapter-choice-card{background:var(--bg2);border:1px solid var(--border);border-radius:var(--radius-control);padding:14px;display:grid;gap:10px}
  .chapter-choice{display:grid;gap:9px}
  .chapter-choice label{font-size:13px;font-weight:650}
  .chapter-choice select{width:100%;min-width:0;max-width:100%;text-overflow:ellipsis;padding-right:36px;background:var(--card);border-radius:var(--radius)}
  .chapter-choice-card .selection-progress{margin-top:2px;display:grid;gap:6px}
  .chapter-choice-card .progress-row{padding:8px 12px;min-height:44px;border-radius:var(--radius);background:var(--card);border-color:var(--border2)}
  .chapter-choice-card .progress-row span{text-transform:uppercase;font-size:var(--font-size-label);color:var(--text2)}
  .chapter-choice-card .progress-row strong{font-size:var(--font-size-card-title);color:var(--brown)}
  .progress-rail{height:4px;border-radius:var(--radius-pill);background:var(--border2);overflow:hidden}
  .progress-rail>span{display:block;height:100%;background:var(--gold);border-radius:var(--radius-pill);transition:width var(--motion-fast) var(--ease-standard)}
  .chapter-choice-card .resume-note{margin-top:0;font-size:var(--font-size-label);font-weight:600}
  .primary{display:inline-flex;align-items:center;justify-content:center;gap:10px;background:var(--gold);border-color:var(--gold);color:var(--on-gold,#fff);font-weight:700}
  .start-copying{width:100%;margin:16px 0 8px;min-height:52px;border-radius:var(--radius-control)}
  .selection-hint{text-align:center}
  .resume-note{font-size:13px;color:var(--brown);margin-top:14px}
  .notice{display:flex;align-items:center;justify-content:space-between;gap:8px 12px;margin-top:10px;padding:9px 12px;border-radius:var(--radius-control);background:var(--bg2);border:1px solid var(--border)}
  .notice-body{flex:1;min-width:0}
  .notice h2{font-size:var(--font-size-label);text-align:left;margin-bottom:2px;color:var(--brown)}
  .notice p{font-size:var(--font-size-meta);line-height:1.4;text-align:left}
  .notice button{margin-top:0;flex-shrink:0;background:var(--card);font-size:var(--font-size-label);font-weight:600}

  /* Fullscreen writing workspace shell */
  .copy-writing{position:fixed;inset:0;top:var(--copy-viewport-top,0px);height:100vh;height:var(--copy-viewport-height,100dvh);max-width:none;width:100%;box-sizing:border-box;z-index:150;background:var(--bg);padding:0 max(20px,calc((100vw - 1440px)/2),env(safe-area-inset-right,0px)) max(6px,env(safe-area-inset-bottom)) max(20px,calc((100vw - 1440px)/2),env(safe-area-inset-left,0px));display:flex;flex-direction:column;overflow:hidden}
  :global(:root[data-native-app='true']) .copy-writing{padding-top:var(--app-safe-top,env(safe-area-inset-top,0px))}
  .copy-writing.copy-ios{position:absolute;bottom:auto}

  /* Compact App Header */
  .writing-bar{display:flex;align-items:center;gap:5px;padding:5px 0;background:var(--bg2);border-bottom:1px solid var(--border);flex-shrink:0}
  .writing-bar .icon-button{min-width:44px;min-height:44px;padding:0 6px;display:inline-flex;align-items:center;justify-content:center;border-radius:11px;background:var(--card);flex-shrink:0}
  .writing-bar .toolbar-toggle-btn.active{background:var(--gold-light);border-color:var(--gold);color:var(--brown)}
  .writing-title{flex:1;min-width:0;text-align:center}
  .writing-title h1{font-size:12px;font-weight:800;letter-spacing:.02em;line-height:1.3;margin:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;text-transform:uppercase}
  .writing-title p{font-size:10.5px;color:var(--text2);line-height:1.3;margin:1px 0 0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;text-transform:uppercase}
  .writing-actions{display:flex;align-items:center;justify-content:flex-end;gap:4px;flex-shrink:0}
  .copy-writing .top-save-button{display:inline-flex;align-items:center;justify-content:center;gap:4px;min-height:44px;min-width:56px;font-size:12px;font-weight:700;padding:0 10px;border-radius:11px;white-space:nowrap}

  .copy-chapter-location{flex-shrink:0;margin:0;padding:2px 4px;text-align:center;font-size:var(--font-size-meta);color:var(--text2);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .chapter-progress{display:block;width:100%;height:3px;min-height:3px;margin:0;accent-color:var(--gold);flex-shrink:0}

  /* Collapsible Single-Row Toolbar Drawer (collapses ONLY tools, keeps Kinh mẫu visible) */
  .toolbar-drawer{display:flex;flex-direction:column;flex-shrink:0}
  .normal-tools,.ghost-tools{display:flex;align-items:center;gap:3px;height:44px;padding:0 4px;background:var(--bg2);border-bottom:1px solid var(--border);overflow:hidden;flex-shrink:0}
  .tool-btn{min-height:44px;min-width:44px;display:inline-flex;align-items:center;justify-content:center;cursor:pointer;white-space:nowrap;flex-shrink:0}
  .tool-btn.is-compact{height:44px;padding:8px 0;border:0;background:transparent;box-shadow:none;background-image:none}
  .tool-chip{width:100%;height:28px;padding:0 6px;border-radius:8px;border:1px solid var(--border);background:var(--card);color:var(--text2);font-size:11px;font-weight:600;display:inline-flex;align-items:center;justify-content:center;gap:3px;white-space:nowrap;box-shadow:var(--glass-button-shadow)}
  .tool-btn.active .tool-chip{background:var(--gold-light);border-color:var(--gold);color:var(--brown);font-weight:700}
  .tool-btn.danger .tool-chip{color:var(--danger-text);border-color:color-mix(in srgb,var(--danger-text) 35%,var(--border))}
  .tool-font{flex:1 1 0;min-width:66px}
  .tool-font .tool-chip{justify-content:space-between;padding:0 6px}
  .tool-btn .btn-text{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .tool-size{flex:0 0 44px;min-width:44px}
  .tool-size .tool-chip,.tool-square .tool-chip{padding:0 3px}
  .tool-square{flex:0 0 44px;min-width:44px}
  .tool-finish{flex:0 0 58px;min-width:58px}
  .tool-ghost-wide{flex:1.15 1 0;min-width:82px}
  .tool-ghost-wide .tool-chip{justify-content:space-between;padding:0 8px}
  .tool-ghost-item{flex:0.85 1 0;min-width:62px}

  .loading-copy-status{padding:12px;color:var(--text2);font-size:13px}
  .message{display:flex;align-items:center;gap:6px;background:var(--bg3);border:1px solid var(--border);border-left:3px solid var(--gold);border-radius:var(--radius-sm);padding:5px 10px;margin:3px 0;flex-shrink:0}
  .message.error{border-left-color:var(--danger-text);color:var(--danger-text)}
  .message p{font-size:11.5px;line-height:1.35;margin:0;flex:1;min-width:0}
  .guest-draft{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:6px 10px;padding:6px 10px;margin:3px 0;background:var(--bg3);border:1px solid var(--border);border-left:3px solid var(--gold);border-radius:var(--radius-sm);flex-shrink:0}
  .guest-draft p{font-size:11.5px;flex:1 1 200px;min-width:0;margin:0;line-height:1.35;color:var(--text)}
  .guest-draft .guest-adopt-btn{font-size:11.5px;font-weight:600;min-height:44px;padding:6px 12px;border-radius:var(--radius-sm);border-color:var(--gold);background:var(--card);color:var(--brown);white-space:normal;text-align:center;flex-shrink:0}

  /* Workspace Grid + Reference Panel + Divider + Editor Panel */
  .writing-grid{display:flex;flex-direction:column;flex:1;min-height:0;overflow:hidden}
  .source-panel,.editor-panel{display:flex;flex-direction:column;min-width:0;min-height:0;background:var(--copy-paper);color:var(--copy-paper-ink)}
  .source-panel{flex:0 1 auto;max-height:38%;overflow:hidden;border-bottom:0}
  .editor-panel{flex:1 1 0;overflow:hidden;position:relative}
  .writing-grid.source-hidden .source-panel,.writing-grid.ghost-enabled .source-panel{display:none}
  .source-top-row{display:flex;align-items:center;justify-content:space-between;gap:6px;height:44px;padding:0 10px;background:var(--bg2);border-bottom:1px solid var(--border2);overflow:hidden;flex-shrink:0}
  .source-badge{display:inline-flex;align-items:center;gap:5px;font-size:11px;font-weight:700;color:var(--brown);background:var(--gold-light);border:1px solid var(--border);height:26px;padding:0 9px;border-radius:999px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0}
  .source-sync-stat{font-variant-numeric:tabular-nums}
  .source-zoom-group{display:inline-flex;align-items:center;gap:2px;flex-shrink:0}
  .source-zoom-btn{min-width:44px;min-height:44px;height:44px;padding:9px 2px;border:0;background:transparent;box-shadow:none;background-image:none;display:inline-flex;align-items:center;justify-content:center}
  .source-zoom-chip{width:100%;height:26px;padding:0 7px;border-radius:8px;border:1px solid var(--border);background:var(--card);color:var(--text);font-size:11.5px;font-weight:700;display:inline-flex;align-items:center;justify-content:center;box-shadow:var(--glass-button-shadow)}
  .source{flex:1;min-height:0;font-family:var(--font-reader,serif);font-size:16px;line-height:1.75;user-select:none;-webkit-user-select:none;overflow-wrap:anywhere;overflow-y:auto;overscroll-behavior:contain;padding:8px 14px 16px;color:var(--copy-paper-ink)}
  .source.admin-copy{user-select:text;-webkit-user-select:text}
  .source-line--current{background:var(--gold-light);padding:1px 4px;border-radius:4px;color:var(--copy-paper-ink)}
  .copy-writing .source-word--current{background:var(--gold);color:var(--on-gold)}
  .speech-status{margin:0;padding:3px 10px;font-size:11px;color:var(--brown);background:var(--gold-light);border-bottom:1px solid var(--border2);flex-shrink:0}
  .copy-writing :global(.rich-copy),.copy-writing :global(.rich-copy-ghost){color:var(--copy-paper-ink)}
  .copy-writing :global(.rich-copy[data-empty='true']::before){color:var(--copy-paper-ink);opacity:.55}

  /* Clear Divider between Kinh mẫu and Bản chép */
  .pane-divider{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:3px 12px;min-height:24px;background:var(--bg3);border-top:1px solid var(--border);border-bottom:1.5px solid var(--gold);box-shadow:0 2px 6px rgba(28,26,21,.06);flex-shrink:0;z-index:2}
  :global([data-theme="dark"]) .pane-divider{box-shadow:0 2px 8px rgba(0,0,0,.3)}
  .divider-label{font-size:10.5px;font-weight:800;letter-spacing:.04em;color:var(--brown);text-transform:uppercase;white-space:nowrap}
  .tablet-paper-head{display:none;align-items:center;justify-content:space-between;padding:7px 14px;background:var(--bg3);border-bottom:1.5px solid var(--gold);flex-shrink:0}

  .copy-mismatch-hint{display:inline-flex;align-items:center;gap:4px;padding:4px var(--space-page);font-size:var(--font-size-meta);color:var(--danger-text);font-weight:600;flex-shrink:0}
  .review-actions{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:6px 12px;background:var(--bg2);border-top:1px solid var(--border2);flex-shrink:0}
  .review-actions button{font-size:12px;padding:6px 12px}
  .review-actions strong{font-size:11px;color:var(--brown)}
  .btn-next-block{display:inline-flex;align-items:center;gap:6px;padding:6px 14px;min-height:44px;border-radius:var(--radius-control);background:var(--gold);color:var(--on-gold);border:1px solid var(--gold);font-weight:700;font-size:12px}

  /* Slim Session Info + Compact Pill Bottom Bar */
  .session-bar{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:2px 10px;background:var(--bg2);border-top:1px solid var(--border);font-size:10.5px;color:var(--text2);font-variant-numeric:tabular-nums;flex-shrink:0}
  .bottom-action-bar{display:flex;align-items:center;gap:4px;padding:0 4px;height:44px;background:var(--bg2);border-top:1px solid var(--border2);overflow:hidden;flex-shrink:0}
  .bottom-btn{height:44px;min-height:44px;min-width:44px;flex:1 1 0;padding:8px 0;border:0;background:transparent;box-shadow:none;background-image:none;display:inline-flex;align-items:center;justify-content:center;cursor:pointer}
  .bottom-pill{width:100%;height:28px;padding:0 6px;border-radius:999px;border:1px solid var(--border);background:var(--card);color:var(--text2);font-size:11px;font-weight:600;display:inline-flex;align-items:center;justify-content:center;gap:3px;white-space:nowrap;box-shadow:var(--glass-button-shadow)}
  .bottom-btn.active .bottom-pill{background:var(--gold-light);border-color:var(--gold);color:var(--brown);font-weight:700}
  .bottom-btn.primary-gold .bottom-pill{border:0;background:var(--gold);color:var(--on-gold);font-weight:700}
  .bottom-btn.primary-gold.section-ready .bottom-pill{box-shadow:0 0 0 2px color-mix(in srgb,var(--gold) 35%,transparent)}
  .bottom-btn:focus-visible,.tool-btn.is-compact:focus-visible,.source-zoom-btn:focus-visible{outline:none}
  .bottom-btn:focus-visible .bottom-pill,.tool-btn.is-compact:focus-visible .tool-chip,.source-zoom-btn:focus-visible .source-zoom-chip{outline:2px solid var(--gold);outline-offset:2px}

  /* Desktop & Tablet split-view (>= 701px) */
  @media(min-width:701px){
    .writing-bar{display:grid;grid-template-columns:minmax(min(30%,14rem),1fr) minmax(0,2fr) minmax(min(30%,14rem),1fr);padding:6px 0}
    .writing-bar>.icon-button{justify-self:start}
    .normal-tools,.ghost-tools{padding:0 8px;gap:6px;justify-content:center}
    .tool-font{flex:0 1 140px}
    .writing-grid{display:grid;grid-template-columns:minmax(0,46fr) 10px minmax(0,54fr);gap:0;border:1px solid var(--border);border-radius:16px;margin:6px 0;background:var(--copy-paper)}
    .writing-grid.source-hidden,.writing-grid.ghost-enabled{grid-template-columns:minmax(0,1fr)}
    .source-panel{max-height:none;height:100%}
    .pane-divider{width:10px;padding:0;flex-direction:column;justify-content:center;border-top:0;border-bottom:0;border-left:1px solid var(--border);border-right:1px solid var(--border);box-shadow:none}
    .pane-divider>*{display:none}
    .pane-divider::after{content:'';width:2px;height:44px;border-radius:999px;background:var(--gold);opacity:.7}
    .tablet-paper-head{display:flex}
    .source{padding:12px 18px 20px}
    .mobile-writing-options{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.25fr);align-items:center;gap:6px 10px}
  }

  /* Compact Phone & Open Soft Keyboard (< 701px) */
  @media(max-width:700px){
    .copy-page{padding:20px 14px 90px}
    .stepper li{flex-direction:column;text-align:center;font-size:12px}
    .selection-section{padding:14px;border-radius:18px}
    .books{grid-template-columns:1fr;gap:8px;margin:12px 0 14px}
    .books button{min-height:72px;padding:12px 34px 12px 12px}
    .notice{flex-direction:column;align-items:stretch;gap:6px;padding:8px 10px}
    .notice button{align-self:flex-end}
    .guest-draft,.completion-banner{flex-direction:column;align-items:stretch;gap:6px}
    .guest-draft p{flex:0 0 auto}
    .guest-draft .guest-adopt-btn,.completion-banner button{width:100%}
    .copy-writing{padding:0 max(6px,env(safe-area-inset-right,0px)) max(4px,env(safe-area-inset-bottom)) max(6px,env(safe-area-inset-left,0px))}
    .writing-actions .fullscreen-button{display:none}
    .copy-chapter-location,.session-local-status,.session-mode-note,.session-mode-sep{display:none}
    .mobile-writing-options{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.25fr);align-items:center;gap:6px 10px}
    .mobile-writing-options label{font-size:12px}
    .mobile-writing-options select{min-width:0;width:100%;min-height:44px;padding:6px 10px;border-radius:var(--radius);font-size:13px}
    .options-panel{top:calc(50px + var(--app-safe-top,env(safe-area-inset-top,0px)));right:10px;bottom:max(10px,env(safe-area-inset-bottom,0px));width:min(372px,calc(100% - 20px))}
    .book-run-actions{flex-direction:column;align-items:stretch}
    .copy-review-footer button{flex:1 1 auto}
    .keyboard-open .source-panel{flex:0 0 auto;max-height:30%}
    .keyboard-open .source{max-height:92px;padding:4px 10px 8px;line-height:1.5}
    .copy-writing.normal-keyboard .writing-bar{padding:2px 0}
    .copy-writing.normal-keyboard .copy-chapter-location,.copy-writing.normal-keyboard .chapter-progress{display:none}
    .copy-writing.normal-keyboard .source-panel{max-height:112px}
    .copy-writing.normal-keyboard .source{max-height:64px;padding:0 var(--radius-sm);line-height:1.35}
    .copy-writing.normal-keyboard .pane-divider{min-height:18px;padding:1px 12px}
    .copy-writing.normal-keyboard .session-bar{padding:1px 10px}
    .copy-writing.normal-keyboard.normal-keyboard-short .source{max-height:1.35em}
    .copy-writing.normal-keyboard.normal-keyboard-tiny .source-panel,.copy-writing.normal-keyboard.normal-keyboard-tiny .pane-divider{display:none}
  }

  @media(max-height:520px){
    .writing-bar{padding:3px 0}
    .source-panel{max-height:32%}
    .source{max-height:14dvh}
  }

  /* Drawers & Modals */
  .options-panel{position:absolute;right:max(16px,calc((100vw - 1440px)/2),env(safe-area-inset-right,0px));top:64px;bottom:max(16px,env(safe-area-inset-bottom));width:min(372px,calc(100% - 24px));z-index:10;overflow:auto;box-sizing:border-box;border-radius:var(--radius-card);background:var(--card);border:1px solid var(--border);box-shadow:var(--shadow-xl);padding:0 14px max(16px,env(safe-area-inset-bottom))}
  .options-panel>.panel-heading{position:sticky;top:0;z-index:2;display:flex;align-items:center;justify-content:space-between;background:var(--card);margin:0 -14px;padding:8px 14px;border-bottom:1px solid var(--border2)}
  .options-panel h2{margin:0;font-size:var(--font-size-card-title);font-weight:700;text-align:left}
  .mobile-account-actions{display:flex;flex-wrap:wrap;gap:6px;padding-block:8px}
  .mobile-account-actions .save-button{flex:1;max-width:none}
  .options-message{position:sticky;top:54px;z-index:1;display:flex;align-items:center;gap:6px;background:var(--bg3);border:1px solid var(--border);border-left:3px solid var(--gold);border-radius:var(--radius-sm);padding:5px 8px;margin:6px 0 0}
  .options-message p{margin:0;font-size:11.5px;line-height:1.35;flex:1;min-width:0;color:var(--text)}
  .storage-details,.cloud-panel{padding:10px 0;border-bottom:1px solid var(--border2)}
  .options-panel h3{margin:0 0 6px;font-size:var(--font-size-label);font-weight:700;color:var(--brown);text-align:left}
  .options-panel p{font-size:12px;line-height:1.45;color:var(--text2);margin:4px 0}
  .options-panel button{font-size:12px}
  .cloud-panel ul{list-style:none;padding:0}
  .cloud-panel li{display:flex;align-items:center;flex-wrap:wrap;gap:8px;font-size:12px;margin:8px 0}
  .edition-note{margin-top:10px!important}
  .mobile-writing-options>h3{grid-column:1/-1}
  .setting-row{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:6px}
  .paper-picker{border:0;padding:0;margin:4px 0}
  .paper-picker legend{font-size:var(--font-size-label);font-weight:700;color:var(--brown);margin-bottom:6px}
  .paper-picker>div{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px}
  .paper-picker button{display:flex;flex-direction:row;align-items:center;justify-content:flex-start;gap:6px;min-height:44px;padding:6px 8px;border-radius:var(--radius);font-size:12px;position:relative}
  .paper-picker button.chosen{border-color:var(--gold);box-shadow:inset 0 0 0 1px var(--gold)}
  .paper-picker button :global(svg){position:static;margin-inline-start:auto;flex-shrink:0;color:var(--brown)}
  .paper-swatch{display:grid;place-items:center;width:18px;height:18px;flex-shrink:0;border:1px solid var(--border);border-radius:50%;color:var(--copy-paper-ink)}
  .paper-swatch[data-paper='auto']{background:linear-gradient(120deg,var(--reading-paper-cream) 50%,var(--reading-paper-dark) 50%)}
  .paper-swatch[data-paper='white']{background:var(--reading-paper-white)}
  .paper-swatch[data-paper='cream']{background:var(--reading-paper-cream)}
  .paper-swatch[data-paper='gray']{background:var(--reading-paper-gray)}
  .paper-swatch[data-paper='purple']{background:var(--reading-paper-purple)}
  .paper-swatch[data-paper='dark']{background:var(--reading-paper-dark)}
  .normal-copy-action-buttons,.normal-copy-reference-buttons{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:var(--radius-sm)}
  .normal-copy-reference-buttons{margin-top:var(--radius-sm)}
  .normal-copy-action-buttons>button,.normal-copy-reference-buttons>button{display:flex;align-items:center;justify-content:center;gap:var(--radius-sm);min-width:var(--touch-target-size);min-height:var(--touch-target-size);padding:var(--radius-sm);font-size:var(--font-size-label)}
  .normal-copy-reference-buttons>button:last-child{grid-column:1/-1}

  .source-line--reading{background:rgba(200,150,62,.15)!important;box-shadow:-4px 0 0 var(--gold)!important;border-radius:4px}
  .source-word--reading{background:#ffe58f!important;color:#24180c!important;border-radius:4px;box-shadow:0 0 0 2px #ffe58f,0 2px 6px rgba(212,168,75,.35);display:inline-block}
  :global([data-theme="dark"]) .source-line--reading{background:rgba(212,168,75,.18)!important;box-shadow:-4px 0 0 var(--gold2)!important}
  :global([data-theme="dark"]) .source-word--reading{background:#d4a84b!important;color:#1a0f05!important;box-shadow:0 0 0 2px #d4a84b,0 0 10px rgba(212,168,75,.5)}
  .sr-only{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}

  .copy-reference-toc-dialog{box-sizing:border-box;position:fixed;inset:auto 0 0 0;margin:0 auto;width:100%;max-width:560px;max-height:80vh;max-height:80dvh;padding:0;border:1px solid var(--border);border-bottom:none;border-radius:22px 22px 0 0;background:var(--card);color:var(--text);font-family:var(--font-app);box-shadow:0 -8px 32px rgba(0,0,0,.28);overflow:hidden;flex-direction:column;animation:sheetSlideUp .22s cubic-bezier(.16,1,.3,1)}
  .copy-reference-toc-dialog[open]{display:flex}
  .copy-reference-toc-dialog .sheet-handle{margin:10px auto 4px;flex-shrink:0}
  .copy-reference-toc-dialog::backdrop,.copy-save-dialog::backdrop{background:var(--practice-dialog-backdrop,rgba(0,0,0,.5));backdrop-filter:blur(4px);-webkit-backdrop-filter:blur(4px)}
  .copy-reference-toc-heading{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:6px 18px 12px;border-bottom:1px solid var(--border2);flex-shrink:0}
  .copy-reference-toc-heading h2{margin:0;font-size:var(--font-size-section-title);font-weight:700;color:var(--text)}
  .copy-reference-toc-heading .icon-button{min-width:44px;min-height:44px;width:44px;height:44px;padding:0;display:inline-flex;align-items:center;justify-content:center;border-radius:999px;border:1px solid var(--border);background:var(--bg2);color:var(--text);flex-shrink:0}
  .copy-reference-toc-dialog nav{flex:1;min-height:0;overflow-y:auto;overscroll-behavior:contain;display:flex;flex-direction:column;gap:8px;padding:12px 18px calc(18px + env(safe-area-inset-bottom,0px))}
  .copy-reference-toc-dialog nav button{flex:0 0 auto;display:flex;flex-direction:column;align-items:flex-start;justify-content:center;gap:4px;width:100%;height:auto;min-height:46px;padding:10px 14px;border:1px solid var(--border);border-radius:var(--radius-control);background:var(--bg2);color:var(--text);font:inherit;white-space:normal;cursor:pointer;text-align:left;overflow-wrap:anywhere}
  .copy-reference-toc-dialog nav button>span{display:block;width:100%;font-weight:700;font-size:14px;line-height:1.45}
  .copy-reference-toc-dialog nav button.current{background:var(--gold-light);border-color:var(--gold)}
  .copy-reference-toc-dialog small{display:flex;align-items:center;gap:4px;color:var(--brown);font-weight:600;margin-top:0}

  .copy-review{position:fixed;inset:0;margin:auto;height:fit-content;width:min(calc(100% - var(--space-page) * 2),32rem);max-height:70vh;max-height:min(70dvh,calc(var(--copy-viewport-height,100dvh) - var(--space-page) * 2),38rem);box-sizing:border-box;padding:0;overflow:hidden;background:color-mix(in srgb,var(--card) 96%,transparent);color:var(--text);border:1px solid var(--border);border-radius:var(--radius-card);box-shadow:var(--shadow-xl)}
  .copy-review[open]{display:flex;flex-direction:column}
  .copy-review::backdrop{background:var(--practice-dialog-backdrop);backdrop-filter:blur(4px);-webkit-backdrop-filter:blur(4px)}
  .copy-review-header,.copy-review-footer{display:flex;align-items:center;gap:var(--radius-sm);padding:var(--space-page);flex-shrink:0}
  .copy-review-header{flex-wrap:wrap;justify-content:space-between;border-bottom:1px solid var(--border)}
  .copy-review-header h2{font-size:var(--font-size-card-title)}
  .copy-review-header p{flex-basis:100%;color:var(--text2)}
  .copy-review-body{min-height:0;padding:var(--space-page);overflow:auto;overscroll-behavior:contain}
  .copy-review-body :global(.review-complete-mark){color:var(--gold);margin-bottom:var(--radius-sm)}
  .copy-review-list{list-style:none;padding:0;margin:0;display:grid;gap:var(--radius-sm)}
  .copy-review-list button{width:100%;display:grid;grid-template-columns:auto minmax(0,1fr) auto;align-items:center;gap:var(--radius-sm);text-align:start;overflow-wrap:anywhere}
  .copy-review-list button>span:first-child{color:var(--danger-text);font-variant-numeric:tabular-nums}
  .copy-review-footer{border-top:1px solid var(--border);justify-content:flex-end;flex-wrap:wrap}

  .copy-save-dialog{width:min(var(--dialog-compact-width),calc(100% - var(--space-page) * 2));max-height:calc(100dvh - var(--space-page) * 2 - env(safe-area-inset-top) - env(safe-area-inset-bottom));margin:auto;padding:var(--space-page);overflow:auto;border:1px solid var(--dialog-surface-border,var(--border));border-radius:var(--radius-card);background:var(--dialog-surface-background,var(--card));color:var(--text);box-shadow:var(--dialog-surface-shadow,var(--shadow-xl));font-family:var(--font-app)}
  .copy-save-dialog-header{display:flex;align-items:flex-start;justify-content:space-between;gap:var(--dialog-action-gap)}
  .copy-save-dialog h2{margin:0;padding-top:0;text-align:center;line-height:1.5;font-size:var(--font-size-dialog-title)}
  .copy-save-dialog-header h2{flex:1}
  .copy-save-dialog-close{margin:-6px -6px 0 0;min-width:var(--touch-target-size);min-height:var(--touch-target-size);border-color:transparent;background:transparent;color:var(--text2)}
  .copy-save-dialog p{margin:var(--dialog-action-space) 0;font-size:var(--font-size-body);color:var(--text2)}
  .copy-save-actions,.copy-save-dialog-actions,:global(body:has(.copy-page) .app-dialog-actions){display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:var(--radius);align-items:stretch;margin-top:var(--space-page)}
  .copy-save-actions>button,.copy-save-dialog-actions>button,:global(body:has(.copy-page) .app-dialog-actions>button){display:flex;align-items:center;justify-content:center;box-sizing:border-box;width:100%;min-width:var(--touch-target-size);min-height:calc(var(--touch-target-size) + var(--radius));height:100%;padding:var(--radius) var(--radius-sm);border-radius:var(--radius-control);font-size:var(--font-size-label);font-weight:600;white-space:normal;overflow-wrap:anywhere;text-align:center}
  .copy-save-actions>button:only-child,.copy-save-dialog-actions>button:only-child,:global(body:has(.copy-page) .app-dialog-actions>button:only-child){grid-column:1/-1}
  .copy-save-feedback--error h2{color:var(--danger-text)}

  .mode-selection{max-width:900px;margin-inline:auto}
  .mode-selection fieldset{border:0;padding:0;margin:var(--space-page) 0}
  .mode-selection legend{padding:0 0 var(--radius);color:var(--text2)}
  .copy-mode-options{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:var(--space-page)}
  .copy-mode-choice{display:flex;align-items:flex-start;gap:var(--radius);padding:var(--space-page);background:var(--bg2);border:1px solid var(--border);border-radius:var(--radius);min-height:44px;background-image:linear-gradient(145deg,var(--glass-button-edge),transparent 60%);box-shadow:var(--glass-button-shadow)}
  .copy-mode-choice:has(input:checked){border-color:var(--gold);box-shadow:inset 0 0 0 1px var(--gold),var(--glass-button-shadow)}
  .copy-mode-choice input{accent-color:var(--gold);width:20px;height:20px;flex-shrink:0;margin-top:3px}
  .copy-mode-choice>span,.copy-mode-choice>span>span{display:block}
  .copy-mode-choice strong{display:block;margin-bottom:var(--radius);color:var(--text);font-size:var(--font-size-card-title)}
  .copy-mode-choice>span>span{color:var(--text2);line-height:1.6}
  .ended-copying{text-align:center}
  @media(max-width:700px){.copy-mode-options{grid-template-columns:1fr}}

  button:not(.is-compact):not(.source-zoom-btn):not(.bottom-btn),.book-run-actions a,:global(body:has(.copy-page) .app-dialog-actions button){background-image:linear-gradient(145deg,var(--glass-button-edge),transparent 55%);box-shadow:var(--glass-button-shadow);transition:box-shadow var(--motion-press) var(--ease-standard),border-color var(--motion-press) var(--ease-standard)}
  button:active:not(:disabled),.book-run-actions a:active,:global(body:has(.copy-page) .app-dialog-actions button:active:not(:disabled)){box-shadow:var(--glass-button-pressed-shadow)}
  :global(body:has(.copy-page) .tt-topbar button){min-width:44px;min-height:44px}
  @media(prefers-reduced-motion:reduce){button,.book-run-actions a,:global(body:has(.copy-page) .app-dialog-actions button){transition:none}}
  @media(prefers-reduced-transparency:reduce){
    .copy-save-dialog,.copy-review,.copy-reference-toc-dialog,.bottom-sheet-dialog,.options-panel{background:var(--card);backdrop-filter:none;-webkit-backdrop-filter:none}
    .copy-save-dialog::backdrop,.copy-reference-toc-dialog::backdrop,.bottom-sheet-dialog::backdrop{backdrop-filter:none;-webkit-backdrop-filter:none}
  }
  .sr-keyboard-proxy{position:fixed;top:0;left:0;width:1px;height:1px;opacity:0;pointer-events:none;border:0;padding:0;margin:0;font-size:16px}
</style>

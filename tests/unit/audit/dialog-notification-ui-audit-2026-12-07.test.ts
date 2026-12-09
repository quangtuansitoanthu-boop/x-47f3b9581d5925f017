import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (path: string) => readFileSync(path, 'utf8');

describe('Dialog, notification & UI audit fixes (2026-12-07)', () => {
  it('D-01 & N-05: gates startup NotificationPromptModal to native app, respects defaultPrevented on login-required, and uses --on-gold on PWA banner', () => {
    const layout = read('src/routes/+layout.svelte');
    const sessionStatus = read('src/lib/components/auth/SessionStatus.svelte');
    const downloadGate = read('src/lib/components/reader/DownloadGate.svelte');
    const commentsPanel = read('src/lib/components/comments/CommentsPanel.svelte');
    const notifPrompt = read('src/lib/components/notifications/NotificationPromptModal.svelte');

    // NotificationPromptModal mounted inside native-only block
    const nativeBlockMatch = layout.match(/\{#if mounted && isNativeApp\(\)\}([\s\S]*?)\{\/if\}/u);
    expect(nativeBlockMatch?.[1]).toContain('<NotificationPromptModal');
    expect(layout).toMatch(/let notificationPromptBlocking = \$state\(untrack\(\(\) => browser \? isNativeApp\(\) : false\)\)/u);
    expect(layout).toContain('if (event.defaultPrevented) return;');

    // PWA banner contrast & bottom clearance
    expect(layout).toMatch(/\.pwa-update-banner\s*\{[^}]*background:\s*var\(--gold\)/u);
    expect(layout).toMatch(/\.pwa-update-banner\s*\{[^}]*color:\s*var\(--on-gold\)/u);
    expect(layout).toMatch(/\.pwa-update-banner\s*\{[^}]*var\(--bottom-nav-clearance/u);

    // NotificationPromptModal clears success timer
    expect(notifPrompt).toContain('successTimer');
    expect(notifPrompt).toContain('clearTimeout(successTimer)');

    // SessionStatus closes on navigation and coordinates in-place layering with +layout.svelte
    expect(sessionStatus).toContain('onNavigate');
    expect(sessionStatus).toContain('canLayerOverReader');
    expect(downloadGate).toContain('cancelable: true');
    expect(commentsPanel).toContain('cancelable: true');
  });

  it('D-02: guards ReaderBoundary keydown against nested dialogs/comment sheet and upgrades PdfCanvasReader offline modals to <dialog use:modalDialog>', () => {
    const reader = read('src/lib/components/library/ReaderBoundary.svelte');
    const pdf = read('src/lib/components/reader/PdfCanvasReader.svelte');

    expect(reader).toContain("document.querySelector('dialog[open], .pdf-offline-modal-backdrop, .comment-form-panel.open')");
    expect(pdf).toContain("import { modalDialog } from '$lib/browser/modal-dialog'");
    const dialogMatches = pdf.match(/<dialog\s+class="pdf-offline-modal-backdrop"\s+use:modalDialog/gu) ?? [];
    expect(dialogMatches.length).toBe(2);
    expect(pdf).toContain('.pdf-offline-modal-backdrop::backdrop');
  });

  it('D-03: upgrades /ca-nhan logout & delete account modals to <dialog use:modalDialog> with backdrop target check', () => {
    const personal = read('src/routes/ca-nhan/+page.svelte');

    const scrimDialogs = personal.match(/<dialog\s+class="cn-modal-scrim"/gu) ?? [];
    expect(scrimDialogs.length).toBe(2);
    expect(personal).toContain('if (e.target === e.currentTarget && !loggingOut) logoutModalOpen = false;');
    expect(personal).toContain('.cn-modal-scrim::backdrop');
  });

  it('D-04: upgrades ThanhTinhScreen 4 sub-modals to <dialog use:modalDialog> without swallowing Escape', () => {
    const thanhTinh = read('src/lib/components/practice/thanh-tinh/ThanhTinhScreen.svelte');

    expect(thanhTinh).toContain("import { modalDialog } from '$lib/browser/modal-dialog'");
    const subDialogs = thanhTinh.match(/<dialog\s+class="modal-backdrop reference-view"/gu) ?? [];
    expect(subDialogs.length).toBe(4);
    expect(thanhTinh).not.toContain('onkeydown={(e) => e.stopPropagation()}');
    expect(thanhTinh).toContain('.modal-backdrop::backdrop');
  });

  it('D-05 & N-01: uses locale-independent selectors in native-back-button and safe-area/player-aware toast styling', () => {
    const backBtn = read('src/lib/browser/native-back-button.ts');

    expect(backBtn).not.toContain('[aria-label="Đóng danh sách đánh dấu"]');
    expect(backBtn).toContain('.pdf-bookmark-panel .pdf-bookmark-close-btn');
    expect(backBtn).toContain('#pdf-offline-panel > header button');
    expect(backBtn).toContain('.comment-form-panel.open .comment-form-close');
    expect(backBtn).toContain('.pt-resume-dialog.show .pt-resume-close');
    expect(backBtn).toContain("toast.setAttribute('role', 'status')");
    expect(backBtn).toContain('var(--bottom-nav-clearance');
    expect(backBtn).toContain('var(--audio-player-top');
    expect(backBtn).toContain('var(--font-app)');
  });

  it('D-06: PhapBaoModal locks scroll, handles Escape, and preserves history sentinel on step back', () => {
    const phapBao = read('src/lib/components/phap-bao/PhapBaoModal.svelte');

    expect(phapBao).toContain("import { acquireScrollLock } from '$lib/browser/scroll-lock'");
    expect(phapBao).toContain("event.key === 'Escape'");
    expect(phapBao).toMatch(/onModalPopState[\s\S]*phapBaoModal:\s*true/u);
  });

  it('D-07: AudioResumePrompt handles Escape, marks hidden state inert, and ensures 44px button targets + close clearance', () => {
    const resume = read('src/lib/components/audio/AudioResumePrompt.svelte');

    expect(resume).toContain("event.key === 'Escape'");
    expect(resume).toContain('inert={!visible}');
    expect(resume).toContain('min-height:var(--touch-target-size)');
    expect(resume).toContain('padding-inline-end:30px');
  });

  it('D-08: chep-kinh dialogs call event.preventDefault() inside oncancel', () => {
    const copying = read('src/routes/tu-tap/chep-kinh/+page.svelte');

    expect(copying).toContain('oncancel={(event) => { event.preventDefault(); saveFeedback = null; }}');
    expect(copying).toContain("oncancel={(event) => { event.preventDefault(); finishLeaveChoice('stay'); }}");
    expect(copying).toContain('oncancel={(event) => { event.preventDefault(); finishCloudChoice(false); }}');
  });

  it('N-02, N-03, N-04: fixes Dark Mode toast contrast, ReadingAdoptionPrompt z-index/tokens, and mobile error toast wrapping', () => {
    const dhammapada = read('src/lib/components/home/DailyDhammapadaCard.svelte');
    const adoption = read('src/lib/components/reader/ReadingAdoptionPrompt.svelte');
    const miniPlayer = read('src/lib/components/audio/AudioMiniPlayer.svelte');

    expect(dhammapada).toMatch(/\.copied-toast\s*\{[^}]*background:\s*var\(--text\)/u);
    expect(dhammapada).toMatch(/\.copied-toast\s*\{[^}]*color:\s*var\(--bg\)/u);
    expect(dhammapada).toContain('prefers-reduced-motion: reduce');

    expect(adoption).not.toContain('z-index:9998');
    expect(adoption).toContain('min-height:var(--touch-target-size,44px)');
    expect(adoption).toContain('color:var(--on-gold,#24180c)');
    expect(adoption).toContain('color:var(--danger-text,#a1342a)');

    expect(miniPlayer).toMatch(/@media\s*\(max-width:\s*480px\)\s*\{[\s\S]*\.pt-mp-error-toast[\s\S]*white-space:\s*normal/u);
    expect(miniPlayer).toMatch(/@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{[\s\S]*\.pt-mp-error-toast/u);
  });

  it('U-01..U-05: fixes FeedbackEmailModal, SessionStatus, AudioCatalog EN confirm, CommentsPanel, GuideConfirmModal, and removes orphan component', () => {
    const feedback = read('src/lib/components/feedback/FeedbackEmailModal.svelte');
    const sessionStatus = read('src/lib/components/auth/SessionStatus.svelte');
    const audioCatalog = read('src/lib/components/audio/AudioCatalog.svelte');
    const comments = read('src/lib/components/comments/CommentsPanel.svelte');
    const guideConfirm = read('src/lib/components/guide/GuideConfirmModal.svelte');

    expect(feedback).not.toContain('navigator.userAgent');
    expect(feedback).not.toContain('tutam-mobile');
    expect(feedback).toContain('Device Info:');
    expect(feedback).toContain('Recipient:');
    expect(feedback).toMatch(/\.fem-close-btn\s*\{[^}]*width:\s*44px[^}]*height:\s*44px/u);
    expect(feedback).toMatch(/\.fem-topic-pill--active\s*\{[^}]*color:\s*var\(--on-gold\)/u);
    expect(feedback).toMatch(/\.fem-btn-send\s*\{[^}]*color:\s*var\(--on-gold\)/u);

    expect(sessionStatus).toContain('.login-dialog>.close{position:absolute;top:10px;right:10px;display:flex;width:44px;height:44px');
    expect(sessionStatus).toContain('.logout-actions button{min-height:44px');
    expect(sessionStatus).not.toContain('background:#f0f0f0');
    expect(sessionStatus).not.toContain('background:#fff0f0');
    expect(sessionStatus).not.toContain('background:#e0e0e0');

    expect(audioCatalog).toContain('Delete offline download for album');

    expect(comments).toContain('{#if error}<div class="comments__error" role="alert">{error}</div>{/if}');
    expect(comments).toContain('.cf-btn-cancel,.cf-btn-submit{min-height:44px');
    expect(comments).toContain('color:var(--on-gold)');
    expect(comments).toMatch(/\.cf-btn-login\{[^}]*min-height:44px/u);

    expect(guideConfirm).toMatch(/\.guide-btn-confirm\s*\{[^}]*background:\s*var\(--gold\)[^}]*color:\s*var\(--on-gold\)/u);
    expect(guideConfirm).toContain('prefers-reduced-motion: reduce');

    expect(existsSync('src/lib/components/layout/NativeStartupNotificationPrompt.svelte')).toBe(false);
  });
});

<script lang="ts">
  import { modalDialog } from '$lib/browser/modal-dialog';
  import { remoteScriptureImageUrl, type RemoteScriptureBook, type RemoteScriptureProgress } from '$lib/browser/remote-scriptures';
  import { formatScriptureBytes, remoteScriptureCopy } from '$lib/i18n/remote-scriptures';
  import type { AppLocale } from '$lib/i18n/translations';

  interface Props {
    book: RemoteScriptureBook;
    locale: AppLocale;
    progress: RemoteScriptureProgress | null;
    error?: string;
    onDownload: () => void;
    onClose: () => void;
  }
  let { book, locale, progress, error = '', onDownload, onClose }: Props = $props();
  const t = $derived(remoteScriptureCopy(locale));
  const edition = $derived(locale === 'en' ? book.editions.en : book.editions.vi);
  const busy = $derived(progress !== null && !error);
  const percent = $derived(Math.min(100, Math.max(0, progress?.percent ?? 0)));
</script>

{#if edition}
  <dialog use:modalDialog class="scripture-download" aria-label={t.title}
    oncancel={(event) => { event.preventDefault(); if (!busy) onClose(); }}
    onclick={(event) => { if (event.target === event.currentTarget && !busy) onClose(); }}>
    <div class="scripture-download__panel" class:scripture-download__panel--busy={busy}>
      {#if !busy}
        <div class="scripture-download__heading">
          <h2>{t.title}</h2>
          <button type="button" class="scripture-download__close" aria-label={t.close} onclick={onClose}>×</button>
        </div>
      {/if}
      <div class="scripture-download__book">
        <img
          src={remoteScriptureImageUrl(edition.coverKey)}
          alt={t.cover}
          width="48"
          height="72"
          onerror={(event) => {
            const img = event.currentTarget as HTMLImageElement;
            const fallback = `https://media.quangtu.vn/${edition.coverKey}`;
            if (img.src !== fallback) img.src = fallback;
          }}
        />
        <div>
          <strong>{edition.title}</strong>
          <small>{book.editions.en ? t.bilingual : t.vietnamese} · {formatScriptureBytes(book.bytes, locale)}</small>
        </div>
      </div>
      {#if busy && progress}
        <div class="scripture-download__numbers" aria-live="polite" aria-atomic="true">
          <strong>{Math.floor(percent)}%</strong>
          <span>{formatScriptureBytes(progress.receivedBytes, locale)} / {formatScriptureBytes(progress.totalBytes, locale)}</span>
        </div>
        <progress value={percent} max="100" aria-label={t.progress}></progress>
        <button type="button" data-modal-focus class="scripture-download__cancel" onclick={onClose}>{t.cancel}</button>
      {:else}
        {#if error}<p class="scripture-download__error" role="alert">{error}</p>
        {:else}<p class="scripture-download__hint">{t.hint}</p>{/if}
        <button type="button" data-modal-focus class="scripture-download__primary" onclick={onDownload}>{error ? t.retry : t.download}</button>
      {/if}
    </div>
  </dialog>
{/if}

<style>
  /* Phong cách 3D Pha lê — Hộp thoại tải kinh ngoại tuyến */
  .scripture-download{position:fixed;inset:0;display:flex;align-items:center;justify-content:center;width:100%;height:100dvh;max-width:none;max-height:none;margin:0;border:0;box-sizing:border-box;padding:max(var(--dialog-action-space),env(safe-area-inset-top)) max(var(--dialog-action-space),env(safe-area-inset-right)) max(var(--dialog-action-space),env(safe-area-inset-bottom)) max(var(--dialog-action-space),env(safe-area-inset-left));background:transparent;color:var(--text)}
  .scripture-download::backdrop{background:var(--practice-dialog-backdrop);backdrop-filter:blur(4px)}
  .scripture-download__panel{position:relative;overflow:auto;width:100%;max-width:calc(var(--dialog-compact-width) - var(--space-page));max-height:var(--practice-dialog-height);box-sizing:border-box;padding:calc(var(--space-page)/2) var(--dialog-action-space) var(--dialog-action-space);border:1px solid var(--dialog-glass-border);border-radius:var(--radius-card);background:linear-gradient(165deg,var(--card) 0%,var(--bg2) 100%);box-shadow:inset 0 1.5px 0 var(--glass-button-edge),inset 0 -3.5px 0 color-mix(in srgb,var(--on-gold) 12%,transparent),var(--shadow-xl);font-family:var(--font-app)}
  .scripture-download__panel--busy{padding-top:var(--dialog-action-space)}
  .scripture-download__heading{display:flex;align-items:center;justify-content:space-between;gap:var(--dialog-action-gap);margin-bottom:calc(var(--dialog-action-gap)*.75)}
  h2{margin:0;font-size:var(--font-size-dialog-title);font-weight:700}
  button{min-height:var(--touch-target-size);border:0;border-radius:var(--radius-control);font:inherit;cursor:pointer;transition:transform var(--motion-press) var(--ease-standard),box-shadow var(--motion-press) var(--ease-standard),filter var(--motion-press) var(--ease-standard)}
  button:focus-visible{outline:2px solid var(--gold);outline-offset:2px}
  .scripture-download__close{flex:none;width:var(--touch-target-size);padding:0;border:1px solid var(--border);border-radius:var(--radius-pill);background:linear-gradient(155deg,var(--card),var(--bg2));box-shadow:inset 0 1px 0 var(--glass-button-edge),var(--shadow-sm);color:var(--text2);font-size:var(--font-size-dialog-count)}
  .scripture-download__book{display:flex;align-items:center;gap:var(--notice-padding);padding:calc(var(--notice-padding)*.75);border:1px solid var(--border);border-radius:var(--radius-control);background:color-mix(in srgb,var(--gold-light) 45%,var(--card));text-align:left}
  img{flex:none;object-fit:cover;border:1px solid var(--dialog-glass-border);border-radius:var(--radius-sm);box-shadow:var(--shadow-sm)}
  .scripture-download__book>div{min-width:0}
  .scripture-download__book strong{display:block;font-size:var(--font-size-card-title);line-height:1.5;overflow-wrap:anywhere;text-transform:uppercase}
  small{display:block;margin-top:calc(var(--dialog-action-gap)*.625);color:var(--text2);font-size:var(--font-size-label)}
  .scripture-download__hint,.scripture-download__error{margin:calc(var(--space-page)/2) 0;color:var(--text2);font-size:var(--font-size-label);line-height:1.5}
  .scripture-download__error{color:var(--danger-text)}
  .scripture-download__primary{width:100%;padding:calc(var(--space-page)/2) var(--dialog-action-space);border:1px solid var(--gold);background:linear-gradient(180deg,var(--glass-button-edge) 0%,transparent 48%),linear-gradient(145deg,var(--gold2) 0%,var(--gold) 100%);box-shadow:inset 0 1.5px 0 var(--glass-button-edge),inset 0 -3.5px 0 color-mix(in srgb,var(--practice-coin-rim) 28%,transparent),0 8px 18px -6px color-mix(in srgb,var(--gold) 36%,transparent);color:var(--on-gold);font-size:var(--font-size-label);font-weight:700}
  .scripture-download__primary:hover{filter:brightness(1.04);transform:translateY(-1px)}
  .scripture-download__primary:active{transform:translateY(1.5px) scale(.98);box-shadow:var(--glass-button-pressed-shadow)}
  .scripture-download__numbers{display:flex;align-items:baseline;justify-content:space-between;gap:var(--dialog-action-gap);margin-top:var(--notice-padding)}
  .scripture-download__numbers strong{font-size:var(--font-size-dialog-count)}
  .scripture-download__numbers span{color:var(--text2);font-size:var(--font-size-label);text-align:right}
  progress{display:block;width:100%;height:calc(var(--dialog-action-gap)*.85);margin:var(--dialog-action-gap) 0 calc(var(--dialog-action-gap)/2);border:1px solid var(--border);border-radius:var(--radius-pill);overflow:hidden;background:var(--bg3);box-shadow:inset 0 1px 2px color-mix(in srgb,var(--on-gold) 12%,transparent);appearance:none}
  progress::-webkit-progress-bar{background:var(--bg3)}
  progress::-webkit-progress-value{background:linear-gradient(90deg,var(--gold),var(--gold2))}
  progress::-moz-progress-bar{background:linear-gradient(90deg,var(--gold),var(--gold2))}
  .scripture-download__cancel{display:block;margin:var(--dialog-action-gap) auto 0;padding:0 var(--dialog-action-space);border:1px solid var(--border);background:linear-gradient(155deg,var(--card),var(--bg2));box-shadow:inset 0 1px 0 var(--glass-button-edge),var(--shadow-sm);color:var(--text2);font-size:var(--font-size-label);font-weight:600}
  @media (prefers-reduced-motion:reduce){button,.scripture-download__primary{transition:none;transform:none}}
</style>

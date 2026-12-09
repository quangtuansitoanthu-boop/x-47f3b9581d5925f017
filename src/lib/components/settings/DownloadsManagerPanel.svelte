<script lang="ts">
  import { onMount } from 'svelte';
  import { modalDialog } from '$lib/browser/modal-dialog';
  import { getLocaleContext } from '$lib/stores/locale.svelte';
  import {
    clearAllDownloads,
    clearDownloadGroup,
    deleteDownloadItem,
    formatDownloadBytes,
    loadDownloadInventory,
    type DownloadGroupId,
    type DownloadInventory,
  } from '$lib/browser/downloads-manager';
  import { downloadsManagerCopy } from '$lib/i18n/downloads-manager';

  interface Props {
    principalId?: string | null;
  }

  let { principalId = null }: Props = $props();
  const localeStore = getLocaleContext();
  const lang = $derived<'vi' | 'en'>(localeStore.current === 'en' ? 'en' : 'vi');
  const copy = $derived(downloadsManagerCopy[lang]);

  let inventory = $state<DownloadInventory>({ groups: [], totalBytes: 0 });
  let loading = $state(true);
  let busy = $state(false);
  let errorMsg = $state('');
  let noticeMsg = $state('');
  let pendingConfirm = $state<{
    message: string;
    action: () => Promise<void>;
  } | null>(null);

  async function refresh() {
    loading = true;
    errorMsg = '';
    try {
      inventory = await loadDownloadInventory(principalId, lang);
    } catch {
      errorMsg = copy.loadError;
    } finally {
      loading = false;
    }
  }

  onMount(() => {
    void refresh();
  });

  function askConfirm(message: string, action: () => Promise<void>) {
    if (busy) return;
    pendingConfirm = { message, action };
  }

  async function confirmDelete() {
    const current = pendingConfirm;
    if (!current || busy) return;
    pendingConfirm = null;
    busy = true;
    errorMsg = '';
    noticeMsg = '';
    try {
      await current.action();
      inventory = await loadDownloadInventory(principalId, lang);
      noticeMsg = copy.deletedNotice;
    } catch {
      errorMsg = copy.deleteError;
    } finally {
      busy = false;
    }
  }

  function requestDeleteItem(groupId: DownloadGroupId, itemId: string, title: string, bytes: number) {
    askConfirm(
      copy.confirmItem(title, formatDownloadBytes(bytes, lang)),
      () => deleteDownloadItem(groupId, itemId, principalId),
    );
  }

  function requestClearGroup(groupId: DownloadGroupId, bytes: number) {
    askConfirm(
      copy.confirmGroup(copy.groupTitles[groupId], formatDownloadBytes(bytes, lang)),
      () => clearDownloadGroup(groupId, inventory, principalId),
    );
  }

  function requestClearAll() {
    askConfirm(
      copy.confirmAll(formatDownloadBytes(inventory.totalBytes, lang)),
      () => clearAllDownloads(inventory, principalId),
    );
  }
</script>

<div class="dm-wrap">
  {#if noticeMsg}
    <p class="dm-notice" role="status">{noticeMsg}</p>
  {/if}
  {#if errorMsg}
    <div class="dm-error" role="alert">
      <span>{errorMsg}</span>
      <button type="button" class="dm-retry-btn" onclick={() => void refresh()}>{copy.retry}</button>
    </div>
  {/if}

  {#if loading}
    <p class="dm-loading" role="status">{copy.loading}</p>
  {:else if inventory.groups.length === 0}
    <section class="dm-empty-card">
      <h2>{copy.emptyTitle}</h2>
      <p>{copy.emptyDesc}</p>
    </section>
  {:else}
    <section class="dm-summary-card">
      <div class="dm-summary-top">
        <div>
          <span class="dm-summary-label">{copy.summaryLabel}</span>
          <strong class="dm-summary-size">{formatDownloadBytes(inventory.totalBytes, lang)}</strong>
        </div>
        <button type="button" class="dm-danger-btn" disabled={busy} onclick={requestClearAll}>
          {copy.clearAll}
        </button>
      </div>
      <p class="dm-summary-note">{copy.summaryNote}</p>
    </section>

    {#each inventory.groups as group (group.id)}
      <section class="dm-group-card">
        <header class="dm-group-head">
          <div>
            <h3>{copy.groupTitles[group.id]}</h3>
            <p>{copy.itemCount(group.items.length)} · {formatDownloadBytes(group.totalBytes, lang)}</p>
          </div>
          <button
            type="button"
            class="dm-group-clear-btn"
            disabled={busy}
            onclick={() => requestClearGroup(group.id, group.totalBytes)}
          >
            {copy.clearGroup}
          </button>
        </header>
        <div class="dm-item-list">
          {#each group.items as item (item.id)}
            <div class="dm-item-row">
              <div class="dm-item-info">
                <div class="dm-item-title">{item.title}</div>
                <div class="dm-item-sub">
                  {#if item.subtitle}{item.subtitle} · {/if}{formatDownloadBytes(item.bytes, lang)}
                </div>
              </div>
              <button
                type="button"
                class="dm-item-del-btn"
                disabled={busy}
                aria-label={`${copy.deleteItem} ${item.title}`}
                onclick={() => requestDeleteItem(group.id, item.id, item.title, item.bytes)}
              >
                {copy.deleteItem}
              </button>
            </div>
          {/each}
        </div>
      </section>
    {/each}
  {/if}
</div>

{#if pendingConfirm}
  <dialog
    class="dm-confirm-dialog"
    data-dialog-glass
    use:modalDialog
    oncancel={(event) => { event.preventDefault(); if (!busy) pendingConfirm = null; }}
    aria-labelledby="dm-confirm-title"
  >
    <h2 id="dm-confirm-title">{copy.confirmTitle}</h2>
    <p>{pendingConfirm.message}</p>
    <div class="dm-dlg-actions">
      <button type="button" disabled={busy} onclick={() => (pendingConfirm = null)}>{copy.confirmKeep}</button>
      <button type="button" class="confirm" disabled={busy} onclick={() => void confirmDelete()}>{copy.confirmDelete}</button>
    </div>
  </dialog>
{/if}

<style>
  .dm-wrap { display: flex; flex-direction: column; gap: 14px; font-family: var(--font-app); }
  .dm-notice { margin: 0; padding: 10px 14px; border-radius: var(--radius-control); background: var(--bg2); border: 1px solid var(--gold); color: var(--text); font-size: var(--font-size-body); }
  .dm-error { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 10px 14px; border-radius: var(--radius-control); background: var(--bg2); border: 1px solid var(--danger-text); color: var(--danger-text); font-size: var(--font-size-body); }
  .dm-retry-btn { min-height: 44px; padding: 0 14px; border-radius: var(--radius-control); border: 1px solid var(--border); background: var(--card); color: var(--text); font: inherit; font-weight: 700; cursor: pointer; }
  .dm-loading { margin: 0; padding: 18px; text-align: center; color: var(--text2); font-size: var(--font-size-body); }
  .dm-empty-card { padding: 24px 16px; text-align: center; border-radius: var(--radius-card); border: 1px solid var(--border); background: var(--card); }
  .dm-empty-card h2 { margin: 0 0 6px; font-size: var(--font-size-card-title); color: var(--text); }
  .dm-empty-card p { margin: 0; font-size: var(--font-size-body); color: var(--text2); line-height: 1.5; }
  .dm-summary-card { padding: 16px; border-radius: var(--radius-card); border: 1px solid var(--border); background: var(--card); display: flex; flex-direction: column; gap: 10px; }
  .dm-summary-top { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
  .dm-summary-label { display: block; font-size: 12px; font-weight: 600; color: var(--text2); }
  .dm-summary-size { display: block; font-size: 22px; font-weight: 800; color: var(--text); font-variant-numeric: tabular-nums; margin-top: 2px; }
  .dm-summary-note { margin: 0; font-size: 12.5px; line-height: 1.5; color: var(--text2); }
  .dm-danger-btn, .dm-group-clear-btn, .dm-item-del-btn { min-height: 44px; min-width: 60px; padding: 0 12px; border-radius: var(--radius-control); border: 1px solid var(--border); background: var(--bg2); color: var(--danger-text); font: inherit; font-size: 13px; font-weight: 700; cursor: pointer; flex-shrink: 0; }
  .dm-group-card { border-radius: var(--radius-card); border: 1px solid var(--border); background: var(--card); overflow: hidden; }
  .dm-group-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 12px 14px; background: var(--bg2); border-bottom: 1px solid var(--border); }
  .dm-group-head h3 { margin: 0; font-size: 14px; font-weight: 700; color: var(--text); }
  .dm-group-head p { margin: 2px 0 0; font-size: 12px; color: var(--text2); }
  .dm-item-list { display: flex; flex-direction: column; }
  .dm-item-row { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 12px 14px; border-top: 1px solid var(--border); }
  .dm-item-row:first-child { border-top: none; }
  .dm-item-info { min-width: 0; }
  .dm-item-title { font-size: 14px; font-weight: 600; color: var(--text); line-height: 1.35; overflow-wrap: anywhere; }
  .dm-item-sub { font-size: 12px; color: var(--text2); margin-top: 2px; font-variant-numeric: tabular-nums; }
  .dm-confirm-dialog { position: fixed; inset: 0; margin: auto; width: min(92vw, 380px); max-height: calc(100dvh - 32px); overflow: auto; padding: 18px; border-radius: var(--radius-card); border: 1px solid var(--border); background: var(--card); color: var(--text); box-shadow: var(--shadow-xl); font-family: var(--font-app); }
  .dm-confirm-dialog h2 { margin: 0 0 8px; font-size: var(--font-size-dialog-title); }
  .dm-confirm-dialog p { margin: 0 0 16px; font-size: var(--font-size-body); color: var(--text2); line-height: 1.5; }
  .dm-dlg-actions { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
  .dm-dlg-actions button { min-height: 44px; border-radius: var(--radius-control); border: 1px solid var(--border); background: var(--bg2); color: var(--text); font: inherit; font-weight: 700; cursor: pointer; }
  .dm-dlg-actions button.confirm { background: var(--danger-text); border-color: var(--danger-text); color: var(--on-gold); }
</style>

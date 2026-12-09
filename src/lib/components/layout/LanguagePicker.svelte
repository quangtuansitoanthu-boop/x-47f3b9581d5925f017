<script lang="ts">
  import { getLocaleContext } from '$lib/stores/locale.svelte';

  const locale = getLocaleContext();
  const label = $derived(locale.current === 'vi' ? 'Switch to English' : 'Chuyển sang Tiếng Việt');
</script>

<button
  class="nav-lang-btn language-picker web-only-header-control"
  type="button"
  onclick={() => locale.toggle()}
  aria-label={label}
  title={label}
>
  <span aria-hidden="true">{locale.current === 'vi' ? 'VI' : 'EN'}</span>
</button>

<style>
  .nav-lang-btn {
    display: inline-flex;
    width: 44px;
    height: 44px;
    min-width: 44px;
    min-height: 44px;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    border: 1.5px solid var(--border);
    border-radius: 50%;
    background: var(--bg2);
    color: var(--text2);
    font-family: var(--font-app);
    font-size: 11px;
    font-weight: 700;
    line-height: 1;
    cursor: pointer;
    transition: background 0.18s, color 0.18s, border-color 0.18s, transform 0.15s;
  }

  .nav-lang-btn:hover {
    border-color: var(--gold);
    background: var(--gold-light);
    color: var(--brown);
  }

  .nav-lang-btn:focus-visible {
    outline: 3px solid var(--gold);
    outline-offset: 2px;
  }

  @media (max-width: 768px) {
    .nav-lang-btn {
      font-size: var(--font-size-label);
    }
  }
</style>

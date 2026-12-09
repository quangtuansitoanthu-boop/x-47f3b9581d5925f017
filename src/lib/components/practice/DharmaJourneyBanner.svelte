<script lang="ts">
  import { ArrowRight, BookOpen } from '@lucide/svelte';
  import { journeyOnlineArtUrl } from '$lib/browser/dharma-journey-packs';
  import { isNativeApp } from '$lib/browser/native-platform';
  import { fallbackReaderMedia } from '$lib/browser/public-media-fallback';
  import { getPracticeEntryCopy } from '$lib/i18n/practice-entry-cards';
  import { getLocaleContext } from '$lib/stores/locale.svelte';
  import '$lib/styles/home-action-banner.css';

  let { compact = false }: { compact?: boolean } = $props();

  const locale = getLocaleContext();
  const copy = $derived(getPracticeEntryCopy(locale.current === 'en'));
  const bannerThumbSrc = $derived(
    isNativeApp() ? '/dharma-journey/art/vuon-nai.jpg' : journeyOnlineArtUrl('/dharma-journey/art/vuon-nai.jpg'),
  );
</script>

{#snippet sparkleLayer()}
  <span class="journey-sparkle-layer" aria-hidden="true">
    <svg class="journey-glitter-star" style="--x:4%;--y:-6px;--sz:15px;--dur:2.1s;--delay:0s" viewBox="0 0 24 24" fill="currentColor"><path d="M12 0L14.6 9.4L24 12L14.6 14.6L12 24L9.4 14.6L0 12L9.4 9.4Z" /></svg>
    <svg class="journey-glitter-star" style="--x:28%;--y:-7px;--sz:12px;--dur:2.5s;--delay:0.55s" viewBox="0 0 24 24" fill="currentColor"><path d="M12 0L14.6 9.4L24 12L14.6 14.6L12 24L9.4 14.6L0 12L9.4 9.4Z" /></svg>
    <svg class="journey-glitter-star" style="--x:64%;--y:-8px;--sz:16px;--dur:2.0s;--delay:1.1s" viewBox="0 0 24 24" fill="currentColor"><path d="M12 0L14.6 9.4L24 12L14.6 14.6L12 24L9.4 14.6L0 12L9.4 9.4Z" /></svg>
    <svg class="journey-glitter-star" style="--x:93%;--y:-4px;--sz:14px;--dur:2.4s;--delay:0.35s" viewBox="0 0 24 24" fill="currentColor"><path d="M12 0L14.6 9.4L24 12L14.6 14.6L12 24L9.4 14.6L0 12L9.4 9.4Z" /></svg>
    <svg class="journey-glitter-star" style="--x:14%;--y:calc(100% - 7px);--sz:14px;--dur:2.3s;--delay:0.85s" viewBox="0 0 24 24" fill="currentColor"><path d="M12 0L14.6 9.4L24 12L14.6 14.6L12 24L9.4 14.6L0 12L9.4 9.4Z" /></svg>
    <svg class="journey-glitter-star" style="--x:52%;--y:calc(100% - 8px);--sz:15px;--dur:2.2s;--delay:1.45s" viewBox="0 0 24 24" fill="currentColor"><path d="M12 0L14.6 9.4L24 12L14.6 14.6L12 24L9.4 14.6L0 12L9.4 9.4Z" /></svg>
    <svg class="journey-glitter-star" style="--x:86%;--y:calc(100% - 6px);--sz:13px;--dur:2.6s;--delay:0.2s" viewBox="0 0 24 24" fill="currentColor"><path d="M12 0L14.6 9.4L24 12L14.6 14.6L12 24L9.4 14.6L0 12L9.4 9.4Z" /></svg>
    <span class="journey-glitter-dot" style="--x:-2px;--y:38%;--sz:6px;--dur:1.8s;--delay:0.25s"></span>
    <span class="journey-glitter-dot" style="--x:44%;--y:-3px;--sz:5px;--dur:2.0s;--delay:0.9s"></span>
    <span class="journey-glitter-dot" style="--x:79%;--y:-2px;--sz:6px;--dur:1.7s;--delay:1.35s"></span>
    <span class="journey-glitter-dot" style="--x:calc(100% - 3px);--y:52%;--sz:6px;--dur:2.1s;--delay:0.65s"></span>
    <span class="journey-glitter-dot" style="--x:34%;--y:calc(100% - 2px);--sz:5px;--dur:1.9s;--delay:1.15s"></span>
    <span class="journey-glitter-dot" style="--x:71%;--y:calc(100% - 3px);--sz:5px;--dur:2.2s;--delay:0.45s"></span>
  </span>
{/snippet}

{#if compact}
  <div class="journey-sparkle-wrap">
    <a
      class="pbb-compact pbb-compact--journey"
      href="/tu-tap/tim-hieu-phat-phap"
      data-sveltekit-preload-data="off"
      aria-label={copy.dharmaJourney}
    >
      <span class="pbb-compact-icon" aria-hidden="true"><BookOpen size={22} /></span>
      <span class="pbb-compact-title">{copy.dharmaJourney}</span>
      <span class="pbb-compact-arrow" aria-hidden="true">→</span>
    </a>
    {@render sparkleLayer()}
  </div>
{:else}
  <div class="journey-sparkle-wrap journey-sparkle-wrap--card" use:fallbackReaderMedia>
    <a
      class="pbb-compact pbb-compact--journey journey-banner"
      href="/tu-tap/tim-hieu-phat-phap"
      data-sveltekit-preload-data="off"
    >
      <img src={bannerThumbSrc} alt="" width="64" height="52" decoding="async" />
      <span class="journey-copy">
        <strong>{copy.dharmaJourney}</strong>
        <span>{copy.dharmaJourneyDescription}</span>
      </span>
      <span class="journey-arrow" aria-hidden="true"><ArrowRight size={20} /></span>
    </a>
    {@render sparkleLayer()}
  </div>
{/if}

<style>
  /* Đồng bộ tông màu vàng 3D Pha lê & kim tuyến với nút Trang chủ, giữ nguyên ảnh thu nhỏ */
  .journey-banner {
    width: 100%;
    min-height: calc(var(--space-page) * 4.6);
    padding: calc(var(--space-page) * 0.78);
    border-radius: calc(var(--radius-feature) - 0.5px);
    color: var(--on-gold);
    text-decoration: none;
    box-shadow:
      inset 0 1.5px 0 var(--glass-button-edge),
      inset 0 -3.5px 0 color-mix(in srgb, var(--practice-coin-rim) 34%, transparent),
      0 10px 24px -8px color-mix(in srgb, var(--gold) 38%, transparent);
  }
  .journey-banner::before {
    content: '';
    position: absolute;
    inset: 0 0 54% 0;
    background: linear-gradient(180deg, var(--glass-button-edge) 0%, transparent 100%);
    opacity: 0.42;
    pointer-events: none;
  }
  .journey-banner img {
    flex: none;
    width: calc(var(--touch-target-size) * 1.45);
    height: calc(var(--touch-target-size) * 1.18);
    border: 1.5px solid color-mix(in srgb, var(--practice-coin-glint) 85%, transparent);
    border-radius: var(--radius-control);
    object-fit: cover;
    box-shadow: var(--shadow-sm);
  }
  .journey-copy { display: grid; flex: 1; min-width: 0; gap: var(--radius-xs); }
  .journey-copy strong { font-size: var(--font-size-card-title); font-weight: 750; line-height: 1.35; color: var(--on-gold); }
  .journey-copy > span { color: color-mix(in srgb, var(--on-gold) 82%, var(--practice-coin-rim)); font-size: var(--font-size-body); font-weight: 500; line-height: 1.45; }
  .journey-arrow {
    display: grid;
    place-items: center;
    flex: 0 0 var(--touch-target-size);
    width: var(--touch-target-size);
    height: var(--touch-target-size);
    border: 1px solid color-mix(in srgb, var(--practice-coin-glint) 75%, transparent);
    border-radius: var(--radius-pill);
    background: color-mix(in srgb, var(--practice-coin-glint) 58%, transparent);
    color: var(--on-gold);
    box-shadow: inset 0 1px 0 var(--glass-button-edge), var(--shadow-sm);
    transition: transform var(--motion-fast) var(--ease-standard);
  }
  .journey-banner:hover .journey-arrow {
    transform: translateX(3px);
  }
  @media (prefers-reduced-motion: reduce) {
    .journey-arrow {
      transition: none;
      transform: none;
    }
  }
</style>

<script lang="ts">
  import type { Snippet } from 'svelte';
  import { BUNDLED_JOURNEY_ART_SET } from '$lib/domain/dharma-journey/client-catalog';
  import { fallbackReaderMedia } from '$lib/browser/public-media-fallback';
  import { getSceneMidArtIndex, type JourneyScene } from '$lib/domain/dharma-journey/types';
  import type { DharmaJourneyUi } from '$lib/i18n/dharma-journey';
  import JourneyAudioBar from './JourneyAudioBar.svelte';

  let {
    scene,
    dayLabel,
    dayTitle,
    sceneProgress,
    copy,
    chapterNumber = 1,
    chapterScenes = [scene],
    nextSceneId = null,
    artUrls = undefined,
    packManaged = false,
    onlineOnly = false,
    audioReadyTick = 0,
    packStrip = undefined,
  }: {
    scene: JourneyScene;
    dayLabel: string;
    dayTitle: string;
    sceneProgress: string;
    copy: DharmaJourneyUi;
    chapterNumber?: number;
    chapterScenes?: readonly JourneyScene[];
    nextSceneId?: string | null;
    artUrls?: ReadonlyMap<string, string>;
    packManaged?: boolean;
    onlineOnly?: boolean;
    audioReadyTick?: number;
    packStrip?: Snippet;
  } = $props();

  const midArtIndex = $derived(getSceneMidArtIndex(scene.blocks));
  const resolveArt = (path: string): string | null =>
    artUrls?.get(path) ?? (BUNDLED_JOURNEY_ART_SET.has(path) ? path : null);
</script>

{#snippet words(value: string)}
  {#each value.split(/(\([^()\n]+\))/u) as part, i (i)}{#if part.startsWith('(') && part.endsWith(')')}<em>{part}</em>{:else}{part}{/if}{/each}
{/snippet}

{#snippet sceneArt()}
  {@const src = resolveArt(scene.image)}
  <figure class="journey-scene-art">
    {#if src}
      <img class="journey-art" {src} alt={scene.alt} width="576" height="576" loading="lazy" decoding="async" />
    {:else}
      <div class="journey-art-placeholder" aria-hidden="true"></div>
    {/if}
  </figure>
{/snippet}

<article class="journey-scene" lang="vi" use:fallbackReaderMedia>
  <div class="journey-text">
    <p class="journey-kicker">{@render words(dayLabel + ' · ' + sceneProgress)}</p>
    {#if copy.language}<p class="journey-folio journey-folio--lang" lang="en">{copy.language}</p>{/if}
    <h1 class="journey-day-title">{@render words(dayLabel + ' · ' + dayTitle)}</h1>
    <div class="journey-title-rule" aria-hidden="true"></div>
    <p class="journey-book">{@render words(scene.book)}</p>
    <h2 class="journey-scene-subtitle">{@render words(scene.title)}</h2>
    <JourneyAudioBar {scene} {chapterNumber} {chapterScenes} {nextSceneId} {packManaged} {onlineOnly} {audioReadyTick} {copy} />
    {#if packStrip}{@render packStrip()}{/if}
    {#if scene.frame}<p class="journey-frame">{@render words(scene.frame)}</p>{/if}
    {#each scene.blocks as block, i (i)}
      {#if i === midArtIndex}{@render sceneArt()}{/if}
      {#if block.kind === 'heading'}
        <h3 class="journey-block-heading">{@render words(block.text)}</h3>
      {:else if block.kind === 'term'}
        <p class="journey-term"><strong>{@render words(block.text)}</strong><br />{@render words(block.detail ?? '')}</p>
      {:else if block.kind === 'example'}
        <p class="journey-example"><strong>{@render words(block.detail ?? '')}</strong><br />{@render words(block.text)}</p>
      {:else if block.kind === 'picture' && block.image}
        {@const insetSrc = resolveArt(block.image)}
        <figure class="journey-inset">
          {#if insetSrc}
            <img src={insetSrc} alt={block.text} width="576" height="576" loading="lazy" decoding="async" />
          {:else}
            <div class="journey-art-placeholder" aria-hidden="true"></div>
          {/if}
          {#if block.detail}<figcaption>{@render words(block.detail)}</figcaption>{/if}
        </figure>
      {:else}
        <p>{@render words(block.text)}</p>
      {/if}
    {/each}
    {#if midArtIndex >= scene.blocks.length}{@render sceneArt()}{/if}
    {#if scene.evidence.length}
      <details class="journey-evidence">
        <summary lang={copy.language ? 'en' : 'vi'}>{copy.evidence}</summary>
        {#each scene.evidence as item, i (i)}
          {#if item.quote}<blockquote class:journey-verse={item.quote.includes('\n')}>{@render words(item.quote)}</blockquote>{/if}
          <p class="journey-source">{@render words(item.label)}</p>
        {/each}
      </details>
    {/if}
  </div>
</article>

<script lang="ts">
  import { onMount } from 'svelte';
  import { isNativeApp } from '$lib/browser/native-platform';
  import { canBypassJourneyWait } from '$lib/domain/dharma-journey/progress';
  import { dharmaJourneyUi } from '$lib/i18n/dharma-journey';
  import { getSessionContext } from '$lib/stores/session.svelte';
  import { getLocaleContext } from '$lib/stores/locale.svelte';
  import '$lib/styles/dharma-journey.css';

  const session = getSessionContext();
  const locale = getLocaleContext();
  const language = $derived(locale.current === 'en' ? 'en' : 'vi');
  const principal = $derived(session.value.authenticated ? session.value.user?.id ?? null : null);
  const adminReview = $derived(Boolean(principal) && canBypassJourneyWait(session.value.user, session.verification === 'verified'));
  let nativeApp = $state(isNativeApp());

  onMount(() => {
    nativeApp = isNativeApp();
  });
</script>

<svelte:head><title>{dharmaJourneyUi[language].title}</title></svelte:head>

{#if session.initialResolutionComplete !== false}
  {#await import('$lib/components/practice/dharma-journey/JourneyReader.svelte')}
    <p class="journey-loading" role="status">{dharmaJourneyUi[language].loading}</p>
  {:then { default: JourneyReader }}
    {#key JSON.stringify([principal, adminReview, !nativeApp])}<JourneyReader {principal} {language} {adminReview} onlineOnly={!nativeApp} />{/key}
  {/await}
{:else}
  <p class="journey-loading" role="status">{dharmaJourneyUi[language].loading}</p>
{/if}

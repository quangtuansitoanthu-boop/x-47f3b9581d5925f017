export interface InteractionDevice {
  native: boolean;
  reducedMotion: boolean;
  memory?: number;
  cores?: number;
  userAgent?: string;
}

const LOW_RAM_UA_PATTERN = /\bTuTamLowRam\/1\b/u;

export function isLowEndDevice(device?: Partial<InteractionDevice>): boolean {
  const ua = device?.userAgent ?? (typeof navigator !== 'undefined' ? navigator.userAgent : '');
  if (LOW_RAM_UA_PATTERN.test(ua)) return true;
  const memory = device?.memory !== undefined
    ? device.memory
    : (typeof navigator !== 'undefined' ? (navigator as Navigator & { deviceMemory?: number }).deviceMemory : undefined);
  if (typeof memory === 'number' && memory > 0 && memory <= 4) return true;
  const cores = device?.cores !== undefined
    ? device.cores
    : (typeof navigator !== 'undefined' ? navigator.hardwareConcurrency : undefined);
  return typeof cores === 'number' && cores > 0 && cores <= 4;
}

export function interactionProfile(device: InteractionDevice): 'efficient' | 'full' {
  return device.native || device.reducedMotion || isLowEndDevice(device)
    ? 'efficient' : 'full';
}

export function initializeInteractionPerformance(native: boolean): () => void {
  const motion = window.matchMedia?.('(prefers-reduced-motion: reduce)');
  const update = () => {
    const device: InteractionDevice = {
      native,
      reducedMotion: motion?.matches ?? false,
      memory: (navigator as Navigator & { deviceMemory?: number }).deviceMemory,
      cores: navigator.hardwareConcurrency,
      userAgent: navigator.userAgent,
    };
    document.documentElement.dataset.performance = interactionProfile(device);
    if (isLowEndDevice(device)) document.documentElement.dataset.lowEnd = 'true';
    else delete document.documentElement.dataset.lowEnd;
  };
  update();
  motion?.addEventListener?.('change', update);
  return () => motion?.removeEventListener?.('change', update);
}

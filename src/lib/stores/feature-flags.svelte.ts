const PHAP_BAO_FLAG_STORAGE_KEY = 'tutam_feature_phap_bao_v1';

function readCachedPhapBaoEnabled(): boolean {
  if (typeof localStorage === 'undefined') return true;
  try {
    return localStorage.getItem(PHAP_BAO_FLAG_STORAGE_KEY) !== '0';
  } catch {
    return true;
  }
}

class PhapBaoFeatureStore {
  enabled = $state(readCachedPhapBaoEnabled());

  sync(next: boolean): void {
    this.enabled = Boolean(next);
    if (typeof localStorage === 'undefined') return;
    try {
      localStorage.setItem(PHAP_BAO_FLAG_STORAGE_KEY, this.enabled ? '1' : '0');
    } catch {
      // Bỏ qua khi storage bị chặn ở chế độ riêng tư.
    }
  }
}

export const phapBaoFeature = new PhapBaoFeatureStore();

export function syncPhapBaoFeatureFlag(enabled: boolean): void {
  phapBaoFeature.sync(enabled);
}

export function resetPhapBaoFeatureFlagForTest(enabled = true): void {
  phapBaoFeature.enabled = enabled;
}

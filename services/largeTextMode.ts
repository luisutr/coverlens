import * as SecureStore from 'expo-secure-store';

const STORAGE_KEY = 'coverlens_large_text_mode_v1';

/**
 * Lee si el usuario activó el modo de texto grande en el catálogo.
 */
export async function getLargeTextMode(): Promise<boolean> {
  try {
    const raw = await SecureStore.getItemAsync(STORAGE_KEY);
    return raw === '1';
  } catch {
    return false;
  }
}

/**
 * Guarda la preferencia de texto grande en el catálogo.
 */
export async function setLargeTextMode(enabled: boolean): Promise<void> {
  await SecureStore.setItemAsync(STORAGE_KEY, enabled ? '1' : '0');
}

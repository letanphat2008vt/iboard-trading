import type { AccountState } from '../types/market';

const STORAGE_KEY = 'vn_iboard_paper_trading_v1';

/**
 * Storage abstraction layer.
 * Uses LocalStorage by default for instant zero-login access, while keeping a clean
 * interface ready to swap with Supabase or Firebase Firestore.
 */
export interface IAccountStorage {
  load(): AccountState | null;
  save(state: AccountState): void;
  clear(): void;
}

class LocalStorageAccountRepository implements IAccountStorage {
  load(): AccountState | null {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as AccountState;
      if (!parsed || typeof parsed.cash !== 'number' || !parsed.settings) return null;
      return parsed;
    } catch {
      return null;
    }
  }

  save(state: AccountState): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (err) {
      console.warn('[Storage] Failed to save account state:', err);
    }
  }

  clear(): void {
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore
    }
  }
}

export const accountStorage: IAccountStorage = new LocalStorageAccountRepository();

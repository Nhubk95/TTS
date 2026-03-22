import { useCallback, useEffect } from "react";
import { useAppStore } from "@/stores/appStore";

const STORAGE_KEY = "google_tts_api_key";

export function useSettings() {
  const setHasApiKey = useAppStore((s) => s.setHasApiKey);

  const getApiKey = useCallback(async (): Promise<string | null> => {
    try {
      const { secureStorage } = await import("tauri-plugin-secure-storage");
      const value = await secureStorage.getItem(STORAGE_KEY);
      return value;
    } catch {
      return null;
    }
  }, []);

  const saveApiKey = useCallback(
    async (key: string): Promise<void> => {
      const { secureStorage } = await import("tauri-plugin-secure-storage");
      await secureStorage.setItem(STORAGE_KEY, key);
      setHasApiKey(true);
    },
    [setHasApiKey]
  );

  const deleteApiKey = useCallback(async (): Promise<void> => {
    const { secureStorage } = await import("tauri-plugin-secure-storage");
    await secureStorage.removeItem(STORAGE_KEY);
    setHasApiKey(false);
  }, [setHasApiKey]);

  const checkHasApiKey = useCallback(async () => {
    const key = await getApiKey();
    setHasApiKey(key !== null && key !== "");
  }, [getApiKey, setHasApiKey]);

  useEffect(() => {
    checkHasApiKey();
  }, [checkHasApiKey]);

  return { getApiKey, saveApiKey, deleteApiKey, checkHasApiKey };
}

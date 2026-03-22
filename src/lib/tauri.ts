import { invoke } from "@tauri-apps/api/core";

export async function synthesize(
  text: string,
  languageCode: string,
  voiceName: string,
  apiKey: string
): Promise<ArrayBuffer> {
  return invoke<ArrayBuffer>("synthesize", {
    text,
    languageCode,
    voiceName,
    apiKey,
  });
}

export async function testApiKey(apiKey: string): Promise<boolean> {
  return invoke<boolean>("test_api_key", { apiKey });
}

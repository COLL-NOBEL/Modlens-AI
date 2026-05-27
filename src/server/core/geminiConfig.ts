import { settings } from '@devvit/web/server';

export const GEMINI_API_KEY_SETTING_NAME = 'gemini_api_key';

export async function getGeminiConfig() {
  const settingValue = await settings.get<string>(GEMINI_API_KEY_SETTING_NAME);
  const settingApiKey = typeof settingValue === 'string' ? settingValue.trim() : '';

  const envApiKey = process.env.GEMINI_API_KEY?.trim() ?? '';
  const envApiUrl = process.env.GEMINI_API_URL?.trim() ?? '';

  return {
    apiKey: settingApiKey || envApiKey,
    apiUrl: envApiUrl,
  };
}

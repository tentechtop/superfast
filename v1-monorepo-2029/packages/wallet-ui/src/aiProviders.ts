import { normalizeAiEndpoint } from './aiClient';

/** Endpoint presets only. Models and access always come from the selected service. */
export const aiProviders = [
  { id: 'openai', name: 'OpenAI', endpoint: 'https://api.openai.com', icon: 'network' },
  { id: 'deepseek', name: 'DeepSeek', endpoint: 'https://api.deepseek.com', icon: 'network' },
  { id: 'kimi', name: 'Kimi · Moonshot', endpoint: 'https://api.moonshot.cn', icon: 'network' },
  { id: 'custom', name: '自定义提供商', endpoint: '', icon: 'plus' },
] as const;
export type AiProviderId = (typeof aiProviders)[number]['id'];
export function providerForEndpoint(endpoint: string): AiProviderId {
  try {
    const normalized = normalizeAiEndpoint(endpoint);
    return aiProviders.find((provider) => provider.endpoint === normalized)?.id ?? 'custom';
  } catch {
    return 'custom';
  }
}

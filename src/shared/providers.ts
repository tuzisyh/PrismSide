import type { ProviderConfig } from './types';

export const DEFAULT_PROVIDERS: ProviderConfig[] = [
  {
    id: 'kimi',
    name: 'Moonshot Kimi',
    shortName: 'Kimi',
    protocol: 'openai',
    baseUrl: 'https://api.moonshot.cn/v1',
    apiKey: '',
    enabled: true,
    defaultModelId: 'kimi-k2.5',
    website: 'https://platform.moonshot.cn/console/api-keys',
    apiKeyPlaceholder: 'sk-...',
    brandColor: '#0f7c82',
    models: [
      { id: 'kimi-k2.5', name: 'Kimi K2.5', contextWindow: '256K', supportsVision: true, supportsReasoning: true, badge: '推荐' },
      { id: 'kimi-k2-0905-preview', name: 'Kimi K2 Preview', contextWindow: '256K' },
      { id: 'kimi-k2-thinking', name: 'Kimi K2 Thinking', contextWindow: '256K', supportsReasoning: true, badge: '推理' },
      { id: 'moonshot-v1-128k', name: 'Moonshot v1 128K', contextWindow: '128K' },
      { id: 'moonshot-v1-32k', name: 'Moonshot v1 32K', contextWindow: '32K' },
    ],
  },
  {
    id: 'openai',
    name: 'OpenAI',
    shortName: 'OpenAI',
    protocol: 'openai',
    baseUrl: 'https://api.openai.com/v1',
    apiKey: '',
    enabled: true,
    defaultModelId: 'gpt-4.1',
    website: 'https://platform.openai.com/api-keys',
    apiKeyPlaceholder: 'sk-proj-...',
    brandColor: '#10a37f',
    models: [
      { id: 'gpt-5', name: 'GPT-5', contextWindow: '400K', supportsVision: true, supportsReasoning: true, badge: '旗舰' },
      { id: 'gpt-4.1', name: 'GPT-4.1', contextWindow: '1M', supportsVision: true, badge: '长上下文' },
      { id: 'gpt-4.1-mini', name: 'GPT-4.1 Mini', contextWindow: '1M', supportsVision: true },
      { id: 'gpt-4o', name: 'GPT-4o', contextWindow: '128K', supportsVision: true },
      { id: 'o4-mini', name: 'o4-mini', contextWindow: '200K', supportsVision: true, supportsReasoning: true, badge: '推理' },
    ],
  },
  {
    id: 'anthropic',
    name: 'Anthropic Claude',
    shortName: 'Claude',
    protocol: 'anthropic',
    baseUrl: 'https://api.anthropic.com/v1',
    apiKey: '',
    enabled: true,
    defaultModelId: 'claude-sonnet-4-6',
    website: 'https://console.anthropic.com/settings/keys',
    apiKeyPlaceholder: 'sk-ant-...',
    brandColor: '#c96442',
    models: [
      { id: 'claude-sonnet-4-6', name: 'Claude Sonnet 4.6', contextWindow: '200K', supportsVision: true, supportsReasoning: true, badge: '均衡' },
      { id: 'claude-opus-4-6', name: 'Claude Opus 4.6', contextWindow: '200K', supportsVision: true, supportsReasoning: true, badge: '旗舰' },
      { id: 'claude-haiku-4-5', name: 'Claude Haiku 4.5', contextWindow: '200K', supportsVision: true, badge: '极速' },
      { id: 'claude-3-7-sonnet-latest', name: 'Claude 3.7 Sonnet', contextWindow: '200K', supportsVision: true, supportsReasoning: true },
    ],
  },
  {
    id: 'gemini',
    name: 'Google Gemini',
    shortName: 'Gemini',
    protocol: 'gemini',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    apiKey: '',
    enabled: true,
    defaultModelId: 'gemini-2.5-flash',
    website: 'https://aistudio.google.com/apikey',
    apiKeyPlaceholder: 'AIza...',
    brandColor: '#1a73e8',
    models: [
      { id: 'gemini-2.5-pro', name: 'Gemini 2.5 Pro', contextWindow: '1M', supportsVision: true, supportsReasoning: true, badge: '旗舰' },
      { id: 'gemini-2.5-flash', name: 'Gemini 2.5 Flash', contextWindow: '1M', supportsVision: true, supportsReasoning: true, badge: '推荐' },
      { id: 'gemini-2.5-flash-lite', name: 'Gemini 2.5 Flash-Lite', contextWindow: '1M', supportsVision: true, badge: '极速' },
      { id: 'gemini-2.0-flash', name: 'Gemini 2.0 Flash', contextWindow: '1M', supportsVision: true },
    ],
  },
  {
    id: 'deepseek',
    name: 'DeepSeek 深度求索',
    shortName: 'DeepSeek',
    protocol: 'openai',
    baseUrl: 'https://api.deepseek.com/v1',
    apiKey: '',
    enabled: true,
    defaultModelId: 'deepseek-chat',
    website: 'https://platform.deepseek.com/api_keys',
    apiKeyPlaceholder: 'sk-...',
    brandColor: '#3b66f5',
    models: [
      { id: 'deepseek-chat', name: 'DeepSeek V3', contextWindow: '128K', badge: '高性价比' },
      { id: 'deepseek-reasoner', name: 'DeepSeek R1', contextWindow: '128K', supportsReasoning: true, badge: '深度思考' },
    ],
  },
  {
    id: 'qwen',
    name: '通义千问 Qwen',
    shortName: 'Qwen',
    protocol: 'openai',
    baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    apiKey: '',
    enabled: true,
    defaultModelId: 'qwen-plus',
    website: 'https://bailian.console.aliyun.com/',
    apiKeyPlaceholder: 'sk-...',
    brandColor: '#615ced',
    models: [
      { id: 'qwen-max', name: 'Qwen Max', contextWindow: '128K', badge: '旗舰' },
      { id: 'qwen-plus', name: 'Qwen Plus', contextWindow: '1M', badge: '长文' },
      { id: 'qwen-turbo', name: 'Qwen Turbo', contextWindow: '1M', badge: '极速' },
      { id: 'qwq-plus', name: 'QwQ Plus', contextWindow: '128K', supportsReasoning: true, badge: '推理' },
    ],
  },
  {
    id: 'zhipu',
    name: '智谱 GLM',
    shortName: 'GLM',
    protocol: 'openai',
    baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
    apiKey: '',
    enabled: true,
    defaultModelId: 'glm-4.5',
    website: 'https://open.bigmodel.cn/usercenter/apikeys',
    apiKeyPlaceholder: 'id.secret',
    brandColor: '#2563eb',
    models: [
      { id: 'glm-4.5', name: 'GLM-4.5', contextWindow: '128K', supportsReasoning: true, badge: '推荐' },
      { id: 'glm-4-plus', name: 'GLM-4 Plus', contextWindow: '128K' },
      { id: 'glm-4-flash', name: 'GLM-4 Flash', contextWindow: '128K', badge: '极速' },
      { id: 'glm-z1-air', name: 'GLM-Z1 Air', contextWindow: '128K', supportsReasoning: true, badge: '推理' },
    ],
  },
  {
    id: 'doubao',
    name: '豆包 / 火山方舟',
    shortName: '豆包',
    protocol: 'openai',
    baseUrl: 'https://ark.cn-beijing.volces.com/api/v3',
    apiKey: '',
    enabled: false,
    defaultModelId: 'doubao-seed-1-6-250615',
    website: 'https://console.volcengine.com/ark',
    apiKeyPlaceholder: '方舟 API Key',
    brandColor: '#0066ff',
    models: [
      { id: 'doubao-seed-1-6-250615', name: 'Doubao Seed 1.6', contextWindow: '256K', supportsVision: true, supportsReasoning: true },
      { id: 'doubao-1-5-pro-32k-250115', name: 'Doubao 1.5 Pro', contextWindow: '32K' },
    ],
  },
  {
    id: 'siliconflow',
    name: '硅基流动 SiliconFlow',
    shortName: '硅基',
    protocol: 'openai',
    baseUrl: 'https://api.siliconflow.cn/v1',
    apiKey: '',
    enabled: false,
    defaultModelId: 'deepseek-ai/DeepSeek-V3',
    website: 'https://cloud.siliconflow.cn/account/ak',
    apiKeyPlaceholder: 'sk-...',
    brandColor: '#6d28d9',
    models: [
      { id: 'deepseek-ai/DeepSeek-V3', name: 'DeepSeek-V3 (SF)', contextWindow: '128K' },
      { id: 'deepseek-ai/DeepSeek-R1', name: 'DeepSeek-R1 (SF)', contextWindow: '128K', supportsReasoning: true },
      { id: 'Qwen/Qwen2.5-72B-Instruct', name: 'Qwen2.5 72B', contextWindow: '128K' },
    ],
  },
  {
    id: 'openrouter',
    name: 'OpenRouter',
    shortName: 'OpenRouter',
    protocol: 'openai',
    baseUrl: 'https://openrouter.ai/api/v1',
    apiKey: '',
    enabled: false,
    defaultModelId: 'anthropic/claude-sonnet-4',
    website: 'https://openrouter.ai/keys',
    apiKeyPlaceholder: 'sk-or-v1-...',
    brandColor: '#4f46e5',
    extraHeaders: {
      'HTTP-Referer': 'https://prismside.local',
      'X-Title': 'PrismSide Browser Assistant',
    },
    models: [
      { id: 'anthropic/claude-sonnet-4', name: 'Claude Sonnet 4', contextWindow: '200K', supportsVision: true },
      { id: 'openai/gpt-4.1', name: 'GPT-4.1', contextWindow: '1M', supportsVision: true },
      { id: 'google/gemini-2.5-pro', name: 'Gemini 2.5 Pro', contextWindow: '1M', supportsVision: true },
      { id: 'deepseek/deepseek-r1', name: 'DeepSeek R1', contextWindow: '128K', supportsReasoning: true },
    ],
  },
  {
    id: 'xai',
    name: 'xAI Grok',
    shortName: 'Grok',
    protocol: 'openai',
    baseUrl: 'https://api.x.ai/v1',
    apiKey: '',
    enabled: false,
    defaultModelId: 'grok-3',
    website: 'https://console.x.ai/',
    apiKeyPlaceholder: 'xai-...',
    brandColor: '#1f2937',
    models: [
      { id: 'grok-3', name: 'Grok 3', contextWindow: '131K' },
      { id: 'grok-3-mini', name: 'Grok 3 Mini', contextWindow: '131K', supportsReasoning: true },
    ],
  },
  {
    id: 'ollama',
    name: 'Ollama 本地模型',
    shortName: 'Ollama',
    protocol: 'openai',
    baseUrl: 'http://localhost:11434/v1',
    apiKey: '',
    enabled: true,
    noKeyRequired: true,
    defaultModelId: 'qwen2.5:7b',
    website: 'https://ollama.com',
    apiKeyPlaceholder: '本地运行无需 API Key',
    brandColor: '#0b2833',
    models: [
      { id: 'qwen2.5:7b', name: 'Qwen 2.5 7B (本地)', badge: '本地' },
      { id: 'deepseek-r1:8b', name: 'DeepSeek R1 8B (本地)', supportsReasoning: true, badge: '本地' },
      { id: 'llama3.2:latest', name: 'Llama 3.2 (本地)', badge: '本地' },
    ],
  },
];

export interface DetectedKeyMatch {
  providerId: string;
  confidence: 'exact' | 'possible';
  reason: string;
}

/**
 * Infers the most likely LLM provider from an API key prefix/shape for frictionless onboarding.
 */
export function detectProviderFromApiKey(rawKey: string): DetectedKeyMatch | null {
  const key = rawKey.trim();
  if (key.length < 8) return null;
  if (/^sk-ant-/i.test(key)) {
    return { providerId: 'anthropic', confidence: 'exact', reason: '识别到 sk-ant- 前缀（Anthropic Claude）' };
  }
  if (/^AIza[0-9A-Za-z_-]{20,}$/.test(key)) {
    return { providerId: 'gemini', confidence: 'exact', reason: '识别到 AIza 密钥格式（Google Gemini）' };
  }
  if (/^sk-or-v1-/i.test(key)) {
    return { providerId: 'openrouter', confidence: 'exact', reason: '识别到 sk-or-v1- 前缀（OpenRouter）' };
  }
  if (/^xai-/i.test(key)) {
    return { providerId: 'xai', confidence: 'exact', reason: '识别到 xai- 前缀（xAI Grok）' };
  }
  if (/^sk-proj-/i.test(key)) {
    return { providerId: 'openai', confidence: 'exact', reason: '识别到 sk-proj- 前缀（OpenAI）' };
  }
  if (/^[0-9a-f]{32}\.[A-Za-z0-9]{12,}$/i.test(key)) {
    return { providerId: 'zhipu', confidence: 'exact', reason: '识别到 id.secret 格式（智谱 GLM）' };
  }
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(key)) {
    return { providerId: 'doubao', confidence: 'possible', reason: '识别到 UUID 密钥格式（常见于火山方舟 / 豆包）' };
  }
  if (/^sk-[A-Za-z0-9_-]{20,}$/.test(key)) {
    return { providerId: 'kimi', confidence: 'possible', reason: '通用 sk- 密钥（适用于 Kimi / DeepSeek / 通义 / 硅基流动，可在下方切换）' };
  }
  return null;
}

export function createCustomProvider(partial: {
  name: string;
  protocol: ProviderConfig['protocol'];
  baseUrl: string;
  apiKey: string;
  modelIds: string[];
}): ProviderConfig {
  const id = `custom_${Date.now().toString(36)}`;
  const cleanedModels = partial.modelIds
    .map((m) => m.trim())
    .filter(Boolean)
    .map((m) => ({ id: m, name: m }));
  const models = cleanedModels.length > 0 ? cleanedModels : [{ id: 'gpt-4o-mini', name: 'gpt-4o-mini' }];
  return {
    id,
    name: partial.name.trim() || '自定义提供商',
    shortName: (partial.name.trim() || '自定义').slice(0, 10),
    protocol: partial.protocol,
    baseUrl: partial.baseUrl.trim().replace(/\/+$/, ''),
    apiKey: partial.apiKey.trim(),
    enabled: true,
    isCustom: true,
    models,
    defaultModelId: models[0].id,
    apiKeyPlaceholder: 'API Key',
    brandColor: '#0d6e6e',
  };
}

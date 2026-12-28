import type { ChatImage, ModelOption, ProviderConfig } from './types';

export interface LlmInputMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
  images?: ChatImage[];
}

export interface StreamCallbacks {
  onToken: (delta: string) => void;
  onReasoning?: (delta: string) => void;
  onDone?: () => void;
}

export interface StreamChatOptions {
  provider: ProviderConfig;
  modelId: string;
  messages: LlmInputMessage[];
  temperature?: number;
  maxTokens?: number;
  signal?: AbortSignal;
  callbacks: StreamCallbacks;
}

function normalizeBaseUrl(url: string): string {
  const cleaned = url.trim().replace(/\/+$/, '');
  if (!/^https?:\/\//i.test(cleaned)) {
    throw new Error('API 地址必须以 http:// 或 https:// 开头');
  }
  return cleaned;
}

function parseDataUrl(dataUrl: string): { mimeType: string; base64: string } | null {
  const match = /^data:([^;]+);base64,(.+)$/s.exec(dataUrl);
  if (!match) return null;
  return { mimeType: match[1], base64: match[2] };
}

/**
 * Stateful parser for SSE streams that safely handles arbitrary UTF-8 chunk splits.
 */
export async function readSseStream(
  body: ReadableStream<Uint8Array>,
  onEvent: (data: string, eventType?: string) => void,
  signal?: AbortSignal,
): Promise<void> {
  const reader = body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  let currentEvent: string | undefined;
  let dataLines: string[] = [];

  const flush = () => {
    if (dataLines.length > 0) {
      const payload = dataLines.join('\n');
      onEvent(payload, currentEvent);
      dataLines = [];
      currentEvent = undefined;
    }
  };

  try {
    while (true) {
      if (signal?.aborted) break;
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() ?? '';

      for (const line of lines) {
        if (line === '') {
          flush();
        } else if (line.startsWith(':')) {
          // SSE comment / keep-alive heartbeat
          continue;
        } else if (line.startsWith('event:')) {
          currentEvent = line.slice(6).trim();
        } else if (line.startsWith('data:')) {
          dataLines.push(line.slice(5).trimStart());
        }
      }
    }
    if (buffer.startsWith('data:')) {
      dataLines.push(buffer.slice(5).trimStart());
    }
    flush();
  } finally {
    reader.releaseLock();
  }
}

/**
 * Incremental parser that extracts <think>...</think> segments emitted inline
 * by some OpenAI-compatible reasoning endpoints (e.g., Ollama DeepSeek-R1, vLLM, QwQ).
 */
export class ThinkTagSplitter {
  private inThink = false;
  private pending = '';
  private readonly openTag = '<think>';
  private readonly closeTag = '</think>';

  push(chunk: string, onContent: (s: string) => void, onReasoning?: (s: string) => void): void {
    this.pending += chunk;

    while (this.pending.length > 0) {
      const target = this.inThink ? this.closeTag : this.openTag;
      const idx = this.pending.indexOf(target);

      if (idx !== -1) {
        const before = this.pending.slice(0, idx);
        if (before) {
          if (this.inThink) onReasoning?.(before);
          else onContent(before);
        }
        this.pending = this.pending.slice(idx + target.length);
        this.inThink = !this.inThink;
        continue;
      }

      // Check if pending ends with a partial prefix of the target tag
      let partialLen = 0;
      const maxCheck = Math.min(target.length - 1, this.pending.length);
      for (let len = maxCheck; len >= 1; len--) {
        if (this.pending.endsWith(target.slice(0, len))) {
          partialLen = len;
          break;
        }
      }

      const safeText = this.pending.slice(0, this.pending.length - partialLen);
      if (safeText) {
        if (this.inThink) onReasoning?.(safeText);
        else onContent(safeText);
      }
      this.pending = this.pending.slice(this.pending.length - partialLen);
      break;
    }
  }

  flush(onContent: (s: string) => void, onReasoning?: (s: string) => void): void {
    if (!this.pending) return;
    if (this.inThink) onReasoning?.(this.pending);
    else onContent(this.pending);
    this.pending = '';
  }
}

async function extractErrorMessage(res: Response, provider?: ProviderConfig): Promise<string> {
  const statusPrefix = `HTTP ${res.status}`;
  let detail = '';
  try {
    const text = await res.text();
    if (text) {
      try {
        const json = JSON.parse(text);
        detail =
          json?.error?.message ||
          json?.message ||
          json?.detail ||
          (typeof json?.error === 'string' ? json.error : '');
      } catch {
        detail = text.slice(0, 240);
      }
    }
  } catch {
    // ignore read failure
  }

  let hint = '';
  if (res.status === 401) {
    hint = '（API Key 无效或已过期，请在设置中核对密钥）';
  } else if (res.status === 402) {
    hint = '（账户余额不足，请检查该厂商账单额度）';
  } else if (res.status === 403 && provider?.id === 'ollama') {
    hint = '（Ollama 拒绝跨域请求，请设置环境变量 OLLAMA_ORIGINS=* 后重启 Ollama）';
  } else if (res.status === 404) {
    hint = '（模型 ID 不存在或 Base URL 路径有误）';
  } else if (res.status === 429) {
    hint = '（请求频率过高或额度已用完，请稍后重试或切换其他厂商模型）';
  }

  return `${statusPrefix}${detail ? `: ${detail}` : ` ${res.statusText}`}${hint}`;
}

function wrapNetworkError(err: unknown, provider: ProviderConfig): Error {
  if (err instanceof Error && err.name === 'AbortError') return err;
  const msg = err instanceof Error ? err.message : String(err);
  if (/failed to fetch|networkerror|load failed/i.test(msg)) {
    if (provider.id === 'ollama') {
      return new Error(
        `无法连接本地 Ollama（${provider.baseUrl}）。请确认 Ollama 正在运行，并在启动前设置 OLLAMA_ORIGINS=* 允许浏览器扩展访问。`,
      );
    }
    return new Error(
      `网络请求失败（${provider.name} · ${provider.baseUrl}）：请检查网络连接、代理设置或 Base URL 是否正确。`,
    );
  }
  return err instanceof Error ? err : new Error(msg);
}

function isOpenAiReasoningModel(modelId: string): boolean {
  return /^(o1|o3|o4|gpt-5)/i.test(modelId) || /reasoner/i.test(modelId);
}

async function streamOpenAiCompatible(opts: StreamChatOptions): Promise<void> {
  const { provider, modelId, messages, temperature, maxTokens, signal, callbacks } = opts;
  const baseUrl = normalizeBaseUrl(provider.baseUrl);
  const endpoint = baseUrl.endsWith('/chat/completions')
    ? baseUrl
    : `${baseUrl}/chat/completions`;

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(provider.extraHeaders || {}),
  };
  if (provider.apiKey.trim()) {
    headers['Authorization'] = `Bearer ${provider.apiKey.trim()}`;
  }

  const formattedMessages = messages.map((m) => {
    if (m.role === 'user' && m.images && m.images.length > 0) {
      return {
        role: m.role,
        content: [
          { type: 'text', text: m.content },
          ...m.images.map((img) => ({
            type: 'image_url',
            image_url: { url: img.dataUrl },
          })),
        ],
      };
    }
    return { role: m.role, content: m.content };
  });

  const body: Record<string, unknown> = {
    model: modelId,
    messages: formattedMessages,
    stream: true,
  };

  if (typeof temperature === 'number' && !isOpenAiReasoningModel(modelId)) {
    body.temperature = temperature;
  }
  if (typeof maxTokens === 'number' && maxTokens > 0) {
    if (/^(o1|o3|o4|gpt-5)/i.test(modelId) && provider.id === 'openai') {
      body.max_completion_tokens = maxTokens;
    } else {
      body.max_tokens = maxTokens;
    }
  }

  let res: Response;
  try {
    res = await fetch(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal,
    });
  } catch (err) {
    throw wrapNetworkError(err, provider);
  }

  if (!res.ok) {
    throw new Error(await extractErrorMessage(res, provider));
  }
  if (!res.body) {
    throw new Error('响应体为空，无法读取流式输出');
  }

  // Graceful fallback when a custom OpenAI-compatible gateway returns non-streaming JSON
  const contentType = res.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    const json = await res.json();
    if (json?.error?.message) throw new Error(json.error.message);
    const msgObj = json?.choices?.[0]?.message;
    if (typeof msgObj?.reasoning_content === 'string' && msgObj.reasoning_content) {
      callbacks.onReasoning?.(msgObj.reasoning_content);
    }
    if (typeof msgObj?.content === 'string' && msgObj.content) {
      const splitter = new ThinkTagSplitter();
      splitter.push(msgObj.content, callbacks.onToken, callbacks.onReasoning);
      splitter.flush(callbacks.onToken, callbacks.onReasoning);
    }
    callbacks.onDone?.();
    return;
  }

  const thinkSplitter = new ThinkTagSplitter();
  let streamError: string | null = null;

  await readSseStream(
    res.body,
    (data) => {
      if (data === '[DONE]') return;
      try {
        const parsed = JSON.parse(data);
        if (parsed?.error?.message) {
          streamError = parsed.error.message;
          return;
        }
        const delta = parsed?.choices?.[0]?.delta;
        if (!delta) return;

        const reasoningChunk = delta.reasoning_content ?? delta.reasoning;
        if (typeof reasoningChunk === 'string' && reasoningChunk.length > 0) {
          callbacks.onReasoning?.(reasoningChunk);
        }

        if (typeof delta.content === 'string' && delta.content.length > 0) {
          thinkSplitter.push(delta.content, callbacks.onToken, callbacks.onReasoning);
        }
      } catch {
        // Ignore non-JSON keepalive fragments
      }
    },
    signal,
  );

  thinkSplitter.flush(callbacks.onToken, callbacks.onReasoning);
  if (streamError) {
    throw new Error(streamError);
  }
  callbacks.onDone?.();
}

async function streamAnthropic(opts: StreamChatOptions): Promise<void> {
  const { provider, modelId, messages, temperature, maxTokens, signal, callbacks } = opts;
  const baseUrl = normalizeBaseUrl(provider.baseUrl);
  const endpoint = baseUrl.endsWith('/messages') ? baseUrl : `${baseUrl}/messages`;

  const systemParts: string[] = [];
  const rawTurns: Array<{ role: 'user' | 'assistant'; content: unknown }> = [];

  for (const m of messages) {
    if (m.role === 'system') {
      if (m.content.trim()) systemParts.push(m.content.trim());
      continue;
    }

    if (m.role === 'user' && m.images && m.images.length > 0) {
      const blocks: unknown[] = [];
      for (const img of m.images) {
        const parsed = parseDataUrl(img.dataUrl);
        if (parsed) {
          blocks.push({
            type: 'image',
            source: {
              type: 'base64',
              media_type: parsed.mimeType,
              data: parsed.base64,
            },
          });
        }
      }
      blocks.push({ type: 'text', text: m.content || '请分析这张图片' });
      rawTurns.push({ role: 'user', content: blocks });
    } else {
      rawTurns.push({ role: m.role, content: m.content });
    }
  }

  // Anthropic requires strictly alternating user/assistant turns starting with user
  const normalizedTurns: Array<{ role: 'user' | 'assistant'; content: unknown }> = [];
  for (const turn of rawTurns) {
    const prev = normalizedTurns[normalizedTurns.length - 1];
    if (prev && prev.role === turn.role) {
      if (typeof prev.content === 'string' && typeof turn.content === 'string') {
        prev.content = `${prev.content}\n\n${turn.content}`;
      } else {
        const prevArr = Array.isArray(prev.content)
          ? prev.content
          : [{ type: 'text', text: String(prev.content) }];
        const curArr = Array.isArray(turn.content)
          ? turn.content
          : [{ type: 'text', text: String(turn.content) }];
        prev.content = [...prevArr, ...curArr];
      }
    } else {
      normalizedTurns.push(turn);
    }
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'x-api-key': provider.apiKey.trim(),
    'anthropic-version': '2023-06-01',
    'anthropic-dangerous-direct-browser-access': 'true',
    ...(provider.extraHeaders || {}),
  };

  const body: Record<string, unknown> = {
    model: modelId,
    max_tokens: maxTokens && maxTokens > 0 ? maxTokens : 4096,
    messages: normalizedTurns,
    stream: true,
  };
  if (systemParts.length > 0) {
    body.system = systemParts.join('\n\n');
  }
  if (typeof temperature === 'number') {
    body.temperature = Math.min(1, Math.max(0, temperature));
  }

  let res: Response;
  try {
    res = await fetch(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal,
    });
  } catch (err) {
    throw wrapNetworkError(err, provider);
  }

  if (!res.ok) {
    throw new Error(await extractErrorMessage(res, provider));
  }
  if (!res.body) {
    throw new Error('响应体为空，无法读取流式输出');
  }

  let streamError: string | null = null;

  await readSseStream(
    res.body,
    (data) => {
      try {
        const parsed = JSON.parse(data);
        if (parsed.type === 'error') {
          streamError = parsed?.error?.message || 'Anthropic 流式响应错误';
          return;
        }
        if (parsed.type === 'content_block_delta' && parsed.delta) {
          if (parsed.delta.type === 'text_delta' && typeof parsed.delta.text === 'string') {
            callbacks.onToken(parsed.delta.text);
          } else if (
            parsed.delta.type === 'thinking_delta' &&
            typeof parsed.delta.thinking === 'string'
          ) {
            callbacks.onReasoning?.(parsed.delta.thinking);
          }
        }
      } catch {
        // ignore non-json
      }
    },
    signal,
  );

  if (streamError) {
    throw new Error(streamError);
  }
  callbacks.onDone?.();
}

async function streamGemini(opts: StreamChatOptions): Promise<void> {
  const { provider, modelId, messages, temperature, maxTokens, signal, callbacks } = opts;
  const baseUrl = normalizeBaseUrl(provider.baseUrl);
  const cleanModel = modelId.replace(/^models\//, '');
  // Send Gemini API key via official x-goog-api-key header rather than URL query string
  const endpoint = `${baseUrl}/models/${encodeURIComponent(cleanModel)}:streamGenerateContent?alt=sse`;

  const systemParts: string[] = [];
  const contents: Array<{ role: 'user' | 'model'; parts: unknown[] }> = [];

  for (const m of messages) {
    if (m.role === 'system') {
      if (m.content.trim()) systemParts.push(m.content.trim());
      continue;
    }

    const parts: unknown[] = [];
    if (m.content) parts.push({ text: m.content });
    if (m.images && m.images.length > 0) {
      for (const img of m.images) {
        const parsed = parseDataUrl(img.dataUrl);
        if (parsed) {
          parts.push({
            inlineData: {
              mimeType: parsed.mimeType,
              data: parsed.base64,
            },
          });
        }
      }
    }
    if (parts.length === 0) parts.push({ text: ' ' });
    const role: 'user' | 'model' = m.role === 'assistant' ? 'model' : 'user';
    const prev = contents[contents.length - 1];
    // Gemini API requires alternating user/model turns; merge consecutive same-role turns cleanly
    if (prev && prev.role === role) {
      prev.parts.push(...parts);
    } else {
      contents.push({ role, parts });
    }
  }

  const generationConfig: Record<string, unknown> = {};
  if (typeof temperature === 'number') {
    generationConfig.temperature = temperature;
  }
  if (typeof maxTokens === 'number' && maxTokens > 0) {
    generationConfig.maxOutputTokens = maxTokens;
  }

  const body: Record<string, unknown> = {
    contents,
    generationConfig,
  };
  if (systemParts.length > 0) {
    body.systemInstruction = {
      parts: [{ text: systemParts.join('\n\n') }],
    };
  }

  let res: Response;
  try {
    res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': provider.apiKey.trim(),
        ...(provider.extraHeaders || {}),
      },
      body: JSON.stringify(body),
      signal,
    });
  } catch (err) {
    throw wrapNetworkError(err, provider);
  }

  if (!res.ok) {
    throw new Error(await extractErrorMessage(res, provider));
  }
  if (!res.body) {
    throw new Error('响应体为空，无法读取流式输出');
  }

  let streamError: string | null = null;
  let emittedText = false;
  let blockReason: string | null = null;

  await readSseStream(
    res.body,
    (data) => {
      try {
        const parsed = JSON.parse(data);
        if (parsed?.error?.message) {
          streamError = parsed.error.message;
          return;
        }
        if (parsed?.promptFeedback?.blockReason) {
          blockReason = String(parsed.promptFeedback.blockReason);
        }
        const cand = parsed?.candidates?.[0];
        if (cand?.finishReason && ['SAFETY', 'RECITATION', 'PROHIBITED_CONTENT'].includes(cand.finishReason)) {
          blockReason = String(cand.finishReason);
        }
        const parts = cand?.content?.parts;
        if (!Array.isArray(parts)) return;
        for (const part of parts) {
          if (typeof part?.text !== 'string' || !part.text) continue;
          if (part.thought === true) {
            callbacks.onReasoning?.(part.text);
          } else {
            emittedText = true;
            callbacks.onToken(part.text);
          }
        }
      } catch {
        // ignore non-json
      }
    },
    signal,
  );

  if (streamError) {
    throw new Error(streamError);
  }
  if (!emittedText && blockReason) {
    throw new Error(`Gemini 安全策略拦截了本次回复（${blockReason}）`);
  }
  callbacks.onDone?.();
}

export async function streamChat(opts: StreamChatOptions): Promise<void> {
  const { provider } = opts;
  if (!provider.noKeyRequired && !provider.apiKey.trim()) {
    throw new Error(`尚未配置「${provider.name}」的 API Key，请点击右上角设置图标填入密钥后再试。`);
  }

  switch (provider.protocol) {
    case 'anthropic':
      return streamAnthropic(opts);
    case 'gemini':
      return streamGemini(opts);
    case 'openai':
    default:
      return streamOpenAiCompatible(opts);
  }
}

export async function collectChatResponse(
  opts: Omit<StreamChatOptions, 'callbacks'>,
): Promise<{ content: string; reasoning: string }> {
  let content = '';
  let reasoning = '';
  await streamChat({
    ...opts,
    callbacks: {
      onToken: (delta) => {
        content += delta;
      },
      onReasoning: (delta) => {
        reasoning += delta;
      },
    },
  });
  return { content, reasoning };
}

export async function fetchProviderModels(provider: ProviderConfig): Promise<ModelOption[]> {
  const baseUrl = normalizeBaseUrl(provider.baseUrl);
  const headers: Record<string, string> = { ...(provider.extraHeaders || {}) };
  const ac = new AbortController();
  const timeoutId = setTimeout(() => ac.abort(), 15_000);

  try {
  if (provider.protocol === 'gemini') {
    if (!provider.apiKey.trim()) throw new Error('请先填写 Gemini API Key');
    const res = await fetch(`${baseUrl}/models`, {
      headers: {
        ...headers,
        'x-goog-api-key': provider.apiKey.trim(),
      },
      signal: ac.signal,
    });
    if (!res.ok) throw new Error(await extractErrorMessage(res));
    const json = await res.json();
    const list = Array.isArray(json?.models) ? json.models : [];
    return list
      .filter((m: any) =>
        Array.isArray(m.supportedGenerationMethods)
          ? m.supportedGenerationMethods.includes('generateContent')
          : true,
      )
      .map((m: any) => {
        const id = String(m.name || '').replace(/^models\//, '');
        return {
          id,
          name: m.displayName || id,
          supportsVision: /gemini/i.test(id),
          supportsReasoning: /2\.5|thinking/i.test(id),
        };
      })
      .filter((m: ModelOption) => m.id)
      .slice(0, 60);
  }

  if (provider.protocol === 'anthropic') {
    if (!provider.apiKey.trim()) throw new Error('请先填写 Anthropic API Key');
    const res = await fetch(`${baseUrl}/models`, {
      headers: {
        ...headers,
        'x-api-key': provider.apiKey.trim(),
        'anthropic-version': '2023-06-01',
        'anthropic-dangerous-direct-browser-access': 'true',
      },
      signal: ac.signal,
    });
    if (!res.ok) throw new Error(await extractErrorMessage(res));
    const json = await res.json();
    const list = Array.isArray(json?.data) ? json.data : [];
    return list
      .map((m: any) => ({
        id: String(m.id),
        name: m.display_name || String(m.id),
        supportsVision: true,
        supportsReasoning: /claude-(3-7|sonnet-4|opus-4)/i.test(String(m.id)),
      }))
      .slice(0, 60);
  }

  // OpenAI-compatible (and Ollama fallback)
  if (provider.apiKey.trim()) {
    headers['Authorization'] = `Bearer ${provider.apiKey.trim()}`;
  }

  try {
    const res = await fetch(`${baseUrl}/models`, { headers, signal: ac.signal });
    if (res.ok) {
      const json = await res.json();
      const list = Array.isArray(json?.data) ? json.data : Array.isArray(json) ? json : [];
      if (list.length > 0) {
        return list
          .map((m: any) => {
            const id = String(m.id || m.name || '');
            return {
              id,
              name: m.name && m.name !== id ? m.name : id,
              supportsReasoning: /(reasoner|r1|thinking|qwq|o1|o3|o4)/i.test(id),
              supportsVision: /(4o|4\.1|gpt-5|vision|vl|gemini|claude|kimi-k2\.5)/i.test(id),
            };
          })
          .filter((m: ModelOption) => m.id)
          .sort((a: ModelOption, b: ModelOption) => a.id.localeCompare(b.id))
          .slice(0, 120);
      }
    } else if (provider.id !== 'ollama') {
      throw new Error(await extractErrorMessage(res));
    }
  } catch (err) {
    if (provider.id !== 'ollama') throw err;
  }

  // Ollama native /api/tags fallback
  if (provider.id === 'ollama') {
    const ollamaRoot = baseUrl.replace(/\/v1$/, '');
    const res = await fetch(`${ollamaRoot}/api/tags`, { signal: ac.signal });
    if (!res.ok) throw new Error(await extractErrorMessage(res));
    const json = await res.json();
    const list = Array.isArray(json?.models) ? json.models : [];
    return list.map((m: any) => ({
      id: String(m.name),
      name: `${m.name} (本地)`,
      badge: '本地',
      supportsReasoning: /(r1|qwq|thinking)/i.test(String(m.name)),
    }));
  }

  return [];
  } finally {
    clearTimeout(timeoutId);
  }
}

export async function testProviderConnection(
  provider: ProviderConfig,
  modelId?: string,
): Promise<{ ok: boolean; latencyMs: number; message: string }> {
  const start = Date.now();
  const targetModel = modelId || provider.defaultModelId || provider.models[0]?.id;
  if (!targetModel) {
    return { ok: false, latencyMs: 0, message: '该厂商暂无可用模型 ID' };
  }

  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, 15000);
  try {
    let reply = '';
    await streamChat({
      provider,
      modelId: targetModel,
      messages: [{ role: 'user', content: 'Reply with OK only.' }],
      maxTokens: 12,
      temperature: 0,
      signal: controller.signal,
      callbacks: {
        onToken: (t) => {
          reply += t;
        },
      },
    });
    if (timedOut) {
      return { ok: false, latencyMs: Date.now() - start, message: '连接超时（15 秒未收到完整响应）' };
    }
    return {
      ok: true,
      latencyMs: Date.now() - start,
      message: `连接成功 (${targetModel})：${reply.trim().slice(0, 24) || '已响应'}`,
    };
  } catch (err) {
    if (timedOut) {
      return { ok: false, latencyMs: Date.now() - start, message: '连接超时（15 秒无响应，请检查网络或代理）' };
    }
    return {
      ok: false,
      latencyMs: Date.now() - start,
      message: err instanceof Error ? err.message : String(err),
    };
  } finally {
    clearTimeout(timer);
  }
}

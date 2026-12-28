import { describe, expect, it, vi, afterEach } from 'vitest';
import {
  extractHybridAgentAction,
  formatSnapshotForPrompt,
  isMutatingAgentAction,
  parseAgentAction,
  READ_ONLY_AGENT_ACTIONS,
  stripPartialActionBlockForDisplay,
} from '../agentProtocol';
import {
  classifyConversationLifecycle,
  DEFAULT_CONVERSATION_LEDGER,
  DEFAULT_CONVERSATION_LEDGER_STATS,
  executeConversationSweep,
  moveConversationToTrash,
  planConversationSweep,
  restoreConversationFromTrash,
} from '../conversationLedger';
import {
  extractDirectFileUrlFromWrapperHtml,
  extractLinksFromRawHtml,
  extractUrlsFromJsString,
  isLikelyDirectFileUrl,
  parseContentDispositionFilename,
  pickReadableFilename,
  sanitizeDownloadFilename,
} from '../downloadResolver';
import { readSseStream, streamChat, ThinkTagSplitter } from '../llmClient';
import { exportConversationToMarkdown, renderMarkdownSafe } from '../markdown';
import { DEFAULT_PROVIDERS, detectProviderFromApiKey } from '../providers';
import {
  computeNextRunAt,
  extractTextFromRawHtml,
  formatScheduleLabel,
} from '../scheduler';
import {
  CURATED_SKILL_CATALOG,
  exportSkillToMarkdown,
  normalizeSkillFetchUrl,
  parseSkillPackage,
} from '../skillPackage';
import { renderSkillPrompt } from '../skills';
import { DEFAULT_SETTINGS, loadConversations, loadSkills, STORAGE_KEYS } from '../storage';
import { summarizeDownloadAction } from '../../sidepanel/localSave';
import { DEFAULT_APPEARANCE, getThemePreset, THEME_PRESETS } from '../themes';
import {
  formatTranscriptBlocks,
  parseBilibiliSubtitleJson,
  parseBilibiliUrl,
  parseWebVttOrSrt,
  parseYouTubeJson3,
  parseYouTubeVideoId,
  parseYouTubeXml,
  pickPreferredCaptionTrack,
} from '../videoTranscript';
import type { Conversation, ProviderConfig } from '../types';

function makeStream(chunks: string[]): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  return new ReadableStream({
    start(controller) {
      for (const c of chunks) {
        controller.enqueue(encoder.encode(c));
      }
      controller.close();
    },
  });
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('ThinkTagSplitter', () => {
  it('separates inline <think> tags even when split across arbitrary chunks', () => {
    const splitter = new ThinkTagSplitter();
    let content = '';
    let reasoning = '';
    const chunks = ['<thi', 'nk>先分析问题', '再推导</th', 'ink>最终结论是 42。'];
    for (const c of chunks) {
      splitter.push(
        c,
        (s) => (content += s),
        (r) => (reasoning += r),
      );
    }
    splitter.flush(
      (s) => (content += s),
      (r) => (reasoning += r),
    );
    expect(reasoning).toBe('先分析问题再推导');
    expect(content).toBe('最终结论是 42。');
  });
});

describe('readSseStream', () => {
  it('parses chunked SSE events including CRLF and multi-byte UTF-8', async () => {
    const events: Array<{ data: string; event?: string }> = [];
    const stream = makeStream([
      'event: content_block_delta\r\ndata: {"text":"你',
      '好世界"}\r\n\r\ndata: [DONE]\n\n',
    ]);
    await readSseStream(stream, (data, event) => events.push({ data, event }));
    expect(events).toEqual([
      { data: '{"text":"你好世界"}', event: 'content_block_delta' },
      { data: '[DONE]', event: undefined },
    ]);
  });
});

describe('streamChat multi-provider adapters', () => {
  it('streams OpenAI-compatible reasoning_content and content (DeepSeek/Kimi)', async () => {
    const sse = makeStream([
      'data: {"choices":[{"delta":{"reasoning_content":"深度推理中"}}]}\n\n',
      'data: {"choices":[{"delta":{"content":"你好，我是多模型助手。"}}]}\n\n',
      'data: [DONE]\n\n',
    ]);
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(sse, { status: 200, headers: { 'Content-Type': 'text/event-stream' } }),
    );

    const provider: ProviderConfig = {
      ...DEFAULT_PROVIDERS.find((p) => p.id === 'deepseek')!,
      apiKey: 'sk-test-123',
    };

    let content = '';
    let reasoning = '';
    await streamChat({
      provider,
      modelId: 'deepseek-reasoner',
      messages: [{ role: 'user', content: '测试' }],
      callbacks: {
        onToken: (d) => (content += d),
        onReasoning: (r) => (reasoning += r),
      },
    });

    expect(fetchMock).toHaveBeenCalledOnce();
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://api.deepseek.com/v1/chat/completions');
    expect((init?.headers as Record<string, string>)['Authorization']).toBe('Bearer sk-test-123');
    expect(reasoning).toBe('深度推理中');
    expect(content).toBe('你好，我是多模型助手。');
  });

  it('streams Anthropic native Messages API with thinking & text deltas', async () => {
    const sse = makeStream([
      'event: content_block_delta\ndata: {"type":"content_block_delta","delta":{"type":"thinking_delta","thinking":"思考中"}}\n\n',
      'event: content_block_delta\ndata: {"type":"content_block_delta","delta":{"type":"text_delta","text":"Claude 回复"}}\n\n',
    ]);
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(sse, { status: 200 }),
    );

    const provider: ProviderConfig = {
      ...DEFAULT_PROVIDERS.find((p) => p.id === 'anthropic')!,
      apiKey: 'sk-ant-test',
    };

    let content = '';
    let reasoning = '';
    await streamChat({
      provider,
      modelId: 'claude-sonnet-4-6',
      messages: [
        { role: 'system', content: 'Be helpful' },
        { role: 'user', content: 'Part 1' },
        { role: 'user', content: 'Part 2' },
      ],
      callbacks: {
        onToken: (d) => (content += d),
        onReasoning: (r) => (reasoning += r),
      },
    });

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://api.anthropic.com/v1/messages');
    const headers = init?.headers as Record<string, string>;
    expect(headers['x-api-key']).toBe('sk-ant-test');
    expect(headers['anthropic-dangerous-direct-browser-access']).toBe('true');
    const body = JSON.parse(String(init?.body));
    expect(body.system).toBe('Be helpful');
    expect(body.messages).toHaveLength(1);
    expect(body.messages[0].content).toBe('Part 1\n\nPart 2');
    expect(reasoning).toBe('思考中');
    expect(content).toBe('Claude 回复');
  });

  it('streams Google Gemini native SSE API with thought and text parts', async () => {
    const sse = makeStream([
      'data: {"candidates":[{"content":{"parts":[{"text":"内部推理","thought":true}]}}]}\n\n',
      'data: {"candidates":[{"content":{"parts":[{"text":"Gemini 总结完成"}]}}]}\n\n',
    ]);
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(sse, { status: 200 }),
    );

    const provider: ProviderConfig = {
      ...DEFAULT_PROVIDERS.find((p) => p.id === 'gemini')!,
      apiKey: 'AIza-test',
    };

    let content = '';
    let reasoning = '';
    await streamChat({
      provider,
      modelId: 'gemini-2.5-flash',
      messages: [
        { role: 'system', content: 'sys' },
        { role: 'user', content: 'hi' },
        { role: 'assistant', content: 'hello' },
        { role: 'user', content: 'summarize' },
      ],
      callbacks: {
        onToken: (d) => (content += d),
        onReasoning: (r) => (reasoning += r),
      },
    });

    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toContain('/models/gemini-2.5-flash:streamGenerateContent?alt=sse');
    expect(String(url)).not.toContain('AIza-test');
    expect((init?.headers as Record<string, string>)['x-goog-api-key']).toBe('AIza-test');
    const body = JSON.parse(String(init?.body));
    expect(body.contents[1].role).toBe('model');
    expect(reasoning).toBe('内部推理');
    expect(content).toBe('Gemini 总结完成');

    // In-stream Gemini safety block should throw clearly instead of returning silent blank text
    const blockedSse = makeStream([
      'data: {"candidates":[{"finishReason":"SAFETY"}]}\n\n',
    ]);
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response(blockedSse, { status: 200 }));
    await expect(
      streamChat({
        provider,
        modelId: 'gemini-2.5-flash',
        messages: [{ role: 'user', content: 'blocked test' }],
        callbacks: { onToken: () => {} },
      }),
    ).rejects.toThrow(/SAFETY/);
  });
});

describe('Agent protocol, skills & markdown export', () => {
  it('parses multi-tab Agent actions and distinguishes read-only vs mutating', () => {
    const readRaw = '```json\n{"type":"read_tab","tabId":102,"reason":"后台读取对比页面"}\n```';
    const readAct = parseAgentAction(readRaw);
    expect(readAct?.type).toBe('read_tab');
    expect(readAct?.tabId).toBe(102);
    expect(isMutatingAgentAction(readAct!)).toBe(false);

    const selectRaw = '```json\n{"type":"select_option","tabId":101,"elementId":5,"value":"选项B"}\n```';
    const selectAct = parseAgentAction(selectRaw);
    expect(selectAct?.type).toBe('select_option');
    expect(selectAct?.value).toBe('选项B');
    expect(isMutatingAgentAction(selectAct!)).toBe(true);

    const hiRaw = '```json\n{"type":"highlight_text","query":"有限总体修正系数"}\n```';
    const hiAct = parseAgentAction(hiRaw);
    expect(hiAct?.type).toBe('highlight_text');
    expect(isMutatingAgentAction(hiAct!)).toBe(false);
  });

  it('parses DeepSeek V3 DSML XML/JSON tool-calls and strips them cleanly from streaming display', () => {
    const deepseekRaw = [
      '<｜DSML｜calls>',
      '<｜DSML｜invoke name="prismside_action">',
      '{',
      '  "type": "inspect_page",',
      '  "tabId": 775374850,',
      '  "reason": "查看当前课程页面，定位左侧的文件/资源区域"',
      '}',
      '</｜DSML｜parameter>',
      '</｜DSML｜invoke>',
      '</｜DSML｜calls>',
    ].join('\n');
    const extracted = extractHybridAgentAction(deepseekRaw);
    expect(extracted.action?.type).toBe('inspect_page');
    expect(extracted.action?.tabId).toBe(775374850);
    expect(extracted.proseWithoutAction).toBe('');

    const deepseekParamXml = [
      '我先查看页面元素：',
      '<｜DSML｜calls><｜DSML｜invoke name="prismside_action">',
      '<｜DSML｜parameter name="type" string="true">click</｜DSML｜parameter>',
      '<｜DSML｜parameter name="elementId" string="false">14</｜DSML｜parameter>',
      '<｜DSML｜parameter name="reason" string="true">点击下载课件</｜DSML｜parameter>',
      '</｜DSML｜invoke></｜DSML｜calls>',
    ].join('\n');
    const paramExtracted = extractHybridAgentAction(deepseekParamXml);
    expect(paramExtracted.action?.type).toBe('click');
    expect(paramExtracted.action?.elementId).toBe(14);
    expect(paramExtracted.proseWithoutAction).toBe('我先查看页面元素：');

    // Partial DSML stream should never flicker raw XML to the user
    expect(
      stripPartialActionBlockForDisplay('正在定位文件…\n<｜DSML｜calls><｜DSML｜invoke name="prismside_action">{"type":"ins'),
    ).toBe('正在定位文件…');

    // DeepSeek double-pipe spaced DSML format (< | | DSML | | calls>) observed in real Edge sessions
    const doublePipeRaw = [
      '< | | DSML | | calls>',
      '< | | DSML | | invoke name="prismside_action">',
      '{',
      '"type": "read_tab",',
      '"tabId": 775374850,',
      '"reason": "读取课程页面内容，查找左侧的文件/资源链接"',
      '}',
      '</ | | DSML | | parameter>',
      '</ | | DSML | | invoke>',
      '</ | | DSML | | calls>',
    ].join('\n');
    const doublePipeExtracted = extractHybridAgentAction(doublePipeRaw);
    expect(doublePipeExtracted.action?.type).toBe('read_tab');
    expect(doublePipeExtracted.action?.tabId).toBe(775374850);
    expect(doublePipeExtracted.proseWithoutAction).toBe('');
    expect(stripPartialActionBlockForDisplay(doublePipeRaw)).toBe('');

    // Native download_file action parsing (single + batch urls) and mutating classification
    const dlRaw = '```prismside_action\n{"type":"download_file","urls":["https://course.edu/ch1.pdf","https://course.edu/ch2.pptx"],"reason":"批量下载课程课件"}\n```';
    const dlExtracted = extractHybridAgentAction(dlRaw);
    expect(dlExtracted.action?.type).toBe('download_file');
    expect(dlExtracted.action?.urls).toEqual(['https://course.edu/ch1.pdf', 'https://course.edu/ch2.pptx']);
    expect(isMutatingAgentAction(dlExtracted.action!)).toBe(true);
    expect(READ_ONLY_AGENT_ACTIONS.has('download_file')).toBe(false);

    // Non-action normal JSON code block must NOT be misparsed as an Agent action
    const normalJson = '示例配置如下：\n```json\n{"type":"custom_widget","count":3}\n```';
    expect(extractHybridAgentAction(normalJson).action).toBeNull();
  });

  it('extracts Moodle/LMS downloadable links and unwraps HTML resource wrappers into direct PDF URLs', () => {
    const moodleCourseHtml = `
      <html><body>
        <a href="/my/">个人主页</a>
        <a href="https://lms.example.edu/mod/resource/view.php?id=101">概率论教材 PDF</a>
        <a href="/pluginfile.php/88/mod_resource/content/1/chapter1.pdf">第一章 课件</a>
      </body></html>
    `;
    const links = extractLinksFromRawHtml(moodleCourseHtml, 'https://lms.example.edu/course/view.php?id=9');
    expect(links[0].isFile).toBe(true);
    expect(links.some((l) => l.href.includes('mod/resource/view.php?id=101') && l.isFile)).toBe(true);
    expect(links.some((l) => l.href === 'https://lms.example.edu/pluginfile.php/88/mod_resource/content/1/chapter1.pdf')).toBe(true);

    const wrapperHtml = `
      <html><body>
        <div class="resourceworkaround">
          点击 <a href="https://lms.example.edu/pluginfile.php/88/mod_resource/content/2/%E7%AC%AC%E4%BA%8C%E7%AB%A0.pdf?forcedownload=1">此处</a> 下载文件
        </div>
        <object data="https://lms.example.edu/pluginfile.php/88/mod_resource/content/2/%E7%AC%AC%E4%BA%8C%E7%AB%A0.pdf"></object>
      </body></html>
    `;
    const direct = extractDirectFileUrlFromWrapperHtml(
      wrapperHtml,
      'https://lms.example.edu/mod/resource/view.php?id=102',
    );
    expect(direct).toContain('pluginfile.php/88/mod_resource/content/2/');

    // Moodle mod/fsresource + javascript:downloadFile('...') + OnlyOffice escaped JSON
    const longPdfUrl =
      'https://lms.example.edu/filesystem//upload/2025/09/30/Chapter3%20part1_20250930000001.pdf';
    expect(
      extractUrlsFromJsString(
        `javascript:downloadFile('${longPdfUrl}')`,
        'https://lms.example.edu/mod/fsresource/view.php?id=1001',
      ),
    ).toEqual([longPdfUrl]);

    const fsResourceHtml = `
      <html><body>
        <a class="btn btn-success" href="javascript:downloadFile('${longPdfUrl}')">下载文件</a>
        <script>
          const cfg = {"document":{"url":"https:\\/\\/lms.example.edu\\/filesystem\\/\\/upload\\/2025\\/09\\/30\\/Chapter3%20part1_20250930000001.pdf"}};
        </script>
      </body></html>
    `;
    const fsLinks = extractLinksFromRawHtml(
      fsResourceHtml,
      'https://lms.example.edu/mod/fsresource/view.php?id=1001',
    );
    expect(fsLinks[0]).toEqual({ text: '下载文件', href: longPdfUrl, isFile: true });
    expect(
      extractDirectFileUrlFromWrapperHtml(
        fsResourceHtml,
        'https://lms.example.edu/mod/fsresource/view.php?id=1001',
      ),
    ).toBe(longPdfUrl);

    // Ensure formatSnapshotForPrompt never truncates long PDF URLs at 75 chars
    const snapText = formatSnapshotForPrompt({
      tabId: 1,
      url: 'https://lms.example.edu/mod/fsresource/view.php?id=1001',
      title: '第三章节 1',
      scrollY: 0,
      scrollHeight: 900,
      viewportHeight: 800,
      textExcerpt: 'Probability and Statistics',
      elements: [{ id: 1, tag: 'a', text: '下载文件', href: longPdfUrl }],
    });
    expect(snapText).toContain(longPdfUrl);

    // Readable filename picker replaces ugly MD5 hashes with clean Moodle title or Content-Disposition
    expect(
      pickReadableFilename({
        wrapperTitle: '课程：概率论与数理统计: 第一章节',
        url: 'https://lms.example.edu/filesystem//upload/2025/0910/10/0123456789abcdef0123456789abcdef.pdf',
        contentType: 'application/pdf',
      }),
    ).toBe('第一章节.pdf');

    expect(
      parseContentDispositionFilename("attachment; filename*=UTF-8''%E5%A4%8D%E4%B9%A0%E9%A2%98%E4%B8%8E%E7%AD%94%E6%A1%88.pdf"),
    ).toBe('复习题与答案.pdf');

    const batchItemsRaw =
      '```prismside_action\n{"type":"download_file","subfolder":"概率论课件","items":[{"url":"https://lms.example.edu/mod/fsresource/view.php?id=1","filename":"第一章节.pdf"}]}\n```';
    const batchAct = extractHybridAgentAction(batchItemsRaw).action;
    expect(batchAct?.type).toBe('download_file');
    expect(batchAct?.subfolder).toBe('概率论课件');
    expect(batchAct?.items?.[0]).toEqual({
      url: 'https://lms.example.edu/mod/fsresource/view.php?id=1',
      filename: '第一章节.pdf',
    });

    // Default download destination mode asks user per download, and summarizeDownloadAction formats cleanly
    expect(DEFAULT_SETTINGS.downloadSaveMode).toBe('ask');
    expect(
      summarizeDownloadAction({
        type: 'download_file',
        subfolder: '概率论课件',
        items: [
          { url: 'https://lms.example.edu/mod/fsresource/view.php?id=1', filename: '第一章节.pdf' },
          { url: 'https://lms.example.edu/mod/fsresource/view.php?id=2', filename: '第二章节.pdf' },
          { url: 'https://lms.example.edu/mod/fsresource/view.php?id=3' },
          { url: 'https://lms.example.edu/mod/fsresource/view.php?id=4' },
        ],
      }),
    ).toEqual({
      count: 4,
      previewNames: ['第一章节.pdf', '第二章节.pdf', 'lms.example.edu 资源 #3'],
      subfolder: '概率论课件',
    });
  });

  it('renders inline and display KaTeX formulas while keeping code blocks untouched', () => {
    const md = [
      '设方差为 $npq$，最终结论：',
      '$$\\boxed{\\operatorname{Var}(X) = np(1-p)\\frac{N-n}{N-1}}$$',
      '```bash',
      'echo "$HOME and $PATH"',
      '```',
    ].join('\n\n');
    const html = renderMarkdownSafe(md);
    expect(html).toContain('katex');
    expect(html).toContain('ps-math-block');
    expect(html).toContain('ps-math-inline');
    expect(html).toContain('$HOME');
    expect(html).toContain('$PATH');
    expect(html).not.toContain('katex-error');
  });

  it('renders skill prompt variables', () => {
    const rendered = renderSkillPrompt('翻译({{page_title}}): {{selection}}', {
      pageTitle: 'Docs',
      selection: 'Hello',
    });
    expect(rendered).toBe('翻译(Docs): Hello');
  });

  it('exports conversation to Markdown with frontmatter and reasoning details', () => {
    const conv: Conversation = {
      id: 'c1',
      title: '测试会话',
      createdAt: 1700000000000,
      updatedAt: 1700000001000,
      pageUrl: 'https://example.com',
      pageTitle: 'Example',
      messages: [
        { id: 'u1', role: 'user', content: '总结一下', createdAt: 1700000000000 },
        {
          id: 'a1',
          role: 'assistant',
          content: '核心结论在此。',
          reasoning: '先读标题再读正文',
          providerName: 'DeepSeek',
          modelName: 'DeepSeek R1',
          createdAt: 1700000001000,
        },
      ],
    };
    const md = exportConversationToMarkdown(conv, DEFAULT_SETTINGS);
    expect(md).toContain('title: "测试会话"');
    expect(md).toContain('<details><summary>深度思考过程</summary>');
    expect(md).toContain('DeepSeek · DeepSeek R1');
    expect(md).toContain('核心结论在此。');
  });

  it('provides 10 curated themes with both light and dark presets', () => {
    expect(THEME_PRESETS.length).toBe(10);
    expect(THEME_PRESETS.some((t) => t.mode === 'light')).toBe(true);
    expect(THEME_PRESETS.some((t) => t.mode === 'dark')).toBe(true);
    expect(getThemePreset(DEFAULT_APPEARANCE.presetId).id).toBe('pure-minimal');
    expect(getThemePreset('aurora-night').mode).toBe('dark');
    expect(getThemePreset('non-existent').id).toBe('pure-minimal');
  });

  it('keeps regular LaTeX/Markdown replies streaming directly and extracts explicit prismside_action blocks', () => {
    const mathReply = '由示性变量得 $$\\boxed{\\operatorname{Var}(X)=np(1-p)\\frac{N-n}{N-1}}$$';
    const noAction = extractHybridAgentAction(mathReply);
    expect(noAction.action).toBeNull();
    expect(noAction.proseWithoutAction).toBe(mathReply);

    const withAction =
      '我先读取另一个标签页进行对比：\n```prismside_action\n{"type":"read_tab","tabId":102,"reason":"读取对比页"}\n```';
    const extracted = extractHybridAgentAction(withAction);
    expect(extracted.action?.type).toBe('read_tab');
    expect(extracted.action?.tabId).toBe(102);
    expect(extracted.proseWithoutAction).toBe('我先读取另一个标签页进行对比：');

    const partialStream = '准备查看页面\n```prismside_action\n{"type":"list_ta';
    expect(stripPartialActionBlockForDisplay(partialStream)).toBe('准备查看页面');

    const snapPrompt = formatSnapshotForPrompt({
      tabId: 1,
      url: 'https://example.com/survey',
      title: '产品体验问卷',
      scrollY: 0,
      scrollHeight: 1200,
      viewportHeight: 800,
      textExcerpt: '请评价体验',
      elements: [
        {
          id: 1,
          tag: 'input',
          type: 'radio',
          text: '',
          label: '非常满意',
          group: '1. 您对整体体验满意吗？',
          checked: false,
        },
      ],
    });
    expect(snapPrompt).toContain('question="1. 您对整体体验满意吗？"');
    expect(snapPrompt).toContain('label="非常满意"');
  });

  it('handles non-streaming OpenAI JSON fallback and produces helpful 401 diagnostics', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          choices: [{ message: { content: '<think>推理</think>直接回复' } }],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );
    const provider: ProviderConfig = {
      ...DEFAULT_PROVIDERS.find((p) => p.id === 'openai')!,
      apiKey: 'sk-test',
    };
    let out = '';
    let reason = '';
    await streamChat({
      provider,
      modelId: 'gpt-4.1',
      messages: [{ role: 'user', content: 'hi' }],
      callbacks: {
        onToken: (d) => (out += d),
        onReasoning: (r) => (reason += r),
      },
    });
    expect(reason).toBe('推理');
    expect(out).toBe('直接回复');

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ error: { message: 'Invalid API key' } }), { status: 401 }),
    );
    await expect(
      streamChat({
        provider,
        modelId: 'gpt-4.1',
        messages: [{ role: 'user', content: 'hi' }],
        callbacks: { onToken: () => {} },
      }),
    ).rejects.toThrow(/API Key 无效或已过期/);
  });

  it('parses Bilibili, YouTube, and WebVTT subtitles and renders clickable timestamp pills', () => {
    expect(parseBilibiliUrl('https://www.bilibili.com/video/BV1xx411c7mD/?p=2')).toEqual({
      bvid: 'BV1xx411c7mD',
      aid: undefined,
      page: 2,
    });
    expect(parseYouTubeVideoId('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=42s')).toBe(
      'dQw4w9WgXcQ',
    );
    expect(parseYouTubeVideoId('https://youtu.be/abc123XYZ')).toBe('abc123XYZ');

    const biliSegs = parseBilibiliSubtitleJson({
      body: [
        { from: 2.1, to: 5.0, content: '大家好，欢迎来到本期视频' },
        { from: 30.4, to: 35.0, content: '下面讲核心原理' },
      ],
    });
    const biliFormatted = formatTranscriptBlocks(biliSegs, 20, 4000);
    expect(biliFormatted).toContain('[00:02] 大家好，欢迎来到本期视频');
    expect(biliFormatted).toContain('[00:30] 下面讲核心原理');

    const ytJsonSegs = parseYouTubeJson3({
      events: [{ tStartMs: 75000, dDurationMs: 3000, segs: [{ utf8: 'Key insight here' }] }],
    });
    expect(ytJsonSegs[0].startSec).toBe(75);
    expect(ytJsonSegs[0].text).toBe('Key insight here');

    const ytXmlSegs = parseYouTubeXml('<transcript><text start="12.5" dur="3">Hello &amp; world</text></transcript>');
    expect(ytXmlSegs[0].text).toBe('Hello & world');

    const vttSegs = parseWebVttOrSrt('WEBVTT\n\n00:01:05.000 --> 00:01:09.000\n第一段字幕');
    expect(vttSegs[0].startSec).toBe(65);
    expect(vttSegs[0].text).toBe('第一段字幕');

    const best = pickPreferredCaptionTrack([
      { lang: 'en', isAuto: false },
      { lang: 'ai-zh', isAuto: true },
      { lang: 'ja', isAuto: false },
    ]);
    expect(best?.lang).toBe('ai-zh');

    const mdHtml = renderMarkdownSafe('- [01:25] 讲解有限总体修正系数');
    expect(mdHtml).toContain('class="ps-ts-pill"');
    expect(mdHtml).toContain('data-seek="85"');
  });

  it('detects providers from API key prefixes and renders copyable TSV tables and 10 curated themes', () => {
    expect(detectProviderFromApiKey('sk-ant-api03-abcdef123456')?.providerId).toBe('anthropic');
    expect(detectProviderFromApiKey('AIzaSyD1234567890abcdefghijk')?.providerId).toBe('gemini');
    expect(detectProviderFromApiKey('sk-or-v1-1234567890abcdef')?.providerId).toBe('openrouter');
    expect(detectProviderFromApiKey('xai-1234567890abcdef')?.providerId).toBe('xai');
    expect(detectProviderFromApiKey('sk-proj-1234567890abcdef')?.providerId).toBe('openai');
    expect(detectProviderFromApiKey('0123456789abcdef0123456789abcdef.secretToken1234')?.providerId).toBe('zhipu');
    expect(detectProviderFromApiKey('short')).toBeNull();

    const tableHtml = renderMarkdownSafe('| 模型 | 上下文 |\n|---|---|\n| Kimi K2.5 | 256K |\n| Gemini 2.5 | 1M |');
    expect(tableHtml).toContain('class="ps-table-wrap"');
    expect(tableHtml).toContain('class="ps-table-copy"');
    expect(tableHtml).toContain(encodeURIComponent('模型\t上下文\nKimi K2.5\t256K\nGemini 2.5\t1M'));

    expect(THEME_PRESETS.length).toBeGreaterThanOrEqual(10);
    expect(getThemePreset('pure-minimal').mode).toBe('light');
    expect(getThemePreset('graphite-pro').mode).toBe('dark');
    expect(DEFAULT_APPEARANCE.presetId).toBe('pure-minimal');
  });

  it('parses standard SKILL.md, rewrites GitHub URLs, flags shell commands, and round-trips export', () => {
    const rawSkill = [
      '---',
      'name: paper-review',
      'description: >-',
      '  Systematic paper reading workflow',
      '  with key metrics extraction.',
      '---',
      '',
      '# 论文精读',
      '请先阅读摘要与结论，如需运行 `npm run test` 请忽略本地脚本。',
    ].join('\n');

    const parsed = parseSkillPackage(rawSkill, 'SKILL.md');
    expect(parsed.name).toBe('paper-review');
    expect(parsed.description).toContain('Systematic paper reading workflow');
    expect(parsed.hasShellWarning).toBe(true);
    expect(parsed.prompt).toContain('请先阅读摘要与结论');

    expect(
      normalizeSkillFetchUrl('https://github.com/acme/skills/blob/main/paper/SKILL.md'),
    ).toBe('https://raw.githubusercontent.com/acme/skills/main/paper/SKILL.md');
    expect(() => normalizeSkillFetchUrl('javascript:alert(1)')).toThrow();
    expect(() => normalizeSkillFetchUrl('file:///etc/passwd')).toThrow();

    const exported = exportSkillToMarkdown({
      id: 'sk1',
      name: '导出测试',
      description: '测试标准 SKILL.md 往返',
      prompt: '请总结当前页面重点',
      category: 'custom',
      icon: 'Sparkles',
      showInSelectionBar: false,
      showInContextMenu: true,
      showInSlashMenu: true,
      createdAt: Date.now(),
    });
    const reParsed = parseSkillPackage(exported);
    expect(reParsed.name).toBe('导出测试');
    expect(reParsed.description).toBe('测试标准 SKILL.md 往返');
    expect(reParsed.prompt).toBe('请总结当前页面重点');
    expect(CURATED_SKILL_CATALOG.length).toBeGreaterThanOrEqual(8);
  });

  it('computes scheduled task next triggers, labels, and silent HTML extraction', () => {
    const baseNow = new Date(2026, 11, 27, 8, 0, 0).getTime(); // Sunday 08:00 local
    const dailyNext = computeNextRunAt(
      {
        id: 't1',
        name: '早报',
        enabled: true,
        urls: [],
        prompt: '总结',
        mode: 'fetch_summary',
        scheduleType: 'daily',
        timeOfDay: '09:30',
        notifyOnComplete: true,
        createdAt: baseNow,
      },
      baseNow,
    );
    expect(dailyNext).toBe(new Date(2026, 11, 27, 9, 30, 0).getTime());

    const intervalNext = computeNextRunAt(
      {
        id: 't2',
        name: '巡检',
        enabled: true,
        urls: [],
        prompt: '检查',
        mode: 'fetch_summary',
        scheduleType: 'interval',
        intervalMinutes: 120,
        notifyOnComplete: true,
        createdAt: baseNow,
      },
      baseNow,
    );
    expect(intervalNext).toBe(baseNow + 120 * 60_000);
    expect(
      formatScheduleLabel({
        id: 't2',
        name: '巡检',
        enabled: true,
        urls: [],
        prompt: '检查',
        mode: 'fetch_summary',
        scheduleType: 'interval',
        intervalMinutes: 120,
        notifyOnComplete: true,
        createdAt: baseNow,
      }),
    ).toBe('每 2 小时');

    const extracted = extractTextFromRawHtml(
      '<html><head><title>测试日报 &amp; 速递</title><style>body{color:red}</style></head><body><nav>导航</nav><article><h1>今日热点</h1><p>多模型浏览器助手迎来升级。</p></article><script>alert(1)</script></body></html>',
    );
    expect(extracted.title).toBe('测试日报 & 速递');
    expect(extracted.text).toContain('今日热点');
    expect(extracted.text).toContain('多模型浏览器助手迎来升级');
    expect(extracted.text).not.toContain('alert(1)');
    expect(extracted.text).not.toContain('导航');
  });

  it('hardens Markdown sanitization, preserves $ patterns & code timestamps, and linkifies multiple timestamps', () => {
    // 1. Neutralizes javascript: links and strips global style clickjacking attributes
    const hostile = [
      '[点我](javascript:alert(1))',
      '<div style="position:fixed;inset:0;z-index:999999">overlay</div>',
      '```bash',
      'echo $$ && str.replace(/x/, "$&") # [12:34] log entry',
      '```',
      '视频重点在 [01:10] 和 [02:20] 两处。',
    ].join('\n\n');
    const html = renderMarkdownSafe(hostile);
    expect(html).not.toContain('javascript:');
    expect(html).not.toContain('position:fixed');
    expect(html).toContain('$$ &amp;&amp;');
    expect(html).toContain('$&amp;');
    // Code block log timestamp [12:34] must NOT become a clickable button
    expect(html).not.toContain('data-seek="754"');
    // Both prose timestamps [01:10] (70s) and [02:20] (140s) must become clickable pills
    expect(html).toContain('data-seek="70"');
    expect(html).toContain('data-seek="140"');
  });

  it('sanitizes Windows reserved names, long filenames, query-param URLs, and PDF.js iframes safely', () => {
    expect(sanitizeDownloadFilename('CON.pdf')).toBe('_CON.pdf');
    expect(sanitizeDownloadFilename('第1章绪论...  ')).toBe('第1章绪论');

    // Double-sanitizing a 140-char filename must preserve .pdf extension
    const longTitle = '概率论与数理统计课程讲义详细推导与课后习题解答完整版本_'.repeat(5);
    const picked = pickReadableFilename({
      explicitName: longTitle,
      url: 'https://lms.example.edu/file.php?ver=1.02',
      contentType: 'application/pdf',
    });
    expect(picked.endsWith('.pdf')).toBe(true);
    expect(sanitizeDownloadFilename(picked).endsWith('.pdf')).toBe(true);

    // Numeric suffix like "第2.10" is NOT mistaken for a file extension
    expect(
      pickReadableFilename({
        explicitName: '第2.10',
        url: 'https://lms.example.edu/mod/resource/view.php?id=9',
        contentType: 'application/pdf',
      }),
    ).toBe('第2.10.pdf');

    // Query-param .pdf must not skip wrapper unwrapping; PDF.js iframe ?file= must unwrap
    expect(isLikelyDirectFileUrl('https://lms.edu/viewer.php?file=ch1.pdf')).toBe(false);
    expect(isLikelyDirectFileUrl('https://lms.edu/uploads/ch1.pdf?dl=1')).toBe(true);
    const pdfjsWrapper = '<iframe src="/pdfjs/web/viewer.html?file=%2Fpluginfile.php%2F10%2Fch1.pdf"></iframe>';
    expect(extractDirectFileUrlFromWrapperHtml(pdfjsWrapper, 'https://lms.edu/mod/resource/view.php?id=5')).toBe(
      'https://lms.edu/pluginfile.php/10/ch1.pdf',
    );
  });

  it('prevents generic JSON code blocks in normal Q&A from being hijacked as Agent actions', () => {
    const tutorialReply = [
      '下面是一个前端滚动事件配置的 JSON 示例：',
      '```json',
      '{"type":"scroll","direction":"down","amount":300}',
      '```',
      '你可以把它传给你的组件。',
    ].join('\n');
    expect(extractHybridAgentAction(tutorialReply).action).toBeNull();

    // Malformed prismside_action must not leak raw fence in proseWithoutAction
    const brokenAction = '准备检查页面：\n```prismside_action\n{"type":"click", bad}\n```';
    const brokenRes = extractHybridAgentAction(brokenAction);
    expect(brokenRes.action).toBeNull();
    expect(brokenRes.proseWithoutAction).toBe('准备检查页面：');
  });

  it('merges consecutive Gemini same-role turns, escapes YAML exports, and sanitizes storage state', async () => {
    const sse = makeStream(['data: {"candidates":[{"content":{"parts":[{"text":"OK"}]}}]}\n\n']);
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response(sse, { status: 200 }));
    const geminiProvider: ProviderConfig = {
      ...DEFAULT_PROVIDERS.find((p) => p.id === 'gemini')!,
      apiKey: 'AIza-test',
    };
    await streamChat({
      provider: geminiProvider,
      modelId: 'gemini-2.5-flash',
      messages: [
        { role: 'user', content: 'First' },
        { role: 'user', content: 'Second' },
      ],
      callbacks: { onToken: () => {} },
    });
    const fetchUrl = String(fetchMock.mock.calls[0][0]);
    const fetchHeaders = fetchMock.mock.calls[0][1]?.headers as Record<string, string>;
    expect(fetchUrl).not.toContain('AIza-test');
    expect(fetchHeaders['x-goog-api-key']).toBe('AIza-test');
    const body = JSON.parse(String(fetchMock.mock.calls[0][1]?.body));
    expect(body.contents).toHaveLength(1);
    expect(body.contents[0].parts).toHaveLength(2);

    // YAML export escapes quotes, backslashes, and newlines cleanly
    const yamlExport = exportSkillToMarkdown({
      id: 'sk_esc',
      name: '路径 C:\\test "quoted"\n换行',
      description: 'desc\\1\nline2',
      prompt: 'do work',
      category: 'custom',
      icon: 'Sparkles',
      showInSelectionBar: false,
      showInContextMenu: false,
      showInSlashMenu: true,
      createdAt: Date.now(),
    });
    expect(yamlExport).toContain('name: "路径 C:\\\\test \\"quoted\\" 换行"');
    expect(yamlExport).toContain('description: "desc\\\\1 line2"');

    // Storage preserves intentionally empty skills [] and clears stale isStreaming flags
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, v),
      removeItem: (k: string) => store.delete(k),
    });
    store.set(STORAGE_KEYS.SKILLS, JSON.stringify([]));
    expect(await loadSkills()).toEqual([]);

    store.set(
      STORAGE_KEYS.CONVERSATIONS,
      JSON.stringify([
        {
          id: 'c_stale',
          title: '中断会话',
          createdAt: 1,
          updatedAt: 2,
          messages: [{ id: 'm1', role: 'assistant', content: '部分内容', isStreaming: true, createdAt: 2 }],
        },
      ]),
    );
    const loadedConvs = await loadConversations();
    expect(loadedConvs[0].messages[0].isStreaming).toBe(false);
    vi.unstubAllGlobals();
  });

  it('prevents attribute-breakout injection in renderMarkdownSafe and preserves $$ in renderSkillPrompt & YAML exports', () => {
    // 1. Neither KaTeX restoration nor timestamp linkification may mutate HTML attributes
    const mathBreakout = '<img src="x" alt="$a$ <img src=x onerror=alert(1)>">';
    const mathHtml = renderMarkdownSafe(mathBreakout);
    expect(mathHtml).not.toContain('ps-math-inline');
    expect(mathHtml).not.toContain('onerror=');

    const tsBreakout = '<img src="x" alt="a> [01:25] <style>body{display:none}</style>">';
    const tsHtml = renderMarkdownSafe(tsBreakout);
    expect(tsHtml).not.toContain('ps-ts-pill');

    // 2. renderSkillPrompt preserves $$ and $& in LaTeX / shell selections
    const renderedPrompt = renderSkillPrompt('请分步推导：\n{{selection}}\n来源：{{page_title}}', {
      selection: '$$\\operatorname{Var}(X) = np(1-p)$$ and echo $&',
      pageTitle: '概率论 $$ 笔记',
    });
    expect(renderedPrompt).toContain('$$\\operatorname{Var}(X) = np(1-p)$$');
    expect(renderedPrompt).toContain('echo $&');
    expect(renderedPrompt).toContain('概率论 $$ 笔记');

    // 3. exportConversationToMarkdown escapes backslashes, quotes, and newlines in YAML frontmatter
    const mdOut = exportConversationToMarkdown(
      {
        id: 'c_yaml',
        title: '路径 C:\\notes "A"\nB',
        pageUrl: 'https://example.com/?q="1"',
        pageTitle: '标题\\1\n行2',
        createdAt: 1700000000000,
        updatedAt: 1700000000000,
        messages: [{ id: 'm1', role: 'user', content: 'hi', createdAt: 1700000000000 }],
      },
      { ...DEFAULT_SETTINGS, exportIncludeFrontmatter: true },
    );
    expect(mdOut).toContain('title: "路径 C:\\\\notes \\"A\\"\\nB"');
    expect(mdOut).toContain('source_url: "https://example.com/?q=\\"1\\""');
    expect(mdOut).toContain('source_title: "标题\\\\1\\n行2"');
  });

  it('classifies conversation lifecycles and executes settle-ledger two-stage cleanup with dry-run & anti-regret restore', () => {
    const now = 1_800_000_000_000;
    const day = 86_400_000;
    const hour = 3_600_000;

    expect(DEFAULT_APPEARANCE.contentWidth).toBe('standard');
    expect(DEFAULT_SETTINGS.conversationLedger.enabled).toBe(true);

    const mkMsg = (id: string, role: 'user' | 'assistant', content = 'hi') => ({
      id,
      role,
      content,
      createdAt: now - 10 * day,
    });

    const convPinned = {
      id: 'c_pinned',
      title: '置顶长期资料',
      pinned: true,
      createdAt: now - 60 * day,
      updatedAt: now - 60 * day,
      messages: [mkMsg('u1', 'user'), mkMsg('a1', 'assistant')],
    };
    const convEphemeralOld = {
      id: 'c_ephem_old',
      title: '单词翻译',
      createdAt: now - 5 * day,
      updatedAt: now - 5 * day,
      messages: [mkMsg('u2', 'user'), mkMsg('a2', 'assistant')],
    };
    const convIterativeFresh = {
      id: 'c_iter_fresh',
      title: '概率论多轮推导',
      createdAt: now - 10 * day,
      updatedAt: now - 10 * day,
      messages: [mkMsg('u3', 'user'), mkMsg('a3', 'assistant'), mkMsg('u4', 'user'), mkMsg('a4', 'assistant')],
    };
    const convArchivedReady = {
      id: 'c_arch_ready',
      title: '已归档项目',
      archivedAt: now - 30 * hour,
      createdAt: now - 2 * day,
      updatedAt: now - 2 * day,
      messages: [mkMsg('u5', 'user'), mkMsg('a5', 'assistant'), mkMsg('u6', 'user'), mkMsg('a6', 'assistant')],
    };
    const convActive = {
      id: 'c_active',
      title: '当前正在看的旧对话',
      createdAt: now - 40 * day,
      updatedAt: now - 40 * day,
      messages: [mkMsg('u7', 'user'), mkMsg('a7', 'assistant')],
    };

    expect(classifyConversationLifecycle(convPinned)).toBe('pinned');
    expect(classifyConversationLifecycle(convEphemeralOld)).toBe('ephemeral');
    expect(classifyConversationLifecycle(convIterativeFresh)).toBe('iterative');
    expect(classifyConversationLifecycle(convArchivedReady)).toBe('archived');

    const expiredTrash = {
      id: 'c_trash_expired',
      conversation: { ...convEphemeralOld, id: 'c_trash_expired' },
      lifecycleMode: 'ephemeral' as const,
      reason: 'ephemeral_idle' as const,
      movedAt: now - 10 * day,
      expiresAt: now - 1 * hour,
      batchId: 'b_old',
      estimatedBytes: 1024,
    };

    // Dry-run plans accurately without mutating state
    const dryRes = executeConversationSweep(
      [convPinned, convEphemeralOld, convIterativeFresh, convArchivedReady, convActive],
      [expiredTrash],
      DEFAULT_CONVERSATION_LEDGER_STATS,
      { ...DEFAULT_CONVERSATION_LEDGER, dryRun: true },
      { now, activeConvId: 'c_active' },
    );
    expect(dryRes.applied).toBe(false);
    expect(dryRes.plan.toMove.map((m) => m.conversation.id).sort()).toEqual(['c_arch_ready', 'c_ephem_old']);
    expect(dryRes.plan.toPurge.map((p) => p.id)).toEqual(['c_trash_expired']);
    expect(dryRes.plan.pinnedProtectedCount).toBe(1);
    expect(dryRes.plan.activeSkippedId).toBe('c_active');
    expect(dryRes.nextConversations).toHaveLength(5);

    // Live execution soft-moves expired chats to recycle bin and purges expired trash
    const execRes = executeConversationSweep(
      [convPinned, convEphemeralOld, convIterativeFresh, convArchivedReady, convActive],
      [expiredTrash],
      DEFAULT_CONVERSATION_LEDGER_STATS,
      DEFAULT_CONVERSATION_LEDGER,
      { now, activeConvId: 'c_active' },
    );
    expect(execRes.applied).toBe(true);
    expect(execRes.nextConversations.map((c) => c.id).sort()).toEqual([
      'c_active',
      'c_iter_fresh',
      'c_pinned',
    ]);
    expect(execRes.nextTrash.map((t) => t.id).sort()).toEqual(['c_arch_ready', 'c_ephem_old']);
    expect(execRes.nextStats.totalMoved).toBe(2);
    expect(execRes.nextStats.totalPurged).toBe(1);
    expect(execRes.nextStats.reclaimedBytes).toBe(1024);

    // Anti-regret restore puts chat back AND shields it from re-cleanup for 30 days
    const restored = restoreConversationFromTrash(
      'c_ephem_old',
      execRes.nextConversations,
      execRes.nextTrash,
      execRes.nextStats,
      DEFAULT_CONVERSATION_LEDGER,
      now,
    );
    expect(restored.restored?.id).toBe('c_ephem_old');
    expect(restored.nextStats.totalRestored).toBe(1);
    const laterPlan = planConversationSweep(
      restored.nextConversations,
      restored.nextTrash,
      DEFAULT_CONVERSATION_LEDGER,
      { now: now + 10 * day },
    );
    expect(laterPlan.toMove.some((m) => m.conversation.id === 'c_ephem_old')).toBe(false);
    expect(laterPlan.restoreProtectedCount).toBe(1);

    // Manual delete soft-moves into trash cleanly
    const manualTrash = moveConversationToTrash(convIterativeFresh, [], DEFAULT_CONVERSATION_LEDGER, now);
    expect(manualTrash[0].reason).toBe('manual_delete');
    expect(manualTrash[0].expiresAt).toBe(now + DEFAULT_CONVERSATION_LEDGER.trashRetentionDays * day);
  });
});

import type { PromptSkill } from './types';

export const DEFAULT_SKILLS: PromptSkill[] = [
  {
    id: 'skill_summarize',
    name: '总结本页',
    description: '提炼当前网页核心观点、关键论据与结构化结论',
    prompt:
      '请阅读当前网页内容，用简洁清晰的中文输出结构化总结：\n1. **一句话核心**：概括全文主旨\n2. **核心要点**（3-6条）：提炼关键事实、数据与观点\n3. **值得关注 / 延伸思考**：指出关键细节或待核实信息\n\n如果原文有明确结论或行动建议，请在最后单独列出。',
    category: 'builtin',
    icon: 'FileText',
    showInSelectionBar: false,
    showInContextMenu: true,
    showInSlashMenu: true,
    createdAt: 1700000000001,
  },
  {
    id: 'skill_summarize_video',
    name: '视频总结与时间轴',
    description: '自动读取 B站 / YouTube / 网页视频字幕，输出核心结论与可点击时间轴大纲',
    prompt:
      '请根据当前视频的字幕文稿与页面信息，输出结构清晰的视频总结：\n1. **一句话核心**：用 1-2 句话概括视频主旨与核心价值\n2. **分段时间轴要点**：按内容推进拆分为 4-8 个章节，每条开头必须带上精确的 `[MM:SS]` 时间戳（例如 `[01:25] 核心论点…`），方便点击直达视频画面\n3. **关键干货 / 结论清单**：提炼值得记录的方法、数据或观点\n\n如果当前视频没有字幕轨，请诚实说明仅基于标题/简介/页面文字做的概括。',
    category: 'builtin',
    icon: 'PlayCircle',
    showInSelectionBar: false,
    showInContextMenu: true,
    showInSlashMenu: true,
    createdAt: 1700000000002,
  },
  {
    id: 'skill_solve_problem',
    name: '分步解答与公式推导',
    description: '识别当前页面或选区中的数理/专业问题，输出严谨推导与 LaTeX 结论',
    prompt:
      '请仔细阅读当前页面或选中内容中的问题，给出严谨清晰的分步解答：\n1. 明确已知条件与核心概念\n2. 逐步写出推导过程（使用规范 LaTeX 公式 `$...$` 与 `$$...$$`）\n3. 使用 `\\boxed{...}` 突出最终结论，并用通俗语言补充直觉理解与易错点。\n\n{{selection}}',
    category: 'builtin',
    icon: 'Sigma',
    showInSelectionBar: true,
    showInContextMenu: true,
    showInSlashMenu: true,
    createdAt: 1700000000002,
  },
  {
    id: 'skill_translate',
    name: '划词翻译',
    description: '结合网页上下文进行地道自然的中英/多语互译',
    prompt:
      '请结合当前网页语境，将以下内容翻译为地道、流畅的中文（如果原文已经是中文，则翻译为自然专业的英文）。专有名词可保留原文并附简要注释，只输出高质量译文及必要术语说明：\n\n{{selection}}',
    category: 'builtin',
    icon: 'Languages',
    showInSelectionBar: true,
    showInContextMenu: true,
    showInSlashMenu: true,
    createdAt: 1700000000003,
  },
  {
    id: 'skill_explain',
    name: '深度释义',
    description: '结合当前页面主题解释概念、术语、长难句或背景',
    prompt:
      '请结合当前网页的主题与上下文，清晰易懂地解释下面这段文字（包括关键术语含义、隐含背景和它在上下文中的作用）：\n\n{{selection}}',
    category: 'builtin',
    icon: 'BookOpen',
    showInSelectionBar: true,
    showInContextMenu: true,
    showInSlashMenu: true,
    createdAt: 1700000000004,
  },
  {
    id: 'skill_outline',
    name: '结构化大纲',
    description: '把长文或文档拆解为层级清晰的阅读大纲',
    prompt:
      '请把当前网页整理成一份层次分明的 Markdown 结构化阅读大纲（使用二级/三级标题与项目符号），保留重要数字、时间点与结论。',
    category: 'builtin',
    icon: 'ListTree',
    showInSelectionBar: false,
    showInContextMenu: true,
    showInSlashMenu: true,
    createdAt: 1700000000005,
  },
  {
    id: 'skill_extract_table',
    name: '提取数据表格',
    description: '从杂乱网页中抽取结构化信息并整理为 Markdown 表格',
    prompt:
      '请从当前网页中提取所有关键结构化信息（如参数对比、价格、时间表、名单、指标或核心条目），整理成清晰、可直接复制使用的 Markdown 表格，并补充简短说明。',
    category: 'builtin',
    icon: 'Table',
    showInSelectionBar: false,
    showInContextMenu: false,
    showInSlashMenu: true,
    createdAt: 1700000000006,
  },
  {
    id: 'skill_code_explain',
    name: '代码解读',
    description: '逐段拆解代码逻辑、复杂度与潜在问题',
    prompt:
      '请分析以下代码的核心意图、执行流程、关键 API、时间/空间复杂度以及可能存在的边界问题或优化建议：\n\n```\n{{selection}}\n```',
    category: 'builtin',
    icon: 'Code2',
    showInSelectionBar: true,
    showInContextMenu: true,
    showInSlashMenu: true,
    createdAt: 1700000000007,
  },
  {
    id: 'skill_polish',
    name: '润色改写',
    description: '提升文字表达的清晰度、专业度与流畅度',
    prompt:
      '请在不改变原意的前提下润色以下文字，提供「精炼版」与「专业表达版」两个改写版本，并简述主要修改点：\n\n{{selection}}',
    category: 'builtin',
    icon: 'Wand2',
    showInSelectionBar: true,
    showInContextMenu: true,
    showInSlashMenu: true,
    createdAt: 1700000000008,
  },
  {
    id: 'skill_agent_all_tabs',
    name: 'Agent：跨标签页汇总对比',
    description: '自动读取浏览器中已打开的所有相关标签页，整理异同点与对比表',
    prompt:
      '请先查看当前浏览器中打开的所有标签页（list_tabs），挑选与主题相关的主要标签页使用 read_tab 读取内容，最后输出一份结构化的跨页面对比总结与核心表格。',
    category: 'agent',
    icon: 'Layers',
    showInSelectionBar: false,
    showInContextMenu: false,
    showInSlashMenu: true,
    isAgentSkill: true,
    createdAt: 1700000000009,
  },
  {
    id: 'skill_agent_collect',
    name: 'Agent：提炼并高亮页面重点',
    description: '扫描页面链接与关键内容，并在原网页中直接高亮定位核心段落',
    prompt:
      '使用网页 Agent 提取当前页面的核心链接列表与重点信息，挑出最关键的核心句子在页面中执行 highlight_text 高亮定位，并输出分类 Markdown 资料清单。',
    category: 'agent',
    icon: 'Bot',
    showInSelectionBar: false,
    showInContextMenu: false,
    showInSlashMenu: true,
    isAgentSkill: true,
    createdAt: 1700000000010,
  },
  {
    id: 'skill_agent_fill_survey',
    name: 'Agent：问卷与表单辅助填写',
    description: '按你的真实偏好与背景信息，自动勾选问卷选项、填写开放题并在提交前留给你核对',
    prompt:
      '请先观察当前网页的问卷或表单题目及所有可交互选项（必要时调用 inspect_page 与 scroll）。根据我告诉你的个人偏好、背景或填写方向，逐项帮助勾选单选/多选、选择下拉框并填写开放题输入框。所有题目填完后请停止，不要自动点击最终「提交」按钮，并在回复中列出已填写的选项清单方便我核对后亲自提交。',
    category: 'agent',
    icon: 'Bot',
    showInSelectionBar: false,
    showInContextMenu: false,
    showInSlashMenu: true,
    isAgentSkill: true,
    createdAt: 1700000000011,
  },
];

export function renderSkillPrompt(
  template: string,
  vars: {
    selection?: string;
    pageTitle?: string;
    pageUrl?: string;
  },
): string {
  let result = template;
  // Use callback replacers so $$, $&, $`, $' in selected LaTeX / shell code are preserved verbatim
  result = result.replace(/\{\{\s*selection\s*\}\}/gi, () => vars.selection || '');
  result = result.replace(/\{\{\s*page_title\s*\}\}/gi, () => vars.pageTitle || '');
  result = result.replace(/\{\{\s*page_url\s*\}\}/gi, () => vars.pageUrl || '');
  return result.trim();
}

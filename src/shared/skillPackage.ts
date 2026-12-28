import type { PromptSkill } from './types';

export interface ParsedSkillDraft {
  name: string;
  description: string;
  prompt: string;
  isAgentSkill: boolean;
  hasShellWarning: boolean;
  sourceLabel?: string;
}

export interface CuratedSkillEntry {
  id: string;
  name: string;
  tag: string;
  description: string;
  prompt: string;
  isAgentSkill?: boolean;
  showInSelectionBar?: boolean;
  showInContextMenu?: boolean;
}

const SHELL_COMMAND_PATTERN =
  /(```(?:bash|sh|shell|powershell|pwsh|zsh|cmd)|(?:^|[\s`'"(])(?:npm|pnpm|yarn|pip|python3?|bash|pwsh|curl|wget|git\s+(?:clone|push|commit)|chmod|sudo|rm\s+-rf)\b)/im;

const AGENT_ACTION_PATTERN =
  /(prismside_action|list_tabs|read_tab|inspect_page|highlight_text|跨标签页|自动点击|自动填写|打开网页并)/i;

/**
 * Normalizes GitHub / Gitee blob URLs to direct raw text URLs and validates safe HTTP(S) schemes.
 */
export function normalizeSkillFetchUrl(rawInput: string): string {
  const trimmed = rawInput.trim();
  if (!trimmed) throw new Error('请输入有效的 Skill 文件链接');

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('链接格式不正确，请输入完整的 https:// 地址');
  }

  const isLocalHttp =
    parsed.protocol === 'http:' &&
    (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1');

  if (parsed.protocol !== 'https:' && !isLocalHttp) {
    throw new Error('出于安全限制，仅允许从 https://（或本机 localhost）拉取 Skill');
  }

  // Auto-convert GitHub web blob URL -> raw.githubusercontent.com
  if (parsed.hostname === 'github.com') {
    const parts = parsed.pathname.split('/').filter(Boolean);
    if (parts.length >= 5 && parts[2] === 'blob') {
      const [owner, repo, , branch, ...rest] = parts;
      return `https://raw.githubusercontent.com/${owner}/${repo}/${branch}/${rest.join('/')}`;
    }
  }

  return parsed.toString();
}

function unquoteYaml(val: string): string {
  const s = val.trim();
  if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
    return s.slice(1, -1).trim();
  }
  return s;
}

/**
 * Parses a standard SKILL.md (YAML frontmatter + Markdown body), plain Markdown, or JSON skill package.
 */
export function parseSkillPackage(rawText: string, sourceLabel?: string): ParsedSkillDraft {
  const content = rawText.replace(/^\uFEFF/, '').trim();
  if (!content) {
    throw new Error('Skill 内容为空');
  }

  // 1. JSON skill format
  if (content.startsWith('{')) {
    try {
      const obj = JSON.parse(content) as Record<string, unknown>;
      const prompt = String(obj.prompt || obj.instructions || obj.content || '').trim();
      const name = String(obj.name || obj.title || sourceLabel || '导入技能').trim();
      const description = String(obj.description || '').trim();
      if (!prompt) throw new Error('JSON 技能中缺少 prompt 或 instructions 字段');
      return {
        name: name.slice(0, 40),
        description: description.slice(0, 140) || '从外部 JSON 技能包导入',
        prompt,
        isAgentSkill: Boolean(obj.isAgentSkill || obj.agent || AGENT_ACTION_PATTERN.test(prompt)),
        hasShellWarning: SHELL_COMMAND_PATTERN.test(prompt),
        sourceLabel,
      };
    } catch (err) {
      if (err instanceof Error && err.message.includes('JSON 技能')) throw err;
      throw new Error('无法解析 JSON 技能文件，请检查语法');
    }
  }

  // 2. Standard SKILL.md with YAML frontmatter
  let name = '';
  let description = '';
  let body = content;
  let explicitAgent = false;

  const fmMatch = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(content);
  if (fmMatch) {
    const yamlBlock = fmMatch[1];
    body = fmMatch[2].trim();

    const lines = yamlBlock.split(/\r?\n/);
    let currentField: 'name' | 'description' | null = null;
    const descLines: string[] = [];

    for (const line of lines) {
      const keyMatch = /^([a-zA-Z0-9_-]+)\s*:\s*(.*)$/.exec(line);
      if (keyMatch) {
        const key = keyMatch[1].toLowerCase();
        const val = keyMatch[2].trim();
        currentField = null;

        if (key === 'name' || key === 'title') {
          name = unquoteYaml(val);
        } else if (key === 'description') {
          if (val === '>' || val === '>-' || val === '|' || val === '|-') {
            currentField = 'description';
          } else {
            description = unquoteYaml(val);
          }
        } else if (key === 'agent' || key === 'isagentskill') {
          explicitAgent = val.toLowerCase() === 'true';
        }
      } else if (currentField === 'description' && /^\s+/.test(line)) {
        descLines.push(line.trim());
      }
    }

    if (!description && descLines.length > 0) {
      description = descLines.join(' ').trim();
    }
  }

  // 3. Fallback title extraction from first Markdown heading or filename
  if (!name) {
    const headingMatch = /^#\s+(.+)$/m.exec(body);
    if (headingMatch) {
      name = headingMatch[1].trim();
    } else if (sourceLabel) {
      name = sourceLabel.replace(/\.(md|markdown|json|txt)$/i, '').replace(/[-_]+/g, ' ').trim();
    } else {
      name = '导入的 Skill';
    }
  }

  if (!description) {
    const firstPara = body
      .split(/\r?\n\r?\n/)
      .map((p) => p.replace(/^#+\s*/, '').replace(/\s+/g, ' ').trim())
      .find((p) => p.length > 8 && !p.startsWith('```'));
    description = (firstPara || '从外部 SKILL.md 导入的自定义技能').slice(0, 120);
  }

  if (!body) {
    throw new Error('Skill 正文指令为空');
  }

  return {
    name: name.slice(0, 40),
    description: description.slice(0, 140),
    prompt: body,
    isAgentSkill: explicitAgent || AGENT_ACTION_PATTERN.test(body),
    hasShellWarning: SHELL_COMMAND_PATTERN.test(body),
    sourceLabel,
  };
}

/**
 * Exports a single PrismSide skill into portable standard SKILL.md format.
 */
function escapeYamlDoubleQuoted(s: string): string {
  return s
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/\r?\n/g, ' ');
}

export function exportSkillToMarkdown(skill: PromptSkill): string {
  const safeName = escapeYamlDoubleQuoted(skill.name);
  const safeDesc = escapeYamlDoubleQuoted(skill.description || '');
  const lines = [
    '---',
    `name: "${safeName}"`,
    `description: "${safeDesc}"`,
    `category: "${skill.category}"`,
    ...(skill.isAgentSkill ? ['agent: true'] : []),
    '---',
    '',
    skill.prompt.trim(),
    '',
  ];
  return lines.join('\n');
}

export const CURATED_SKILL_CATALOG: CuratedSkillEntry[] = [
  {
    id: 'market_paper_deep_read',
    name: '学术论文精读',
    tag: '学习研究',
    description: '按研究痛点、核心创新、实验证据、局限性与可复现细节系统拆解当前论文页',
    prompt:
      '请作为资深同行评审专家精读当前网页中的论文或技术文章，用清晰中文按以下结构输出：\n1. **一句话定位**：解决了什么具体问题，核心方法是什么？\n2. **核心创新点**（3-5 条，带关键公式或机制解释）\n3. **关键实验与数据支撑**：整理主要指标对比表（Markdown 表格）\n4. **局限性与值得怀疑的地方**：假设条件、边界情况或未解决的缺口\n5. **延伸阅读 / 行动建议**。',
    showInContextMenu: true,
  },
  {
    id: 'market_english_email',
    name: '英文邮件起草与回复',
    tag: '职场写作',
    description: '将选中的中文要点或外文来信快速转化为自然得体的商务 / 学术英文邮件',
    prompt:
      '请根据以下内容（或当前网页中的来信上下文），起草自然地道、礼貌专业的英文邮件回复。请同时提供：\n1. **Concise Version（简洁高效版）**\n2. **Formal Version（正式礼貌版）**\n并附 2-3 条中文措辞亮点说明。\n\n{{selection}}',
    showInSelectionBar: true,
    showInContextMenu: true,
  },
  {
    id: 'market_contract_risk',
    name: '协议与条款排雷',
    tag: '生活避坑',
    description: '快速扫描用户协议、订阅条款或合同页，标出自动续费、违约金与免责陷阱',
    prompt:
      '请仔细审查当前网页中的协议、合同或服务条款，站在保护用户权益的立场逐项排雷：\n1. **高风险条款**（自动续费、高额违约金、单方解约、隐私共享、免责声明）\n2. **费用与退改关键细则**（时间节点与条件）\n3. **需要特别注意或协商修改的条目清单**\n请引用原文关键句说明依据，不要编造原文不存在的条款。',
    showInContextMenu: true,
  },
  {
    id: 'market_feynman_tutor',
    name: '费曼通俗讲解',
    tag: '学习研究',
    description: '把难懂的术语、段落或公式用生活化比喻、核心直觉和 3 道自测题讲透',
    prompt:
      '请用**费曼学习法**讲解下面这段内容（或当前页面核心概念）：\n1. **一句话白话本质**：假设讲给外行朋友听，不用堆砌术语\n2. **生活类比**：给出 1 个直观贴切的日常类比\n3. **拆解核心逻辑**：把关键环节串成清晰因果链\n4. **3 道小自测题**（附折叠/简短答案）检验我是否真懂。\n\n{{selection}}',
    showInSelectionBar: true,
    showInContextMenu: true,
  },
  {
    id: 'market_github_pr_review',
    name: '代码与 PR 深度审查',
    tag: '开发提效',
    description: '审查当前代码页或 PR 改动，按严重程度找出逻辑漏洞、边界问题与性能隐患',
    prompt:
      '请审查当前页面或选中的代码 / Pull Request，按以下优先级给出具体、可落地的建议：\n1. **高优缺陷**（潜在 Bug、竞态条件、空值/越界、安全隐患）\n2. **性能与可维护性建议**\n3. **最小修改示例**（给出清晰的代码片段对比）。\n\n{{selection}}',
    showInSelectionBar: true,
    showInContextMenu: true,
  },
  {
    id: 'market_finance_brief',
    name: '财报与研报核心表格',
    tag: '数据洞察',
    description: '从长篇财报、新闻或行业研报中抽取关键指标与同比变化，输出可复制进 Excel 的表格',
    prompt:
      '请提取当前网页中涉及的所有核心财务/业务数据（如营收、利润、同比/环比增速、市场份额、预测指引、核心风险），整理成：\n1. **核心指标一览表**（规范 Markdown 表格，便于一键复制进 Excel）\n2. **超预期亮点与隐忧**（各 2-4 条）\n3. **核心结论**。',
    showInContextMenu: true,
  },
  {
    id: 'market_reading_cards',
    name: '知识卡片（Obsidian / 飞书）',
    tag: '笔记沉淀',
    description: '将当前文章或视频整理为带标签、金句与行动项的结构化双链笔记卡片',
    prompt:
      '请把当前网页或视频字幕整理成一张高质量知识卡片（Markdown 格式，适合直接存入 Obsidian / Notion / 飞书）：\n- **主题与 3-5 个标签**（`#标签`）\n- **核心观点**（不超过 5 条精炼洞见）\n- **值得摘录的原句 / 数据**\n- **可执行行动项**（读完能立刻用上的 1-3 件事）。',
    showInContextMenu: true,
  },
  {
    id: 'market_shop_compare',
    name: 'Agent：跨页商品理性比价',
    tag: 'Agent 自动化',
    description: '自动读取浏览器里打开的多个商品页，去除营销水分后整理真实规格与到手价对比表',
    prompt:
      '请使用 list_tabs 查看浏览器中打开的商品详情标签页，并用 read_tab 依次读取它们的核心参数、价格、优惠条件与优缺点。最后剔除夸张营销词，输出一张清晰的参数与到手价 Markdown 对比表，并给出不同预算/需求下的理性选购建议。',
    isAgentSkill: true,
    showInContextMenu: false,
  },
];

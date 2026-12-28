/**
 * Lifecycle-aware conversation auto-cleanup engine inspired by `settle-ledger`:
 * - Zero-token, fact-based classification (pinned / archived / iterative / ephemeral)
 * - Two-stage safe retention: soft-move to recycle bin first, silent permanent purge after retention
 * - Dry-run planner for previewing exact cleanup candidates before mutating anything
 * - Anti-regret rollback shield: restoring a trashed conversation automatically protects it for N days
 */
import type {
  Conversation,
  ConversationLedgerConfig,
  ConversationLedgerStats,
  ConversationLifecycleMode,
  ConversationTrashEntry,
} from './types';

const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;

export const DEFAULT_CONVERSATION_LEDGER: ConversationLedgerConfig = {
  enabled: true,
  dryRun: false,
  ephemeralIdleDays: 3,
  iterativeIdleDays: 30,
  archiveGraceHours: 24,
  trashRetentionDays: 7,
  restoreProtectionDays: 30,
};

export const DEFAULT_CONVERSATION_LEDGER_STATS: ConversationLedgerStats = {
  totalMoved: 0,
  totalPurged: 0,
  totalRestored: 0,
  reclaimedBytes: 0,
  lastBatchMoved: 0,
  lastBatchPurged: 0,
};

export function sanitizeLedgerConfig(
  raw?: Partial<ConversationLedgerConfig> | null,
): ConversationLedgerConfig {
  const num = (v: unknown, fallback: number, min: number, max: number) =>
    typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, Math.round(v))) : fallback;

  return {
    enabled: typeof raw?.enabled === 'boolean' ? raw.enabled : DEFAULT_CONVERSATION_LEDGER.enabled,
    dryRun: typeof raw?.dryRun === 'boolean' ? raw.dryRun : DEFAULT_CONVERSATION_LEDGER.dryRun,
    ephemeralIdleDays: num(raw?.ephemeralIdleDays, DEFAULT_CONVERSATION_LEDGER.ephemeralIdleDays, 1, 90),
    iterativeIdleDays: num(raw?.iterativeIdleDays, DEFAULT_CONVERSATION_LEDGER.iterativeIdleDays, 0, 365),
    archiveGraceHours: num(raw?.archiveGraceHours, DEFAULT_CONVERSATION_LEDGER.archiveGraceHours, 1, 168),
    trashRetentionDays: num(raw?.trashRetentionDays, DEFAULT_CONVERSATION_LEDGER.trashRetentionDays, 1, 90),
    restoreProtectionDays: num(
      raw?.restoreProtectionDays,
      DEFAULT_CONVERSATION_LEDGER.restoreProtectionDays,
      7,
      180,
    ),
  };
}

export function estimateConversationBytes(conv: Conversation): number {
  try {
    return new TextEncoder().encode(JSON.stringify(conv)).length;
  } catch {
    return JSON.stringify(conv).length * 2;
  }
}

export function formatBytesBrief(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

/**
 * Fact-driven 0-token lifecycle classifier:
 * 1. Pinned -> permanent shield
 * 2. Archived -> explicit user sign-off, enters short grace buffer
 * 3. Iterative -> multi-turn discussion (>= 2 user turns, >= 4 messages, or spans >= 15 min)
 * 4. Ephemeral -> one-shot quick Q&A, translation, summary, or scheduled digest
 */
export function classifyConversationLifecycle(conv: Conversation): ConversationLifecycleMode {
  if (conv.pinned) return 'pinned';
  if (typeof conv.archivedAt === 'number' && Number.isFinite(conv.archivedAt)) {
    return 'archived';
  }
  const userTurns = conv.messages.filter((m) => m.role === 'user').length;
  const spanMs = Math.max(0, (conv.updatedAt || 0) - (conv.createdAt || 0));
  const isScheduledDigest = conv.title.startsWith('[定时]');
  if (!isScheduledDigest && (userTurns >= 2 || conv.messages.length >= 4 || spanMs >= 15 * 60_000)) {
    return 'iterative';
  }
  return 'ephemeral';
}

export function getLifecycleLabel(mode: ConversationLifecycleMode): string {
  switch (mode) {
    case 'pinned':
      return '置顶保护';
    case 'archived':
      return '已归档';
    case 'iterative':
      return '多轮深聊';
    case 'ephemeral':
      return '一次性快查';
  }
}

export function getTrashReasonLabel(reason: ConversationTrashEntry['reason']): string {
  switch (reason) {
    case 'ephemeral_idle':
      return '快查到期';
    case 'iterative_idle':
      return '深聊到期';
    case 'archived_grace':
      return '归档到期';
    case 'manual_delete':
      return '手动移入';
  }
}

export interface SweepMoveCandidate {
  conversation: Conversation;
  lifecycleMode: ConversationLifecycleMode;
  reason: 'ephemeral_idle' | 'iterative_idle' | 'archived_grace';
  idleHours: number;
  estimatedBytes: number;
}

export interface ConversationSweepPlan {
  evaluatedAt: number;
  toMove: SweepMoveCandidate[];
  toPurge: ConversationTrashEntry[];
  pinnedProtectedCount: number;
  restoreProtectedCount: number;
  activeSkippedId?: string;
}

export function planConversationSweep(
  conversations: Conversation[],
  trash: ConversationTrashEntry[],
  config: ConversationLedgerConfig,
  opts?: { now?: number; activeConvId?: string | null },
): ConversationSweepPlan {
  const now = opts?.now ?? Date.now();
  const activeConvId = opts?.activeConvId ?? null;
  const toMove: SweepMoveCandidate[] = [];
  let pinnedProtectedCount = 0;
  let restoreProtectedCount = 0;
  let activeSkippedId: string | undefined;

  for (const conv of conversations) {
    // Gate 1: Never touch the currently open conversation
    if (activeConvId && conv.id === activeConvId) {
      activeSkippedId = conv.id;
      continue;
    }
    // Gate 2: Never touch an actively streaming conversation
    if (conv.messages.some((m) => m.isStreaming)) {
      continue;
    }

    const mode = classifyConversationLifecycle(conv);
    // Gate 3: Pinned conversations have permanent protection
    if (mode === 'pinned') {
      pinnedProtectedCount++;
      continue;
    }
    // Gate 4: Anti-regret rollback shield protects recently restored chats (unless explicitly re-archived)
    if (
      mode !== 'archived' &&
      typeof conv.restoreProtectedUntil === 'number' &&
      now < conv.restoreProtectedUntil
    ) {
      restoreProtectedCount++;
      continue;
    }

    if (mode === 'archived' && typeof conv.archivedAt === 'number') {
      const elapsedMs = now - conv.archivedAt;
      if (elapsedMs >= config.archiveGraceHours * HOUR_MS) {
        toMove.push({
          conversation: conv,
          lifecycleMode: mode,
          reason: 'archived_grace',
          idleHours: Math.floor(elapsedMs / HOUR_MS),
          estimatedBytes: estimateConversationBytes(conv),
        });
      }
      continue;
    }

    const idleMs = now - (conv.updatedAt || conv.createdAt || now);
    if (mode === 'ephemeral' && idleMs >= config.ephemeralIdleDays * DAY_MS) {
      toMove.push({
        conversation: conv,
        lifecycleMode: mode,
        reason: 'ephemeral_idle',
        idleHours: Math.floor(idleMs / HOUR_MS),
        estimatedBytes: estimateConversationBytes(conv),
      });
    } else if (
      mode === 'iterative' &&
      config.iterativeIdleDays > 0 &&
      idleMs >= config.iterativeIdleDays * DAY_MS
    ) {
      toMove.push({
        conversation: conv,
        lifecycleMode: mode,
        reason: 'iterative_idle',
        idleHours: Math.floor(idleMs / HOUR_MS),
        estimatedBytes: estimateConversationBytes(conv),
      });
    }
  }

  // Stage 2: Expired recycle-bin entries ready for silent permanent purge
  const toPurge = trash.filter((entry) => now >= entry.expiresAt);

  return {
    evaluatedAt: now,
    toMove,
    toPurge,
    pinnedProtectedCount,
    restoreProtectedCount,
    activeSkippedId,
  };
}

export interface SweepExecutionResult {
  plan: ConversationSweepPlan;
  applied: boolean;
  nextConversations: Conversation[];
  nextTrash: ConversationTrashEntry[];
  nextStats: ConversationLedgerStats;
}

export function executeConversationSweep(
  conversations: Conversation[],
  trash: ConversationTrashEntry[],
  stats: ConversationLedgerStats,
  config: ConversationLedgerConfig,
  opts?: { now?: number; activeConvId?: string | null; forceApply?: boolean },
): SweepExecutionResult {
  const now = opts?.now ?? Date.now();
  const plan = planConversationSweep(conversations, trash, config, {
    now,
    activeConvId: opts?.activeConvId,
  });

  if ((!config.enabled || config.dryRun) && !opts?.forceApply) {
    return {
      plan,
      applied: false,
      nextConversations: conversations,
      nextTrash: trash,
      nextStats: stats,
    };
  }

  if (plan.toMove.length === 0 && plan.toPurge.length === 0) {
    return {
      plan,
      applied: true,
      nextConversations: conversations,
      nextTrash: trash,
      nextStats: {
        ...stats,
        lastSweepAt: now,
        lastBatchMoved: 0,
        lastBatchPurged: 0,
      },
    };
  }

  const moveIds = new Set(plan.toMove.map((m) => m.conversation.id));
  const purgeIds = new Set(plan.toPurge.map((p) => p.id));
  const batchId = `batch_${now.toString(36)}`;
  const retentionMs = config.trashRetentionDays * DAY_MS;

  const newlyTrashed: ConversationTrashEntry[] = plan.toMove.map((m) => ({
    id: m.conversation.id,
    conversation: m.conversation,
    lifecycleMode: m.lifecycleMode,
    reason: m.reason,
    movedAt: now,
    expiresAt: now + retentionMs,
    batchId,
    estimatedBytes: m.estimatedBytes,
  }));

  const remainingTrash = trash.filter((t) => !purgeIds.has(t.id) && !moveIds.has(t.id));
  const nextTrash = [...newlyTrashed, ...remainingTrash].slice(0, 120);
  const nextConversations = conversations.filter((c) => !moveIds.has(c.id));

  const purgedBytes = plan.toPurge.reduce((sum, e) => sum + (e.estimatedBytes || 0), 0);

  return {
    plan,
    applied: true,
    nextConversations,
    nextTrash,
    nextStats: {
      totalMoved: stats.totalMoved + plan.toMove.length,
      totalPurged: stats.totalPurged + plan.toPurge.length,
      totalRestored: stats.totalRestored,
      reclaimedBytes: stats.reclaimedBytes + purgedBytes,
      lastSweepAt: now,
      lastBatchMoved: plan.toMove.length,
      lastBatchPurged: plan.toPurge.length,
    },
  };
}

/**
 * Soft-move a single conversation into the recycle bin (used on manual delete so accidents are recoverable).
 */
export function moveConversationToTrash(
  conv: Conversation,
  trash: ConversationTrashEntry[],
  config: ConversationLedgerConfig,
  now = Date.now(),
): ConversationTrashEntry[] {
  const entry: ConversationTrashEntry = {
    id: conv.id,
    conversation: conv,
    lifecycleMode: classifyConversationLifecycle(conv),
    reason: 'manual_delete',
    movedAt: now,
    expiresAt: now + config.trashRetentionDays * DAY_MS,
    batchId: `manual_${now.toString(36)}`,
    estimatedBytes: estimateConversationBytes(conv),
  };
  return [entry, ...trash.filter((t) => t.id !== conv.id)].slice(0, 120);
}

/**
 * Restore a trashed conversation and apply anti-regret protection (prevents immediate re-cleanup).
 */
export function restoreConversationFromTrash(
  convId: string,
  conversations: Conversation[],
  trash: ConversationTrashEntry[],
  stats: ConversationLedgerStats,
  config: ConversationLedgerConfig,
  now = Date.now(),
): {
  restored: Conversation | null;
  nextConversations: Conversation[];
  nextTrash: ConversationTrashEntry[];
  nextStats: ConversationLedgerStats;
} {
  const entry = trash.find((t) => t.id === convId);
  if (!entry) {
    return {
      restored: null,
      nextConversations: conversations,
      nextTrash: trash,
      nextStats: stats,
    };
  }
  const restored: Conversation = {
    ...entry.conversation,
    archivedAt: undefined,
    updatedAt: now,
    restoreProtectedUntil: now + config.restoreProtectionDays * DAY_MS,
  };
  const nextConversations = [restored, ...conversations.filter((c) => c.id !== restored.id)];
  const nextTrash = trash.filter((t) => t.id !== convId);
  return {
    restored,
    nextConversations,
    nextTrash,
    nextStats: {
      ...stats,
      totalRestored: stats.totalRestored + 1,
    },
  };
}

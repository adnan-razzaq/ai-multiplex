'use client';

import { useEffect, useState } from 'react';
import { Bot, CheckCircle2, Lock, MessageSquare, Send, Sparkles, Unlock, XCircle } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useMessageReactions } from './message-reactions';
import { cn } from '@/lib/utils';

export interface ParsedDecision {
  topic: string;
  options: string[];
  notes: string[];
}

export const WIDGET_SYNC_EVENT = 'amp-widget-sync';

export function emitWidgetSync(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(WIDGET_SYNC_EVENT));
  }
}

export function isDecisionProposal(content: string): boolean {
  return /^\s*\[Decision Proposal\]/i.test(content);
}

export function parseDecisionProposal(content: string): ParsedDecision {
  const lines = content
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  let topic = 'Team Decision';
  const options: string[] = [];
  const notes: string[] = [];

  for (const line of lines) {
    if (/^\[Decision Proposal\]/i.test(line)) {
      const rest = line.replace(/^\[Decision Proposal\]\s*/i, '').replace(/^Topic:\s*/i, '').trim();
      if (rest) topic = rest;
      continue;
    }
    if (/^Topic:\s*/i.test(line)) {
      const rest = line.replace(/^Topic:\s*/i, '').trim();
      if (rest) topic = rest;
      continue;
    }
    if (/^Options:\s*$/i.test(line) || /^Vote \/ Thoughts\??$/i.test(line)) {
      continue;
    }
    if (/^(\d+[.)]|[-*•])\s*/.test(line)) {
      const opt = line.replace(/^(\d+[.)]|[-*•])\s*/, '').trim();
      if (opt) options.push(opt);
      continue;
    }
    notes.push(line);
  }

  return { topic, options, notes };
}

export function readDecisionLock(messageId: string): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return localStorage.getItem(`amp-decision-lock:${messageId}`) === '1';
  } catch {
    return false;
  }
}

export function readLocalDecisionVotes(messageId: string): Record<string, boolean> {
  if (typeof window === 'undefined') return {};
  try {
    return JSON.parse(localStorage.getItem(`amp-decision-votes:${messageId}`) || '{}') as Record<string, boolean>;
  } catch {
    return {};
  }
}

export type ConsensusStatus = 'open' | 'approved' | 'discussion' | 'revision' | 'locked';

export function getConsensusStatus(counts: { approve: number; discuss: number; reject: number }, locked: boolean): ConsensusStatus {
  if (locked) return 'locked';
  if (counts.approve > counts.reject && counts.approve >= 1) return 'approved';
  if (counts.reject > counts.approve) return 'revision';
  if (counts.discuss > 0) return 'discussion';
  return 'open';
}

const CONSENSUS_STYLES: Record<ConsensusStatus, { label: string; className: string }> = {
  open: {
    label: 'Open',
    className: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
  },
  discussion: {
    label: 'In Discussion',
    className: 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-200',
  },
  approved: {
    label: 'Approved',
    className: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-200',
  },
  revision: {
    label: 'Needs Revision',
    className: 'bg-rose-100 text-rose-800 dark:bg-rose-950/70 dark:text-rose-200',
  },
  locked: {
    label: 'Locked',
    className: 'bg-emerald-600 text-white dark:bg-emerald-600 dark:text-white',
  },
};

const VOTE_OPTIONS = [
  { emoji: '✅', label: 'Approve', icon: CheckCircle2, activeClass: 'border-emerald-500 bg-emerald-100 text-emerald-900 dark:bg-emerald-900/60 dark:text-emerald-100' },
  { emoji: '👀', label: 'Discuss', icon: MessageSquare, activeClass: 'border-amber-500 bg-amber-100 text-amber-900 dark:bg-amber-900/60 dark:text-amber-100' },
  { emoji: '❌', label: 'Reject', icon: XCircle, activeClass: 'border-rose-500 bg-rose-100 text-rose-900 dark:bg-rose-900/60 dark:text-rose-100' },
] as const;

export function DecisionCard({
  messageId,
  content,
  onAskAgent,
  onRefine,
  compact = false,
}: {
  messageId: string;
  content: string;
  onAskAgent?: () => void;
  onRefine?: (instruction: string) => void;
  compact?: boolean;
}) {
  const reactions = useMessageReactions();
  const [busyEmoji, setBusyEmoji] = useState<string | null>(null);
  const [localVotes, setLocalVotes] = useState<Record<string, boolean>>(() => readLocalDecisionVotes(messageId));
  const [locked, setLocked] = useState<boolean>(() => readDecisionLock(messageId));
  const [refineOpen, setRefineOpen] = useState(false);
  const [refineText, setRefineText] = useState('');

  useEffect(() => {
    const sync = () => {
      setLocalVotes(readLocalDecisionVotes(messageId));
      setLocked(readDecisionLock(messageId));
    };
    window.addEventListener(WIDGET_SYNC_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(WIDGET_SYNC_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, [messageId]);

  const parsed = parseDecisionProposal(content);
  const rows = reactions?.rows[messageId] || [];
  const isOptimistic = messageId.startsWith('optimistic-');

  function getCount(emoji: string): number {
    if (reactions?.enabled) return rows.find((r) => r.emoji === emoji)?.count ?? 0;
    return localVotes[emoji] ? 1 : 0;
  }

  const approveCount = getCount('✅');
  const discussCount = getCount('👀');
  const rejectCount = getCount('❌');
  const totalVotes = approveCount + discussCount + rejectCount;
  const status = getConsensusStatus({ approve: approveCount, discuss: discussCount, reject: rejectCount }, locked);
  const statusMeta = CONSENSUS_STYLES[status];

  async function toggleVote(emoji: string) {
    if (isOptimistic || busyEmoji || locked) return;
    if (!reactions?.enabled) {
      setLocalVotes((prev) => {
        const next = { ...prev, [emoji]: !prev[emoji] };
        try { localStorage.setItem(`amp-decision-votes:${messageId}`, JSON.stringify(next)); } catch { /* ignore */ }
        return next;
      });
      emitWidgetSync();
      return;
    }
    const currentlyMine = rows.some((r) => r.emoji === emoji && r.mine);
    setBusyEmoji(emoji);
    try {
      await reactions.update(messageId, emoji, !currentlyMine);
      emitWidgetSync();
    } catch {
      toast.error('Could not record vote');
    } finally {
      setBusyEmoji(null);
    }
  }

  function toggleLock() {
    if (isOptimistic) return;
    const next = !locked;
    setLocked(next);
    try {
      localStorage.setItem(`amp-decision-lock:${messageId}`, next ? '1' : '0');
    } catch { /* ignore */ }
    emitWidgetSync();
    toast.success(next ? 'Decision locked' : 'Decision unlocked');
  }

  function submitRefine() {
    const trimmed = refineText.trim();
    if (!trimmed) return;
    if (onRefine) {
      onRefine(trimmed);
    } else if (onAskAgent) {
      onAskAgent();
    }
    setRefineText('');
    setRefineOpen(false);
  }

  return (
    <div className={cn('w-full min-w-[270px] max-w-md space-y-2.5 text-left', compact ? 'py-0.5' : 'py-1')}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-600/12 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300">
            <Sparkles className="size-3" />
            Live Decision
          </span>
          <span className={cn('inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold', statusMeta.className)}>
            {locked && <Lock className="size-2.5" />}
            {statusMeta.label}
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          {totalVotes > 0 && (
            <span className="text-[11px] font-medium text-muted-foreground">
              {totalVotes} {totalVotes === 1 ? 'vote' : 'votes'}
            </span>
          )}
          <button
            type="button"
            disabled={isOptimistic}
            onClick={toggleLock}
            aria-label={locked ? 'Unlock decision' : 'Lock decision'}
            className="inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-50"
          >
            {locked ? <Unlock className="size-2.5" /> : <Lock className="size-2.5" />}
            <span>{locked ? 'Unlock' : 'Lock'}</span>
          </button>
        </div>
      </div>

      <div className="text-sm font-semibold leading-snug text-foreground">
        {parsed.topic}
      </div>

      {parsed.options.length > 0 && (
        <ul className="space-y-1 rounded-lg border border-border/60 bg-background/80 p-2 text-xs text-foreground/90">
          {parsed.options.map((opt, idx) => (
            <li key={idx} className="flex items-start gap-2">
              <span className="mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full bg-muted text-[10px] font-semibold text-muted-foreground">
                {idx + 1}
              </span>
              <span>{opt}</span>
            </li>
          ))}
        </ul>
      )}

      {parsed.notes.length > 0 && (
        <p className="text-xs text-muted-foreground whitespace-pre-wrap">
          {parsed.notes.join('\n')}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-1.5 pt-1">
        {VOTE_OPTIONS.map(({ emoji, label, icon: Icon, activeClass }) => {
          const row = rows.find((r) => r.emoji === emoji);
          const count = getCount(emoji);
          const mine = reactions?.enabled ? (row?.mine ?? false) : Boolean(localVotes[emoji]);
          return (
            <Button
              key={emoji}
              type="button"
              size="xs"
              variant="outline"
              disabled={isOptimistic || busyEmoji !== null || locked}
              onClick={() => void toggleVote(emoji)}
              aria-pressed={mine}
              className={cn(
                'h-7 gap-1 rounded-full px-2.5 text-[11px] font-medium transition-colors',
                mine ? activeClass : 'bg-background/90 hover:bg-muted',
              )}
            >
              <Icon className="size-3" />
              <span>{label}</span>
              {count > 0 && <span className="ml-0.5 font-semibold">{count}</span>}
            </Button>
          );
        })}

        {(onRefine || onAskAgent) && (
          <Button
            type="button"
            size="xs"
            variant="ghost"
            onClick={() => {
              if (onRefine) setRefineOpen((o) => !o);
              else onAskAgent?.();
            }}
            className="ml-auto h-7 gap-1 rounded-full px-2 text-[11px] text-muted-foreground hover:text-foreground"
          >
            <Bot className="size-3" />
            <span>{onRefine ? 'Refine' : 'Ask Agent'}</span>
          </Button>
        )}
      </div>

      {refineOpen && onRefine && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submitRefine();
          }}
          className="flex items-center gap-1.5 pt-1"
        >
          <Input
            value={refineText}
            onChange={(e) => setRefineText(e.target.value)}
            placeholder="Ask a teammate or @agent to refine this..."
            className="h-7 text-xs bg-background"
          />
          <Button type="submit" size="xs" disabled={!refineText.trim()} className="h-7 gap-1 px-2">
            <Send className="size-3" />
            <span>Send</span>
          </Button>
        </form>
      )}
    </div>
  );
}

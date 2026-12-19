'use client';

import { useEffect, useState } from 'react';
import { ArrowLeft, Plus, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { WorkspaceMessage } from '@/lib/types';
import {
  DecisionCard,
  WIDGET_SYNC_EVENT,
  getConsensusStatus,
  isDecisionProposal,
  readDecisionLock,
  readLocalDecisionVotes,
} from './decision-card';
import { useMessageReactions } from './message-reactions';
import { cn } from '@/lib/utils';

type DecisionFilter = 'all' | 'open' | 'approved_locked';

export function DecisionLedger({
  messages,
  onBackToChat,
  onProposeNew,
  onAskAgent,
  onRefine,
}: {
  messages: WorkspaceMessage[];
  onBackToChat: () => void;
  onProposeNew: () => void;
  onAskAgent?: (message: WorkspaceMessage) => void;
  onRefine?: (message: WorkspaceMessage, instruction: string) => void;
}) {
  const reactions = useMessageReactions();
  const [filter, setFilter] = useState<DecisionFilter>('all');
  const [, setSyncTick] = useState(0);

  useEffect(() => {
    const sync = () => setSyncTick((t) => t + 1);
    window.addEventListener(WIDGET_SYNC_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(WIDGET_SYNC_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  const allDecisions = messages
    .filter((m) => !m.metadata?.recalled && isDecisionProposal(m.content || ''))
    .slice()
    .reverse();

  const statusOf = (msg: WorkspaceMessage) => {
    const locked = readDecisionLock(msg.messageId);
    const rows = reactions?.rows[msg.messageId] || [];
    const localVotes = readLocalDecisionVotes(msg.messageId);
    const getCount = (emoji: string) =>
      reactions?.enabled ? (rows.find((r) => r.emoji === emoji)?.count ?? 0) : (localVotes[emoji] ? 1 : 0);
    return getConsensusStatus(
      { approve: getCount('✅'), discuss: getCount('👀'), reject: getCount('❌') },
      locked,
    );
  };

  const decisions = allDecisions.filter((msg) => {
    if (filter === 'all') return true;
    const status = statusOf(msg);
    if (filter === 'approved_locked') return status === 'approved' || status === 'locked';
    return status === 'open' || status === 'discussion' || status === 'revision';
  });

  const filterButtons: { id: DecisionFilter; label: string }[] = [
    { id: 'all', label: `All (${allDecisions.length})` },
    { id: 'open', label: 'Open' },
    { id: 'approved_locked', label: 'Approved / Locked' },
  ];

  return (
    <div className="flex-1 overflow-y-auto px-4 py-5 lg:px-8">
      <div className="mx-auto max-w-3xl space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-card p-4 shadow-2xs">
          <div>
            <div className="flex items-center gap-2">
              <Sparkles className="size-4 text-emerald-600 dark:text-emerald-400" />
              <h2 className="text-sm font-semibold text-foreground">Shared Decision Ledger</h2>
            </div>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Every live proposal, consensus status, and lock in this room — synced across teammates and agents.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button type="button" variant="outline" size="sm" onClick={onBackToChat} className="gap-1.5">
              <ArrowLeft className="size-3.5" />
              Back to Chat
            </Button>
            <Button type="button" size="sm" onClick={onProposeNew} className="gap-1.5">
              <Plus className="size-3.5" />
              Propose Decision
            </Button>
          </div>
        </div>

        {allDecisions.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            {filterButtons.map((btn) => (
              <button
                key={btn.id}
                type="button"
                onClick={() => setFilter(btn.id)}
                className={cn(
                  'rounded-full border px-3 py-1 text-xs font-medium transition-colors',
                  filter === btn.id
                    ? 'border-emerald-600 bg-emerald-600 text-white'
                    : 'bg-background text-muted-foreground hover:bg-muted hover:text-foreground',
                )}
              >
                {btn.label}
              </button>
            ))}
          </div>
        )}

        {decisions.length === 0 ? (
          <div className="rounded-2xl border border-dashed bg-card/60 p-8 text-center">
            <p className="text-sm font-medium text-foreground">
              {allDecisions.length === 0 ? 'No decisions proposed in this room yet' : 'No decisions match this filter'}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              {allDecisions.length === 0
                ? 'Start a proposal to let teammates and connected agents vote and refine options live.'
                : 'Try switching back to All to see every proposal in the room.'}
            </p>
            {allDecisions.length === 0 && (
              <Button type="button" size="sm" onClick={onProposeNew} className="mt-4 gap-1.5">
                <Plus className="size-3.5" />
                Start First Decision
              </Button>
            )}
          </div>
        ) : (
          <div className="grid gap-3">
            {decisions.map((msg) => (
              <div key={msg.messageId} className="rounded-2xl border bg-card p-4 shadow-2xs">
                <div className="mb-2 flex items-center justify-between text-[11px] text-muted-foreground">
                  <span className="font-medium text-foreground/80">
                    Proposed by {msg.senderName || 'Teammate'}
                  </span>
                  {msg.createdAt && (
                    <span>{new Date(msg.createdAt).toLocaleString()}</span>
                  )}
                </div>
                <DecisionCard
                  messageId={msg.messageId}
                  content={msg.content}
                  onAskAgent={onAskAgent ? () => onAskAgent(msg) : undefined}
                  onRefine={onRefine ? (instruction) => onRefine(msg, instruction) : undefined}
                />
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

'use client';

import { CalendarClock, CheckSquare, MessageSquare, Plus, Rocket, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty';
import { agentLabel } from '@/lib/helpers';
import { useT } from '@/lib/i18n';
import type { WorkspaceAgent } from '@/lib/types';
import { EmptyConversation } from './empty-state';
import { YumiDmIntro } from './yumi-dm-intro';

const STARTER_TEMPLATES = [
  {
    id: 'decision',
    title: 'Live Decision Poll',
    description: 'Put a question to the team and vote Approve / Discuss / Reject in real time.',
    icon: Sparkles,
    accent: 'text-emerald-600 bg-emerald-50 border-emerald-200/80 dark:bg-emerald-950/60 dark:border-emerald-900',
    content: '[Decision Proposal] Topic: Which direction should we ship first?\nOptions:\n1) Fast MVP this week\n2) Full polish next week\nVote / Thoughts?',
  },
  {
    id: 'checklist',
    title: 'Shared Action Checklist',
    description: 'Track live team progress with checkable items and AI refinement.',
    icon: CheckSquare,
    accent: 'text-sky-600 bg-sky-50 border-sky-200/80 dark:bg-sky-950/60 dark:border-sky-900',
    content: '[Checklist] Team Action Plan\n- [ ] Confirm scope & goal\n- [ ] Assign owners & agents\n- [ ] Review final output together',
  },
  {
    id: 'kickoff',
    title: 'Sprint / Launch Kickoff',
    description: 'Align humans and their Claude, Gemini, or Codex agents around one goal.',
    icon: Rocket,
    accent: 'text-violet-600 bg-violet-50 border-violet-200/80 dark:bg-violet-950/60 dark:border-violet-900',
    content: '[Decision Proposal] Topic: Kickoff goals for this session\nOptions:\n1) Draft plan together in chat\n2) Split tasks across agents and review here\nVote / Thoughts?',
  },
] as const;

/** Nothing is open yet: a routines hint, or the prompt to start a thread. */
export function NoThreadSelected({ routines, canStart, onNewThread }: { routines: boolean; canStart: boolean; onNewThread: () => void }) {
  const t = useT();
  if (routines) {
    return (
      <Empty className="h-full">
        <EmptyHeader>
          <EmptyMedia variant="icon"><CalendarClock /></EmptyMedia>
          <EmptyTitle>{t('chat.noRoutinesTitle')}</EmptyTitle>
          <EmptyDescription>{t('chat.noRoutinesBody')}</EmptyDescription>
        </EmptyHeader>
      </Empty>
    );
  }
  return (
    <Empty className="h-full">
      <EmptyHeader>
        <EmptyMedia variant="icon"><MessageSquare /></EmptyMedia>
        <EmptyTitle>{t('chat.newSessionTitle')}</EmptyTitle>
        <EmptyDescription>{t('chat.newSessionBody')}</EmptyDescription>
      </EmptyHeader>
      {canStart && (
        <EmptyContent>
          <Button onClick={onNewThread}>
            <Plus data-icon="inline-start" />
            {t('chat.newThread')}
          </Button>
        </EmptyContent>
      )}
    </Empty>
  );
}

/**
 * A thread with no messages yet. A fresh DM with the built-in assistant opens
 * on her intro (what she can do + the connect steps) instead of a blank thread.
 */
export function ThreadEmpty({ dm, agents, hasConnectedAgent, onQuick }: {
  dm: { isDM: boolean; counterpart: string | null; title: string | null; withPerson: boolean; self: boolean };
  agents: WorkspaceAgent[];
  hasConnectedAgent: boolean;
  onQuick: (text: string, metadata?: Record<string, unknown>) => void;
}) {
  const dmBuiltin = dm.isDM ? agents.find((a) => a.builtin && `openagents:${a.agentName}` === dm.counterpart) : undefined;
  if (dmBuiltin) return <YumiDmIntro agentLabel={agentLabel(dmBuiltin)} showSetup={!agents.some((agent) => !agent.builtin)} onQuick={onQuick} />;
  if (dm.isDM) return <EmptyConversation name={dm.title || undefined} human={dm.withPerson} self={dm.self} />;

  return (
    <div className="flex flex-1 flex-col items-center justify-center px-4 py-10">
      <div className="w-full max-w-2xl space-y-5 text-center">
        <div className="space-y-1">
          <h3 className="text-base font-semibold text-foreground">Start with a live space template</h3>
          <p className="text-xs text-muted-foreground">
            {hasConnectedAgent
              ? 'Launch an interactive card below — teammates and connected agents can collaborate on it live.'
              : 'Pick a starter card to kick off decisions right away, or invite teammates and connect your agents anytime.'}
          </p>
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          {STARTER_TEMPLATES.map((tpl) => {
            const Icon = tpl.icon;
            return (
              <button
                key={tpl.id}
                type="button"
                onClick={() => onQuick(tpl.content)}
                className="flex flex-col items-start gap-2 rounded-2xl border bg-card p-4 text-left shadow-2xs transition-all hover:-translate-y-0.5 hover:border-foreground/25 hover:shadow-sm"
              >
                <span className={`inline-flex size-8 items-center justify-center rounded-xl border ${tpl.accent}`}>
                  <Icon className="size-4" />
                </span>
                <div className="text-xs font-semibold text-foreground">{tpl.title}</div>
                <p className="text-[11px] leading-relaxed text-muted-foreground">{tpl.description}</p>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

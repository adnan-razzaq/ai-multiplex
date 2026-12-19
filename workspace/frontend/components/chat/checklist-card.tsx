'use client';

import { useEffect, useState } from 'react';
import { Bot, CheckSquare, Send, Square } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { WIDGET_SYNC_EVENT, emitWidgetSync } from './decision-card';
import { cn } from '@/lib/utils';

export interface ParsedChecklistItem {
  label: string;
  initialChecked: boolean;
}

export interface ParsedChecklist {
  title: string;
  items: ParsedChecklistItem[];
}

export function isChecklist(content: string): boolean {
  return /^\s*\[Checklist\]/i.test(content);
}

export function parseChecklist(content: string): ParsedChecklist {
  const lines = content
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  let title = 'Shared Checklist';
  const items: ParsedChecklistItem[] = [];

  for (const line of lines) {
    if (/^\[Checklist\]/i.test(line)) {
      const rest = line.replace(/^\[Checklist\]\s*/i, '').trim();
      if (rest) title = rest;
      continue;
    }
    const checkboxMatch = line.match(/^[-*•]?\s*\[([ xX])\]\s*(.+)$/);
    if (checkboxMatch) {
      items.push({
        initialChecked: checkboxMatch[1].toLowerCase() === 'x',
        label: checkboxMatch[2].trim(),
      });
      continue;
    }
    if (/^(\d+[.)]|[-*•])\s+/.test(line)) {
      const label = line.replace(/^(\d+[.)]|[-*•])\s+/, '').trim();
      if (label) items.push({ initialChecked: false, label });
    }
  }

  return { title, items };
}

function readChecklistState(messageId: string): Record<number, boolean> {
  if (typeof window === 'undefined') return {};
  try {
    return JSON.parse(localStorage.getItem(`amp-checklist:${messageId}`) || '{}') as Record<number, boolean>;
  } catch {
    return {};
  }
}

export function ChecklistCard({
  messageId,
  content,
  onRefine,
  onAskAgent,
  compact = false,
}: {
  messageId: string;
  content: string;
  onRefine?: (instruction: string) => void;
  onAskAgent?: () => void;
  compact?: boolean;
}) {
  const parsed = parseChecklist(content);
  const [checkedMap, setCheckedMap] = useState<Record<number, boolean>>(() => readChecklistState(messageId));
  const [refineOpen, setRefineOpen] = useState(false);
  const [refineText, setRefineText] = useState('');

  useEffect(() => {
    const sync = () => setCheckedMap(readChecklistState(messageId));
    window.addEventListener(WIDGET_SYNC_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(WIDGET_SYNC_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, [messageId]);

  const isChecked = (idx: number, initial: boolean) =>
    Object.prototype.hasOwnProperty.call(checkedMap, idx) ? checkedMap[idx] : initial;

  const doneCount = parsed.items.filter((item, idx) => isChecked(idx, item.initialChecked)).length;
  const totalCount = parsed.items.length;
  const pct = totalCount > 0 ? Math.round((doneCount / totalCount) * 100) : 0;

  function toggleItem(idx: number, initial: boolean) {
    setCheckedMap((prev) => {
      const current = Object.prototype.hasOwnProperty.call(prev, idx) ? prev[idx] : initial;
      const next = { ...prev, [idx]: !current };
      try { localStorage.setItem(`amp-checklist:${messageId}`, JSON.stringify(next)); } catch { /* ignore */ }
      return next;
    });
    emitWidgetSync();
  }

  function submitRefine() {
    const trimmed = refineText.trim();
    if (!trimmed) return;
    if (onRefine) onRefine(trimmed);
    else if (onAskAgent) onAskAgent();
    setRefineText('');
    setRefineOpen(false);
  }

  return (
    <div className={cn('w-full min-w-[270px] max-w-md space-y-2.5 text-left', compact ? 'py-0.5' : 'py-1')}>
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1 rounded-full bg-sky-600/12 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-sky-700 dark:bg-sky-500/20 dark:text-sky-300">
          <CheckSquare className="size-3" />
          Live Checklist
        </span>
        <span className="text-[11px] font-medium text-muted-foreground">
          {doneCount}/{totalCount} done
        </span>
      </div>

      <div className="text-sm font-semibold leading-snug text-foreground">
        {parsed.title}
      </div>

      <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
        <div
          className="h-full rounded-full bg-sky-600 transition-all duration-200 dark:bg-sky-400"
          style={{ width: `${pct}%` }}
        />
      </div>

      <ul className="space-y-1 rounded-lg border border-border/60 bg-background/80 p-2">
        {parsed.items.map((item, idx) => {
          const checked = isChecked(idx, item.initialChecked);
          return (
            <li key={idx}>
              <button
                type="button"
                role="checkbox"
                aria-checked={checked}
                onClick={() => toggleItem(idx, item.initialChecked)}
                className="flex w-full items-start gap-2 rounded-md px-1.5 py-1 text-left text-xs transition-colors hover:bg-muted/70"
              >
                {checked ? (
                  <CheckSquare className="mt-0.5 size-3.5 shrink-0 text-sky-600 dark:text-sky-400" />
                ) : (
                  <Square className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
                )}
                <span className={cn(checked && 'text-muted-foreground line-through')}>
                  {item.label}
                </span>
              </button>
            </li>
          );
        })}
      </ul>

      {(onRefine || onAskAgent) && (
        <div className="flex items-center justify-end">
          <Button
            type="button"
            size="xs"
            variant="ghost"
            onClick={() => {
              if (onRefine) setRefineOpen((o) => !o);
              else onAskAgent?.();
            }}
            className="h-7 gap-1 rounded-full px-2 text-[11px] text-muted-foreground hover:text-foreground"
          >
            <Bot className="size-3" />
            <span>{onRefine ? 'Refine' : 'Ask Agent'}</span>
          </Button>
        </div>
      )}

      {refineOpen && onRefine && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submitRefine();
          }}
          className="flex items-center gap-1.5"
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

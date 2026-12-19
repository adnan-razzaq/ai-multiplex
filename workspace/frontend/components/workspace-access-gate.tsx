'use client';

import { useT } from '@/lib/i18n';
import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { createSelfHostedWorkspace, resolveWorkspaceToken } from '@/lib/workspace-token';
import { setWorkspaceCookie } from '@/lib/workspace-cookie';
import { clearWorkspaceSession, saveWorkspaceSession } from '@/lib/workspace-session';

/** `expired`: a saved token the workspace no longer accepts (already forgotten). */
export type WorkspaceGateError = 'invalid' | 'unavailable' | 'expired';

const ERROR_MESSAGES = {
  invalid: 'workspaceGate.invalidToken',
  unavailable: 'workspaceGate.accessUnavailable',
  expired: 'workspaceGate.savedTokenRejected',
} as const;

/** Reuse the existing private access-link instructions on self-hosted entry. */
export function WorkspaceAccessGate({ error: initialError = null, onOpened }: {
  error?: WorkspaceGateError | null;
  /** Called once the new token is saved, before navigating to its workspace. */
  onOpened?: (slug: string) => void;
}) {
  const t = useT();
  const router = useRouter();
  const [token, setToken] = useState('');
  const [workspaceName, setWorkspaceName] = useState('');
  const [creatorEmail, setCreatorEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<WorkspaceGateError | null>(initialError);
  const [createError, setCreateError] = useState<string | null>(null);

  async function openWorkspace(event: FormEvent) {
    event.preventDefault();
    if (!token.trim() || busy || creating) return;
    setBusy(true);
    setError(null);
    try {
      const value = token.trim();
      const slug = await resolveWorkspaceToken(value);
      setWorkspaceCookie(slug, value);
      onOpened?.(slug);
      router.replace(`/${encodeURIComponent(slug)}`);
      router.refresh();
    } catch (failure) {
      setError(failure instanceof Error && failure.message === 'invalid' ? 'invalid' : 'unavailable');
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateWorkspace(event: FormEvent) {
    event.preventDefault();
    if (!workspaceName.trim() || busy || creating) return;
    setCreating(true);
    setCreateError(null);
    try {
      const { slug, token: newToken, session } = await createSelfHostedWorkspace(
        workspaceName,
        creatorEmail || undefined,
      );
      if (session) {
        saveWorkspaceSession({ ...session, workspaceSlug: session.workspaceSlug || slug });
      } else {
        clearWorkspaceSession();
      }
      setWorkspaceCookie(slug, newToken);
      onOpened?.(slug);
      router.replace(`/${encodeURIComponent(slug)}`);
      router.refresh();
    } catch (failure) {
      setCreateError(failure instanceof Error ? failure.message : 'Failed to create workspace');
    } finally {
      setCreating(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-gradient-to-b from-slate-50 via-white to-slate-100/80 p-6 dark:from-slate-950 dark:via-slate-950 dark:to-slate-900">
      <div className="w-full max-w-md space-y-6">
        <div className="flex flex-col items-center space-y-3 text-center">
          <div className="flex items-center gap-2.5">
            <img src="/amp-logo.svg" alt="AI Multiplex" className="size-9 rounded-xl shadow-sm" />
            <span className="text-2xl font-bold tracking-tight text-foreground">AI Multiplex</span>
          </div>
          <p className="max-w-sm text-sm text-muted-foreground">
            Start a live room. Invite teammates. Bring your own Claude, Gemini, or Codex.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-1.5 pt-1 text-[11px] font-medium text-muted-foreground">
            <span className="rounded-full border bg-background px-2.5 py-0.5">Live Group Chat</span>
            <span className="rounded-full border bg-background px-2.5 py-0.5">Zero Extra API Keys</span>
            <span className="rounded-full border bg-background px-2.5 py-0.5">Real-Time Decisions</span>
          </div>
        </div>

        <div className="flex flex-col gap-4">
          <details className="order-last rounded-xl border border-border/70 bg-background/80 px-4 py-3 text-sm shadow-xs">
            <summary className="cursor-pointer select-none font-medium text-muted-foreground hover:text-foreground">
              Already have a room token?
            </summary>
            <form onSubmit={openWorkspace} className="mt-3 flex flex-col gap-3">
              <label htmlFor="workspace-access-token" className="text-xs font-medium text-muted-foreground">{t('workspaceGate.tokenLabel')}</label>
              <Input id="workspace-access-token" type="password" autoComplete="off" value={token} onChange={(event) => setToken(event.target.value)} disabled={busy || creating} required />
              {error && <p role="alert" className="text-sm text-destructive">{t(ERROR_MESSAGES[error])}</p>}
              <Button type="submit" variant="outline" disabled={busy || creating || !token.trim()}>{t(busy ? 'workspaceGate.opening' : 'workspaceGate.openWorkspace')}</Button>
            </form>
          </details>

          <form onSubmit={handleCreateWorkspace} className="order-first flex flex-col gap-3.5 rounded-2xl border bg-card p-6 shadow-sm">
            <div className="space-y-0.5">
              <h1 className="text-base font-semibold text-foreground">Start a Live Room</h1>
              <p className="text-xs text-muted-foreground">
                Launch a shared space and copy an invite link for your team in seconds.
              </p>
            </div>
            <Input
              id="new-workspace-name"
              placeholder="Room name (e.g. Q4 Product Launch)"
              value={workspaceName}
              onChange={(event) => setWorkspaceName(event.target.value)}
              disabled={busy || creating}
              required
            />
            <Input
              id="new-workspace-email"
              type="email"
              placeholder="Your email (optional, e.g. maya@team.local)"
              value={creatorEmail}
              onChange={(event) => setCreatorEmail(event.target.value)}
              disabled={busy || creating}
            />
            {createError && <p role="alert" className="text-xs text-destructive">{createError}</p>}
            <Button type="submit" className="w-full font-medium" disabled={busy || creating || !workspaceName.trim()}>
              {creating ? 'Starting Live Room…' : 'Start Live Room'}
            </Button>
          </form>
        </div>
      </div>
    </div>
  );
}

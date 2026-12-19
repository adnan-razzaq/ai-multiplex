import { getApiBaseUrl } from './api-base';
import type { WorkspaceSession } from './workspace-session';

/** Resolve the credential using the same endpoint as the connector. */
export async function resolveWorkspaceToken(token: string): Promise<string> {
  const response = await fetch(`${getApiBaseUrl()}/v1/token/resolve`, {
    method: 'POST',
    signal: AbortSignal.timeout(15_000),
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token }),
  });
  if (response.status === 404 || response.status === 401 || response.status === 403) throw new Error('invalid');
  const result = await response.json();
  const slug = result?.data?.slug;
  if (!response.ok || result.code !== 0 || typeof slug !== 'string'
    || !/^[a-zA-Z0-9][a-zA-Z0-9_-]*$/.test(slug)) throw new Error('unavailable');
  return slug;
}

export async function createSelfHostedWorkspace(
  name: string,
  creatorEmail?: string,
): Promise<{ slug: string; token: string; session?: WorkspaceSession }> {
  const response = await fetch(`${getApiBaseUrl()}/v1/workspaces`, {
    method: 'POST',
    signal: AbortSignal.timeout(15_000),
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: name.trim(),
      ...(creatorEmail?.trim() ? { creator_email: creatorEmail.trim() } : {}),
    }),
  });
  const result = await response.json();
  const slug = result?.data?.slug;
  const token = result?.data?.token;
  if (!response.ok || result.code !== 0 || typeof slug !== 'string' || typeof token !== 'string') {
    throw new Error(result?.message || 'unavailable');
  }
  const session = result?.data?.session?.token
    ? (result.data.session as WorkspaceSession)
    : undefined;
  return { slug, token, ...(session ? { session } : {}) };
}

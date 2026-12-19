'use client';

import { ThreadLiveBrowser } from './thread-live-browser';
import { AgentMessageAccessProvider } from './agent-message-access';
import { ThreadResources } from './thread-resources';
import { useRef, useState, useEffect, useMemo } from 'react';
import { ChatMessages } from './chat-messages';
import { YumiGuide } from './yumi-guide';
import { ChatInput } from './chat-input';
import { ReplyCitation, citationFor } from './reply-citation';
import { ThreadStatusBar } from './thread-status-bar';
import { ThreadRunStrip } from './thread-run-strip';
import { useWorkspace } from '@/lib/workspace-context';
import { useMessagePolling } from '@/hooks/use-polling';
import { useThreadBrowserMessages } from '@/hooks/use-thread-browser-messages';
import { useComposingSignal } from '@/hooks/use-composing-signal';
import { Spinner } from '@/components/ui/spinner';
import { ShareDialog } from './share-dialog';
import { HumanProfile } from './human-profile';
import { arrangeQueuedMessages, queueHolder } from './use-queued-messages';
import { useLayout } from '@/components/layout/layout-context';
import { RoutineDetails } from '@/components/routines/routine-details';
import { useRoutines } from '@/components/routines/use-routines';
import { useRoutineNavigation } from '@/components/routines/use-routine-navigation';
import { RoutineDialog } from '@/components/routines/routine-dialog';
import type { RoutineItem, WorkspaceMessage } from '@/lib/types';
import { isYumiWelcome } from '@/lib/yumi-onboarding';
import { useT } from '@/lib/i18n';
import { useBrief } from './work-brief';
import { useMe } from '@/hooks/use-me';
import { messageCache, messagesForSession, normalizeAgentAddress } from './chat-message-cache';
import { useThreadDraft } from './use-thread-draft';
import { useSessionPrefetch } from './use-session-prefetch';
import { useAgentProbes } from './use-agent-probes';
import { useThreadOptimistic } from './use-thread-optimistic';
import { usePendingQueue } from './use-pending-queue';
import { useThreadActivity } from './use-thread-activity';
import { useThreadDm } from './use-thread-dm';
import { useChatSend, type ReplyTargets } from './use-chat-send';
import { AcentaStarterCards } from './acenta-starter-cards';
import { ChatViewHeader } from './chat-view-header';
import { SaveKnowledgeDialog } from './save-knowledge-dialog';
import { ConnectAgentNotice, OfflineAgentsBanner, ProbeFailureBanner, type FailingProbe } from './chat-view-banners';
import { NoThreadSelected, ThreadEmpty } from './chat-view-empty';
import { ArrowLeft, BookOpen, Bot, CheckSquare, FolderOpen, MessageSquare, Plus, Sparkles, Users } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ChecklistCard, isChecklist } from './checklist-card';
import { DecisionLedger } from './decision-ledger';
import { isDecisionProposal } from './decision-card';
import { MessageReactionsProvider } from './message-reactions';

export { resetOptimisticStoreForTests } from './chat-message-cache';

export function ChatView() {
  const { workspace, token: workspaceToken, agents, loading: workspaceLoading, workspaceLoadError, currentUser, currentSessionId, setCurrentSessionId, sessions, markSessionUnarchived, consumeSkipFocus, createRoutine, routines, updateRoutine, knowledge, refreshAgents } = useWorkspace();
  const [spaceTab, setSpaceTab] = useState<'chat' | 'decisions' | 'checklist' | 'context'>('chat');
  const hasConnectedAgent = agents.some((agent) => !agent.builtin && agent.status === 'online');
  const needsConnection = !workspaceLoading && !workspaceLoadError && !hasConnectedAgent;
  const t = useT();
  // Snapshot on open: polling replaces routine objects, and the dialog resets
  // its form whenever the routine it is given changes.
  const [editingRoutine, setEditingRoutine] = useState<RoutineItem | null>(null);
  // An open routine queue is edited right here, not only from the Routines list.
  const queueRoutines = routines.filter(r => r.channelName === currentSessionId && r.status !== 'cancelled');
  const currentRoutine = queueRoutines.length === 1 ? queueRoutines[0] : null;
  const { agentProbes, dismissedProbes, dismissProbe, retesting, retestAgent } = useAgentProbes();
  const { openView, viewMode, openNewThread, selectedRoutineId, setSelectedRoutineId, isMobile } = useLayout();
  useRoutines();
  const { openRoutineThread, editInThread } = useRoutineNavigation();
  const selectedRoutine = routines.find(r => r.id === selectedRoutineId && r.sourceChannelName === currentSessionId && r.status !== 'cancelled');
  const currentSessionIdRef = useSessionPrefetch(sessions, currentSessionId);

  // Look up cached messages for the current session (read once per session switch)
  const initialMessagesRef = useRef<WorkspaceMessage[] | undefined>(undefined);
  const initialMessagesSessionRef = useRef<string | null>(null);
  if (currentSessionId !== initialMessagesSessionRef.current) {
    initialMessagesRef.current = currentSessionId
      ? messagesForSession(currentSessionId, messageCache.get(currentSessionId) || [])
      : undefined;
    initialMessagesSessionRef.current = currentSessionId;
  }

  const { messages, loading, forceRefresh, loadOlder, hasOlder, loadingOlder } = useMessagePolling({
    sessionId: currentSessionId,
    initialMessages: initialMessagesRef.current,
  });
  const { notifyFocus, notifyBlur, notifyTyping } = useComposingSignal(currentSessionId);
  const [shareDialogOpen, setShareDialogOpen] = useState(false);

  const workspaceKey = workspace?.workspaceId ?? '';
  const sessionMessages = useMemo(
    () => currentSessionId ? messagesForSession(currentSessionId, messages) : [],
    [currentSessionId, messages]
  );
  const { displayMessages, setOptimisticMessages, setOptimisticSessionId } = useThreadOptimistic(workspaceKey, currentSessionId, sessionMessages);
  // Only sending a message explicitly forces a scroll. History refreshes
  // follow the message list's existing scroll intent.
  const [scrollKey, setScrollKey] = useState(0);
  const [replyTargets, setReplyTargets] = useState<ReplyTargets>({});
  const replyTarget = currentSessionId ? replyTargets[currentSessionId] : undefined;
  const { currentDraft, setCurrentDraft, handleDraftChange, focusKey, focusComposer, prevSessionIdRef } = useThreadDraft({
    currentSessionId, currentSessionIdRef, messages, notifyTyping, consumeSkipFocus,
    // Bring back this session's pending optimistic messages, if any
    onSwitch: setOptimisticSessionId,
  });

  const dm = useThreadDm(currentSessionId, currentUser, agents);
  const { isDM, counterpart: dmCounterpart, writable: dmWritable, withPerson: dmWithPerson } = dm;
  const currentSession = sessions.find((s) => s.sessionId === currentSessionId);
  const personalAssistantConversation = agents.some(agent => agent.builtin && (
    isDM ? dmCounterpart === `openagents:${agent.agentName}`
      : currentSession?.participants?.length === 1 && currentSession.participants[0] === agent.agentName
  ));
  const [profileEmail, setProfileEmail] = useState<string | null>(null);
  const [knowledgeSource, setKnowledgeSource] = useState<WorkspaceMessage | null>(null);
  useEffect(() => { setProfileEmail(null); setKnowledgeSource(null); }, [currentSessionId, viewMode]);

  // ── v1.1 M5: the thread's brief and who directs it ──
  // The brief carries director_email, so both the "Directed by" chip and the
  // composer hint come from the same fetch. DMs have no Channel row → no brief.
  const me = useMe(workspace?.workspaceId);
  const { brief } = useBrief(!isDM ? currentSessionId : null, sessionMessages.length);
  const myEmail = (me?.email || (currentUser.id.includes('@') ? currentUser.id : '')).trim().toLowerCase();
  const composerHint = dmWithPerson
    ? dm.self ? t('peopleMessaging.selfDmHint') : t('peopleMessaging.dmPersonHint', { name: dm.title ?? '' })
    : brief?.directorEmail && myEmail && brief.directorEmail !== myEmail
      ? t('brief.composerHint')
      : null;

  const browserMessages = useThreadBrowserMessages(displayMessages);
  const { sessionPendingQueue, setPendingQueue } = usePendingQueue(currentSessionId);
  // Queued messages wait in the Queue tab, not in the chat log.
  const chatLogMessages = useMemo(
    () => arrangeQueuedMessages(displayMessages, sessionPendingQueue, queueHolder(agents, currentSessionId, displayMessages)),
    [displayMessages, sessionPendingQueue, agents, currentSessionId],
  );
  useThreadActivity(currentSessionId, chatLogMessages, displayMessages);

  const handleSend = useChatSend({
    currentSessionId, currentSession, currentUser, agents, displayMessages, dm, replyTarget, setReplyTargets,
    setOptimisticMessages, setPendingQueue, setScrollKey, setCurrentSessionId, markSessionUnarchived,
    forceRefresh, prevSessionIdRef, setCurrentDraft,
  });


  if (!currentSessionId) {
    return <NoThreadSelected routines={viewMode === 'routines'} canStart={agents.length > 0} onNewThread={openNewThread} />;
  }

  const participants = currentSession?.participants || [];
  const failingProbes: FailingProbe[] = participants.flatMap((name) => {
    const entry = agentProbes.get(name);
    if (!entry || entry.probe.ok !== false || entry.probe.code === 'static_only') return [];
    // Keyed by when the failure began, not by the last test: the device tests
    // a failing agent again on its own, and a banner closed for one expired
    // sign-in came back with every test that found it still expired.
    const dismissKey = JSON.stringify([workspaceKey, currentSessionId, entry.nodeId, name, entry.probe.since || entry.probe.at]);
    return dismissedProbes.has(dismissKey) ? [] : [{ name, entry, dismissKey }];
  });
  const yumi = agents.find((agent) => agent.builtin && agent.agentName === 'yumi');
  const isYumiDm = !!yumi && isDM && dmCounterpart === `openagents:${yumi.agentName}`;
  const hasYumi = !!yumi && (isYumiDm || (!isDM && participants.includes(yumi.agentName)));
  const lastMessage = chatLogMessages.at(-1);
  const hasInlineWelcome = !!lastMessage && isYumiWelcome(lastMessage, yumi);
  const showYumiGuide = hasYumi && !loading && !hasInlineWelcome && (!isYumiDm || displayMessages.length > 0);
  const canCompose = !isDM || dmWritable;
  const acentaWelcome = dmWritable && dmCounterpart?.startsWith('openagents:acenta-')
    ? displayMessages.find(message => message.metadata?.acenta_welcome === true &&
        message.senderAddress === dmCounterpart && Array.isArray(message.metadata.suggestions))
    : undefined;
  const starterPrompts = Array.isArray(acentaWelcome?.metadata?.suggestions)
    ? acentaWelcome.metadata.suggestions.filter((entry): entry is string => typeof entry === 'string').slice(0, 4)
    : [];
  const hasTriedStarter = !!acentaWelcome && displayMessages.some(message =>
    message.senderType === 'human' || message.senderType === 'user'
  );
  const appendMention = (email: string) => {
    const separator = currentDraft && !/\s$/.test(currentDraft) ? ' ' : '';
    handleDraftChange(`${currentDraft}${separator}@${email} `);
  };
  const sendCardRefine = (message: WorkspaceMessage, instruction: string) => {
    if (!canCompose) return;
    const text = `[Refine] ${instruction}`;
    void handleSend(text, [], [], [], { metadata: { reply_to: citationFor(message) } });
  };
  useEffect(() => {
    const handler = (event: Event) => {
      const detail = (event as CustomEvent<{ message?: WorkspaceMessage; instruction?: string }>).detail;
      if (detail?.message && detail?.instruction) {
        sendCardRefine(detail.message, detail.instruction);
      }
    };
    window.addEventListener('amp-card-refine', handler);
    return () => window.removeEventListener('amp-card-refine', handler);
  });

  const decisionCount = chatLogMessages.filter((m) => !m.metadata?.recalled && isDecisionProposal(m.content || '')).length;
  const checklistMessages = chatLogMessages.filter((m) => !m.metadata?.recalled && isChecklist(m.content || '')).slice().reverse();

  const insertDecisionTemplate = () => {
    setSpaceTab('chat');
    const template = '[Decision Proposal] Topic: \nOptions: \n1) \n2) \nVote / Thoughts?';
    handleDraftChange(currentDraft.trim() ? `${currentDraft}\n\n${template}` : template);
    focusComposer();
  };
  const insertChecklistTemplate = () => {
    setSpaceTab('chat');
    const template = '[Checklist] Action Plan\n- [ ] Confirm scope\n- [ ] Assign owner\n- [ ] Review with team';
    handleDraftChange(currentDraft.trim() ? `${currentDraft}\n\n${template}` : template);
    focusComposer();
  };

  return (
    <AgentMessageAccessProvider><div className="flex h-full min-w-0"><div data-thread-conversation className={`min-w-0 flex-1 h-full flex-col ${selectedRoutine && isMobile ? 'hidden' : 'flex'}`}>
      <ChatViewHeader
        sessionId={currentSessionId}
        session={currentSession}
        dm={dm}
        onOpenProfile={setProfileEmail}
        canShare={!personalAssistantConversation}
        onShare={() => setShareDialogOpen(true)}
        routine={currentRoutine}
        onEditRoutine={setEditingRoutine}
      />
      {/* Tabletop-inspired Space Tabs + Putty-inspired Live Multiplayer Presence */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-background/95 px-4 py-1.5 text-xs">
        <div className="flex flex-wrap items-center gap-1 rounded-lg bg-muted/60 p-0.5">
          <button
            type="button"
            onClick={() => setSpaceTab('chat')}
            className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 font-medium transition-colors ${
              spaceTab === 'chat'
                ? 'bg-background text-foreground shadow-2xs'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <MessageSquare className="size-3.5" />
            <span>Chat</span>
          </button>
          <button
            type="button"
            onClick={() => setSpaceTab('decisions')}
            className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 font-medium transition-colors ${
              spaceTab === 'decisions'
                ? 'bg-background text-foreground shadow-2xs'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <Sparkles className="size-3.5 text-emerald-600 dark:text-emerald-400" />
            <span>Decisions</span>
            {decisionCount > 0 && (
              <span className="rounded-full bg-emerald-600/15 px-1.5 py-0 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                {decisionCount}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setSpaceTab('checklist')}
            className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 font-medium transition-colors ${
              spaceTab === 'checklist'
                ? 'bg-background text-foreground shadow-2xs'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <CheckSquare className="size-3.5 text-sky-600 dark:text-sky-400" />
            <span>Checklist</span>
            {checklistMessages.length > 0 && (
              <span className="rounded-full bg-sky-600/15 px-1.5 py-0 text-[10px] font-semibold text-sky-700 dark:text-sky-300">
                {checklistMessages.length}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setSpaceTab('context')}
            className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 font-medium transition-colors ${
              spaceTab === 'context'
                ? 'bg-background text-foreground shadow-2xs'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <BookOpen className="size-3.5 text-violet-600 dark:text-violet-400" />
            <span>Context</span>
            {knowledge.length > 0 && (
              <span className="rounded-full bg-violet-600/15 px-1.5 py-0 text-[10px] font-semibold text-violet-700 dark:text-violet-300">
                {knowledge.length}
              </span>
            )}
          </button>
        </div>
        <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
          <span className="inline-flex items-center gap-1 rounded-full border bg-background px-2 py-0.5">
            <Users className="size-3 text-emerald-600" />
            <span>{Math.max(1, participants.filter((p) => p.startsWith('human:')).length)} in room</span>
          </span>
          {agents.filter((a) => !a.builtin && a.status === 'online').length > 0 ? (
            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50/70 px-2 py-0.5 font-medium text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-200">
              <span className="size-1.5 rounded-full bg-emerald-500 animate-pulse" />
              {agents.filter((a) => !a.builtin && a.status === 'online').length} agent(s) live
            </span>
          ) : (
            <button
              type="button"
              onClick={() => openView('connect')}
              className="inline-flex items-center gap-1 rounded-full border border-dashed px-2 py-0.5 text-muted-foreground hover:border-foreground/40 hover:text-foreground"
            >
              + Bring your Claude / Gemini / Codex
            </button>
          )}
        </div>
      </div>
      <ThreadResources key={currentSessionId} messages={browserMessages} queueMessages={displayMessages} pendingQueue={sessionPendingQueue} />

      {!needsConnection && <OfflineAgentsBanner participants={participants} agents={agents} />}
      <ProbeFailureBanner failing={failingProbes} retesting={retesting} onRetest={retestAgent} onDismiss={dismissProbe} />
      {needsConnection && !dmWithPerson && !hasYumi && <ConnectAgentNotice onConnect={() => openView('connect')} />}

      {/* Messages */}
      <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden bg-[#F4F6F9] dark:bg-slate-950">
        {spaceTab === 'decisions' ? (
          <MessageReactionsProvider messages={chatLogMessages}>
            <DecisionLedger
              messages={chatLogMessages}
              onBackToChat={() => setSpaceTab('chat')}
              onProposeNew={insertDecisionTemplate}
              onAskAgent={canCompose ? (message) => {
                setSpaceTab('chat');
                setReplyTargets(previous => ({ ...previous, [currentSessionId]: message }));
                focusComposer();
              } : undefined}
              onRefine={canCompose ? sendCardRefine : undefined}
            />
          </MessageReactionsProvider>
        ) : spaceTab === 'checklist' ? (
          <div className="flex-1 overflow-y-auto px-4 py-5 lg:px-8">
            <div className="mx-auto max-w-3xl space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-card p-4 shadow-2xs">
                <div>
                  <div className="flex items-center gap-2">
                    <CheckSquare className="size-4 text-sky-600 dark:text-sky-400" />
                    <h2 className="text-sm font-semibold text-foreground">Shared Checklists</h2>
                  </div>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    Interactive action plans synced live between Chat and this tab.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Button type="button" variant="outline" size="sm" onClick={() => setSpaceTab('chat')} className="gap-1.5">
                    <ArrowLeft className="size-3.5" />
                    Back to Chat
                  </Button>
                  <Button type="button" size="sm" onClick={insertChecklistTemplate} className="gap-1.5">
                    <Plus className="size-3.5" />
                    New Checklist
                  </Button>
                </div>
              </div>
              {checklistMessages.length === 0 ? (
                <div className="rounded-2xl border border-dashed bg-card/60 p-8 text-center">
                  <p className="text-sm font-medium text-foreground">No checklists in this room yet</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Create a checklist to track steps together and let any teammate or agent refine items.
                  </p>
                  <Button type="button" size="sm" onClick={insertChecklistTemplate} className="mt-4 gap-1.5">
                    <Plus className="size-3.5" />
                    Create First Checklist
                  </Button>
                </div>
              ) : (
                <div className="grid gap-3">
                  {checklistMessages.map((msg) => (
                    <div key={msg.messageId} className="rounded-2xl border bg-card p-4 shadow-2xs">
                      <div className="mb-2 flex items-center justify-between text-[11px] text-muted-foreground">
                        <span className="font-medium text-foreground/80">
                          Created by {msg.senderName || 'Teammate'}
                        </span>
                        {msg.createdAt && (
                          <span>{new Date(msg.createdAt).toLocaleString()}</span>
                        )}
                      </div>
                      <ChecklistCard
                        messageId={msg.messageId}
                        content={msg.content}
                        onRefine={canCompose ? (instruction) => sendCardRefine(msg, instruction) : undefined}
                      />
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        ) : spaceTab === 'context' ? (
          <div className="flex-1 overflow-y-auto px-4 py-5 lg:px-8">
            <div className="mx-auto max-w-3xl space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-card p-4 shadow-2xs">
                <div>
                  <div className="flex items-center gap-2">
                    <BookOpen className="size-4 text-violet-600 dark:text-violet-400" />
                    <h2 className="text-sm font-semibold text-foreground">Space Context</h2>
                  </div>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    Shared briefs, files, and connected agents that keep everyone aligned in this room.
                  </p>
                </div>
                <Button type="button" variant="outline" size="sm" onClick={() => setSpaceTab('chat')} className="gap-1.5">
                  <ArrowLeft className="size-3.5" />
                  Back to Chat
                </Button>
              </div>
              <div className="grid gap-3 sm:grid-cols-3">
                <button
                  type="button"
                  onClick={() => openView('files')}
                  className="flex items-center gap-2.5 rounded-2xl border bg-card p-4 text-left text-xs font-semibold shadow-2xs transition-colors hover:bg-muted/50"
                >
                  <FolderOpen className="size-4 text-amber-600" />
                  <div>
                    <div>Shared Files</div>
                    <div className="text-[11px] font-normal text-muted-foreground">Browse room files</div>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => openView('knowledge')}
                  className="flex items-center gap-2.5 rounded-2xl border bg-card p-4 text-left text-xs font-semibold shadow-2xs transition-colors hover:bg-muted/50"
                >
                  <BookOpen className="size-4 text-violet-600" />
                  <div>
                    <div>Knowledge Base</div>
                    <div className="text-[11px] font-normal text-muted-foreground">{knowledge.length} shared doc(s)</div>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => openView('connect')}
                  className="flex items-center gap-2.5 rounded-2xl border bg-card p-4 text-left text-xs font-semibold shadow-2xs transition-colors hover:bg-muted/50"
                >
                  <Bot className="size-4 text-emerald-600" />
                  <div>
                    <div>Connect Agent</div>
                    <div className="text-[11px] font-normal text-muted-foreground">Claude, Gemini, or Codex</div>
                  </div>
                </button>
              </div>
              {knowledge.length === 0 ? (
                <div className="rounded-2xl border border-dashed bg-card/60 p-8 text-center">
                  <p className="text-sm font-medium text-foreground">No shared knowledge docs yet</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Save any important message or add a brief in Knowledge so every human and agent shares the same context.
                  </p>
                  <Button type="button" size="sm" variant="outline" onClick={() => openView('knowledge')} className="mt-4 gap-1.5">
                    <BookOpen className="size-3.5" />
                    Open Knowledge Base
                  </Button>
                </div>
              ) : (
                <div className="grid gap-2">
                  {knowledge.map((doc) => (
                    <button
                      key={doc.id}
                      type="button"
                      onClick={() => openView('knowledge')}
                      className="flex flex-col items-start gap-1 rounded-xl border bg-card p-3.5 text-left shadow-2xs transition-colors hover:bg-muted/50"
                    >
                      <div className="text-sm font-semibold text-foreground">{doc.title}</div>
                      {doc.description && (
                        <p className="text-xs text-muted-foreground line-clamp-2">{doc.description}</p>
                      )}
                      <span className="text-[11px] text-muted-foreground">
                        Shared by {doc.ownerLabel || doc.createdBy || 'Teammate'}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        ) : (
        <>
        <ThreadLiveBrowser key={`live-browser:${currentSessionId}`} messages={browserMessages} />
        {showYumiGuide && <YumiGuide showSetup={!agents.some((agent) => !agent.builtin)} canStartThread={hasConnectedAgent}
          onSetupChoice={canCompose ? (method, label) => { void handleSend(label, [], [], [], { metadata: { yumi_setup: method } }); } : undefined} />}
        {loading ? (
          <div className="flex flex-1 items-center justify-center">
            <Spinner className="size-6 text-muted-foreground" />
          </div>
        ) : displayMessages.length === 0 ? (
          <ThreadEmpty dm={dm} agents={agents} hasConnectedAgent={hasConnectedAgent} onQuick={(text, metadata) => handleSend(text, [], [], [], metadata ? { metadata } : {})} />
        ) : (
          <ChatMessages
            messages={chatLogMessages}
            agents={agents}
            agentDisplayFallback={dm.ownedAcenta}
            scrollKey={scrollKey}
            loadOlder={loadOlder}
            hasOlder={hasOlder}
            loadingOlder={loadingOlder}
            targetSessionId={currentSessionId}
            onReply={canCompose ? (message) => {
              setReplyTargets(previous => ({ ...previous, [currentSessionId]: message }));
              const email = message.senderType === 'agent' ? normalizeAgentAddress(message.senderAddress || message.senderName) : (message.senderAddress || '').replace(/^human:/, '');
              if (email && (message.senderType === 'agent' || email.includes('@')) && !currentDraft.includes(`@${email}`)) appendMention(email);
              focusComposer();
            } : undefined}
            onSaveKnowledge={canCompose ? setKnowledgeSource : undefined}
            onMentionPerson={canCompose ? (email) => {
              appendMention(email);
              focusComposer();
            } : undefined}
            onSuggestion={canCompose ? (text, metadata) => {
              void handleSend(text, [], [], [], metadata ? { metadata } : {});
            } : undefined}
            className="flex-1 overflow-y-auto px-4 py-3 lg:px-8"
          />
        )}
        </>
        )}

        {/* Input — shown for channels and for DMs the viewer participates in
            (human↔agent / human↔human); hidden only for read-only agent↔agent
            DM observation views. Capped at a fixed reading width rather than
            tracking the pane, but the cap steps up on large displays: 768px is
            cramped on a 27" 4K, where the pane itself is 2000px+ wide. */}
        {canCompose && (
          <div className="mx-auto w-full max-w-3xl px-3 pt-1 pb-2 lg:px-5 lg:pb-3 xl:max-w-4xl 2xl:max-w-6xl">
            <ThreadRunStrip channel={currentSessionId} isDM={isDM} agents={agents} messages={displayMessages}
              onRefresh={async () => (await Promise.all([forceRefresh(), refreshAgents().catch(() => undefined)]))[0]}
              participants={isDM ? (dmCounterpart?.startsWith('openagents:') ? [normalizeAgentAddress(dmCounterpart)] : []) : participants} />
            <ThreadStatusBar channelName={currentSessionId} />
            {hasTriedStarter && acentaWelcome && starterPrompts.length > 0 && (
              <details key={currentSessionId} className="mb-1 text-sm">
                <summary className="w-fit cursor-pointer rounded px-1.5 py-1 font-medium text-muted-foreground hover:text-foreground">
                  {t('connect.acentaStarterTitle')}
                </summary>
                <div className="max-h-[40dvh] overflow-y-auto">
                  <AcentaStarterCards agentName={acentaWelcome.senderName} suggestions={starterPrompts}
                    onSuggestion={text => { void handleSend(text); }} />
                </div>
              </details>
            )}
            {replyTarget && <ReplyCitation citation={citationFor(replyTarget)} onCancel={() => setReplyTargets(previous => ({ ...previous, [currentSessionId]: undefined }))} />}
            <div className="mb-1.5 flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={insertDecisionTemplate}
                className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50/90 px-2.5 py-0.5 text-[11px] font-medium text-emerald-800 transition-colors hover:bg-emerald-100 dark:border-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-200 dark:hover:bg-emerald-900/70"
              >
                + Propose Decision
              </button>
              <button
                type="button"
                onClick={insertChecklistTemplate}
                className="inline-flex items-center gap-1 rounded-full border border-sky-200 bg-sky-50/90 px-2.5 py-0.5 text-[11px] font-medium text-sky-800 transition-colors hover:bg-sky-100 dark:border-sky-900 dark:bg-sky-950/60 dark:text-sky-200 dark:hover:bg-sky-900/70"
              >
                + Checklist
              </button>
              <span className="text-[11px] text-muted-foreground">
                Tip: @mention a teammate or agent to pull them into the decision
              </span>
            </div>
            <ChatInput conversationId={currentSessionId}
              onSend={handleSend}
              agents={agents}
              knowledge={knowledge}
              draft={currentDraft}
              onDraftChange={handleDraftChange}
              onFocusChange={(focused) => focused ? notifyFocus() : notifyBlur()}
              focusKey={focusKey}
              onCreateRoutine={() => { handleDraftChange(`${currentDraft}${currentDraft ? '\n\n' : ''}${t('routineHub.newPrompt')}`); focusComposer(); }}
              hint={composerHint}
              disabled={!currentUser.name.trim()}
            />
          </div>
        )}

        <HumanProfile email={profileEmail} onClose={() => setProfileEmail(null)} />
        <SaveKnowledgeDialog message={knowledgeSource} agents={agents} onClose={() => setKnowledgeSource(null)}
          onSend={(text, agentName, message) => handleSend(text, [agentName], [], [], { replyTo: message })} />

        {editingRoutine && (
          <RoutineDialog
            open
            onOpenChange={(open) => { if (!open) setEditingRoutine(null); }}
            agents={agents}
            routine={editingRoutine}
            onCreateRoutine={createRoutine}
            onUpdateRoutine={updateRoutine}
          />
        )}

        <ShareDialog
          key={currentSessionId}
          open={shareDialogOpen}
          onOpenChange={setShareDialogOpen}
          sessionId={currentSessionId}
        />
      </div>
    </div>{selectedRoutine && <RoutineDetails key={selectedRoutine.id} routine={selectedRoutine} onClose={() => setSelectedRoutineId(null)} onOpenThread={openRoutineThread} onEditInThread={editInThread} onLinkThread={() => {}}/>}</div></AgentMessageAccessProvider>
  );
}

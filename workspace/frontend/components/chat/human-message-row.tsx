'use client';

import type { WorkspaceAgent, WorkspaceMessage, ApprovalRequest } from '@/lib/types';
import { Badge } from '@/components/ui/badge';
import { Bubble, BubbleContent } from '@/components/ui/bubble';
import { Message, MessageAvatar, MessageContent, MessageHeader } from '@/components/ui/message';
import { useWorkspace } from '@/lib/workspace-context';
import { useT } from '@/lib/i18n';
import { isMyAddress, myAddress } from '@/lib/dm';
import { humanMessageContent } from '@/lib/message-content';
import { ApprovalCard } from './approval-card';
import { ChecklistCard, isChecklist } from './checklist-card';
import { DecisionCard, isDecisionProposal } from './decision-card';
import { HumanAvatar } from './human-avatar';
import { LongMessageContent } from './long-message-content';
import { MessageAttachments, type MessageAttachment } from './message-attachments';
import { MessageAudience } from './message-audience';
import { SendStatus } from './send-status';
import { MessageReactions } from './message-reactions';
import { ReplyCitation, type ReplyCitationData } from './reply-citation';
import { Button } from '@/components/ui/button';
import { WithTooltip } from '@/components/ui/with-tooltip';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export interface HumanMessageRowProps {
  message: WorkspaceMessage;
  agents: WorkspaceAgent[];
  agentNames: string[];
  agentLabels: Record<string, string>;
  humanNames: Record<string, string>;
  selfMention?: string;
  timestamp: string | null;
  attachments: MessageAttachment[];
  approval: ApprovalRequest | null;
  onMentionPerson?: (email: string) => void;
  onReply?: (message: WorkspaceMessage) => void;
  onRecall?: (message: WorkspaceMessage) => Promise<void>;
}

// Everyone reads the same way: avatar + name + time on the left, like the
// agent turns. A shared workspace has several people in it, so your own turns
// stay in the same column as theirs rather than becoming right-aligned
// bubbles — the thread reads as one transcript.
export function HumanMessageRow({ message, agents, agentNames, agentLabels, humanNames, selfMention, timestamp, attachments, approval, onMentionPerson, onReply, onRecall }: HumanMessageRowProps) {
  const { currentUser } = useWorkspace();
  const t = useT();
  // In DMs the sender address identifies the viewer too — including legacy
  // conversations stored under the shared `human:user` address.
  const isCurrentUser = (!!message.senderId && message.senderId === currentUser.id)
    || (!!message.senderAddress && (message.sessionId || '').startsWith('dm:')
      && isMyAddress(message.senderAddress, myAddress(currentUser)));
  const senderEmail = [message.senderAddress?.replace(/^human:/, ''), message.senderId, message.metadata?.sender_email]
    .find((value): value is string => typeof value === 'string' && EMAIL.test(value));
  const mentionEmail = senderEmail;
  const seed = message.senderId || message.senderName || 'human';
  const displayName = isCurrentUser
    ? 'You'
    : ((mentionEmail && humanNames[mentionEmail.toLowerCase()]) || (message.senderName && message.senderName !== 'user' ? message.senderName : 'User'));
  const humanContent = humanMessageContent(message.content, attachments);
  const recalled = !!message.metadata.recalled;
  const canRecall = isCurrentUser && onRecall && !message.messageId.startsWith('optimistic-')
    && message.targetAgents?.length === 1 && message.targetAgents[0] === '__no_response__'
    && !message.metadata.routing_assignment && !message.metadata.approval_id
    && (message.metadata.routing_choice as { status?: string } | undefined)?.status !== 'assigned';

  return (
    <Message className={`gap-2.5 py-1.5 ${isCurrentUser ? 'flex-row-reverse' : ''}`}>
      <MessageAvatar className="self-start">
        <HumanAvatar email={senderEmail || (isCurrentUser ? currentUser.id : seed)} className="size-8" />
      </MessageAvatar>
      <MessageContent className={`gap-1 max-w-[78%] ${isCurrentUser ? 'items-end' : 'items-start'}`}>
        <MessageHeader className={`flex-wrap items-baseline gap-x-2 gap-y-1 ${isCurrentUser ? 'flex-row-reverse' : ''}`}>
          {onMentionPerson && mentionEmail ? (
            <WithTooltip label={t('peopleMessaging.mentionName', { name: displayName })}>
              <Button variant="link" onClick={() => onMentionPerson(mentionEmail.toLowerCase())}
                className="h-auto p-0 text-xs font-semibold text-foreground">
                {displayName}
              </Button>
            </WithTooltip>
          ) : <span className="text-xs font-semibold text-foreground">{displayName}</span>}
          {timestamp && <span className="text-[11px] font-normal text-muted-foreground">{timestamp}</span>}
          {/* v1.1 M5 — information vs execution in directed threads */}
          {message.metadata?.informational === true && (
            <WithTooltip label={t('brief.infoTagHint')}><Badge variant="outline">{t('brief.infoTag')}</Badge></WithTooltip>
          )}
          {message.metadata?.from_non_director === true && (
            <WithTooltip label={t('brief.nonDirectorHint')}><Badge variant="secondary">{t('brief.nonDirectorTag')}</Badge></WithTooltip>
          )}
        </MessageHeader>
        <Bubble
          variant="ghost"
          className={`w-fit max-w-full rounded-2xl px-3.5 py-2 shadow-2xs ${
            isCurrentUser
              ? 'rounded-tr-sm bg-emerald-50 text-slate-900 border border-emerald-200/80 dark:bg-emerald-950/60 dark:text-emerald-50 dark:border-emerald-800/60'
              : 'rounded-tl-sm bg-card text-foreground border border-border/80'
          }`}
        >
          <BubbleContent className="w-full overflow-visible [&_.markdown-content>*:last-child]:mb-0">
            {recalled ? <p className="text-xs text-muted-foreground italic">{t('messageReply.recalled')}</p> : approval ? <ApprovalCard approval={approval} /> : humanContent && isDecisionProposal(humanContent) ? (
              <DecisionCard
                messageId={message.messageId}
                content={humanContent}
                onAskAgent={onReply ? () => onReply(message) : undefined}
                onRefine={(instruction) => {
                  window.dispatchEvent(new CustomEvent('amp-card-refine', { detail: { message, instruction } }));
                }}
              />
            ) : humanContent && isChecklist(humanContent) ? (
              <ChecklistCard
                messageId={message.messageId}
                content={humanContent}
                onAskAgent={onReply ? () => onReply(message) : undefined}
                onRefine={(instruction) => {
                  window.dispatchEvent(new CustomEvent('amp-card-refine', { detail: { message, instruction } }));
                }}
              />
            ) : <>
              <ReplyCitation citation={message.metadata.reply_to as ReplyCitationData | undefined} />
              {humanContent && <LongMessageContent content={humanContent} agentNames={agentNames} agentLabels={agentLabels} humanNames={humanNames} selfMention={selfMention} />}
              <MessageAttachments items={attachments} />
            </>}
          </BubbleContent>
        </Bubble>
        {!approval && !recalled && <MessageAudience message={message} isSender={isCurrentUser} agents={agents} />}
        {isCurrentUser && <SendStatus message={message} />}
        {!approval && !recalled && <MessageReactions messageId={message.messageId}
          onReply={onReply ? () => onReply(message) : undefined}
          onRecall={canRecall ? () => onRecall(message) : undefined} />}
      </MessageContent>
    </Message>
  );
}

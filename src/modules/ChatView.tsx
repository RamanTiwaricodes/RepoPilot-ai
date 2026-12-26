import React, { useEffect, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Bot, MessageSquareCode, Send, Trash2, User } from 'lucide-react';
import { AnalysisResponse, ChatTurn } from '../types/repo';
import { api } from '../lib/api';
import {
  AINotConfiguredNotice,
  Button,
  Card,
  EmptyState,
  OriginBadge,
  SectionHeader,
} from '../components/ui/Primitives';

interface ChatViewProps {
  analysis: AnalysisResponse | null;
  messages: ChatTurn[];
  onMessagesChange: React.Dispatch<React.SetStateAction<ChatTurn[]>>;
}

const STARTER_PROMPTS = [
  'What are the main entry points and how do they connect?',
  'Summarize the key dependencies and what each is used for.',
  'Which static bug or security findings should be prioritized first?',
  'How would a new contributor get started reading this repo?',
  'What testing or CI configuration exists in this repository?',
];

export function ChatView({ analysis, messages, onMessagesChange }: ChatViewProps) {
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, sending]);

  if (!analysis) {
    return (
      <EmptyState
        icon={<MessageSquareCode className="h-5 w-5" />}
        title="Repository Chat ready"
        description="Analyze a public GitHub repository first so RepoPilot AI can ground every answer in its real file tree, manifests, and sampled source code."
      />
    );
  }

  const sendMessage = async (textOverride?: string) => {
    const question = (textOverride ?? input).trim();
    if (!question || sending) return;
    if (!textOverride) setInput('');

    const userTurn: ChatTurn = {
      id: `u-${Date.now()}`,
      role: 'user',
      content: question,
      timestamp: new Date().toISOString(),
    };
    onMessagesChange((prev) => [...prev, userTurn]);
    setSending(true);

    try {
      const apiHistory = messages
        .filter((m) => !m.error)
        .slice(-10)
        .map((m) => ({ role: m.role, content: m.content }));
      const res = await api.chat(analysis.metadata.htmlUrl, question, apiHistory, analysis.analysisId);
      onMessagesChange((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          content: res.text,
          provider: res.provider,
          model: res.model,
          timestamp: new Date().toISOString(),
        },
      ]);
    } catch (err) {
      onMessagesChange((prev) => [
        ...prev,
        {
          id: `e-${Date.now()}`,
          role: 'assistant',
          content: err instanceof Error ? err.message : 'Failed to generate answer.',
          timestamp: new Date().toISOString(),
          error: true,
        },
      ]);
    } finally {
      setSending(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  };

  return (
    <div className="flex flex-col h-[calc(100vh-128px)] min-h-[520px]">
      <SectionHeader
        icon={<MessageSquareCode className="h-4 w-4" />}
        title="Repository Chat"
        subtitle={`Grounded Q&A against ${analysis.metadata.fullName} (${analysis.stats.sampledSourceFiles} sampled files)`}
        badge={<OriginBadge origin="ai-suggestion" />}
        actions={
          messages.length > 0 && (
            <Button variant="ghost" size="sm" onClick={() => onMessagesChange([])}>
              <Trash2 className="h-3.5 w-3.5" />
              Clear Chat
            </Button>
          )
        }
      />

      {!analysis.aiStatus.configured && (
        <div className="mb-4">
          <AINotConfiguredNotice compact />
        </div>
      )}

      <Card className="flex-1 flex flex-col p-0 overflow-hidden min-h-0">
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {messages.length === 0 ? (
            <div className="py-10 max-w-2xl mx-auto text-center space-y-5">
              <div className="h-11 w-11 rounded-lg border border-line bg-subtle flex items-center justify-center mx-auto text-accent">
                <Bot className="h-5 w-5" />
              </div>
              <div>
                <h2 className="font-display text-base font-semibold text-fg">
                  Ask anything about {analysis.metadata.fullName}
                </h2>
                <p className="mt-1 text-xs text-fg-muted">
                  Answers cite exact repository file paths and explicitly note when evidence is unavailable.
                </p>
              </div>
              <div className="flex flex-wrap justify-center gap-2">
                {STARTER_PROMPTS.map((prompt) => (
                  <button
                    key={prompt}
                    disabled={!analysis.aiStatus.configured || sending}
                    onClick={() => sendMessage(prompt)}
                    className="rounded-md border border-line bg-subtle/60 px-3 py-1.5 text-xs text-fg-muted hover:border-accent/50 hover:text-fg disabled:opacity-45 disabled:cursor-not-allowed transition-colors"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex gap-3 ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                {msg.role === 'assistant' && (
                  <div className="h-7 w-7 rounded-md bg-accent text-white flex items-center justify-center shrink-0">
                    <Bot className="h-4 w-4" />
                  </div>
                )}
                <div
                  className={`max-w-[85%] rounded-lg px-3.5 py-2.5 text-sm border ${
                    msg.role === 'user'
                      ? 'bg-accent-soft border-accent/25 text-fg'
                      : msg.error
                        ? 'bg-danger/10 border-danger/30 text-danger'
                        : 'bg-subtle/60 border-line text-fg'
                  }`}
                >
                  {msg.role === 'assistant' && !msg.error ? (
                    <>
                      <div className="md-prose">
                        <ReactMarkdown remarkPlugins={[remarkGfm]}>{msg.content}</ReactMarkdown>
                      </div>
                      {msg.provider && (
                        <div className="mt-2 pt-2 border-t border-line text-[10px] font-mono text-fg-subtle">
                          AI Suggestion · {msg.provider} · {msg.model}
                        </div>
                      )}
                    </>
                  ) : (
                    <div className="whitespace-pre-wrap leading-relaxed">{msg.content}</div>
                  )}
                </div>
                {msg.role === 'user' && (
                  <div className="h-7 w-7 rounded-md bg-subtle border border-line flex items-center justify-center shrink-0 text-fg-muted">
                    <User className="h-4 w-4" />
                  </div>
                )}
              </div>
            ))
          )}
          {sending && (
            <div className="flex gap-2.5 items-center text-xs text-fg-muted">
              <div className="h-7 w-7 rounded-md bg-accent-soft text-accent flex items-center justify-center">
                <Bot className="h-4 w-4 animate-pulse" />
              </div>
              Analyzing repository context…
            </div>
          )}
          <div ref={endRef} />
        </div>

        <div className="p-3 border-t border-line bg-subtle/40 flex items-end gap-2">
          <textarea
            rows={1}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            disabled={!analysis.aiStatus.configured || sending}
            placeholder={
              analysis.aiStatus.configured
                ? 'Ask a grounded question about this codebase… (Enter to send)'
                : 'Configure a server-side AI key in .env to enable repository chat'
            }
            className="flex-1 resize-none rounded-md border border-line bg-card px-3 py-2 text-sm text-fg placeholder:text-fg-subtle focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/15 disabled:opacity-50"
          />
          <Button
            onClick={() => sendMessage()}
            loading={sending}
            disabled={!analysis.aiStatus.configured || !input.trim()}
            className="shrink-0 h-9 px-3.5"
            aria-label="Send message"
          >
            <Send className="h-4 w-4" />
          </Button>
        </div>
      </Card>
    </div>
  );
}

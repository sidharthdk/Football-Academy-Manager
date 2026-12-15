import { useState, type FormEvent } from 'react';
import { ExternalLink, MessageSquare, Send } from 'lucide-react';
import { useSession } from '@/app/session';
import {
  getReferenceData,
  listMessageLogs,
  listMessageTemplates,
  listPlayers,
  sendCommunication,
} from '@/data/api';
import { useResource } from '@/hooks/useResource';
import { formatDateTime } from '@/lib/format';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { PageHeader, Panel } from '@/components/ui/Layout';
import { Select, type SelectOption } from '@/components/ui/Select';
import { EmptyState, ErrorState, SkeletonRows } from '@/components/ui/States';
import { TextField } from '@/components/ui/TextField';
import { useToast } from '@/components/ui/Toast';
import type { MessageChannel } from '@/types/domain';
import type { SendCommunicationResult } from '@/types/views';

const CHANNEL_OPTIONS: SelectOption[] = [
  { value: 'whatsapp', label: 'WhatsApp' },
  { value: 'sms', label: 'SMS' },
  { value: 'email', label: 'Email' },
];

export function CommunicationsPage() {
  const { user, role } = useSession();
  const toast = useToast();

  const refRes = useResource(`reference:${user.id}`, (signal) => getReferenceData(signal));
  const templatesRes = useResource(`comm-templates:${user.id}`, (signal) => listMessageTemplates(signal));
  const logsRes = useResource(`comm-logs:${user.id}`, (signal) => listMessageLogs({ limit: 40 }, signal));

  const [targetMode, setTargetMode] = useState<'squad' | 'player'>('squad');
  const [squadId, setSquadId] = useState('');
  const [playerQuery, setPlayerQuery] = useState('');
  const [studentId, setStudentId] = useState('');
  const [channel, setChannel] = useState<MessageChannel>('whatsapp');
  const [templateId, setTemplateId] = useState('none');
  const [body, setBody] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [lastResult, setLastResult] = useState<SendCommunicationResult | null>(null);

  const playersRes = useResource(
    targetMode === 'player' ? `comm-players:${user.id}:${playerQuery.trim()}` : 'comm-players:idle',
    (signal) =>
      targetMode === 'player'
        ? listPlayers({ q: playerQuery.trim() || undefined, limit: 25 }, signal)
        : Promise.resolve({ items: [], total: 0, page: 1, pageSize: 25 }),
  );

  const squads = refRes.data?.squads ?? [];
  const templates = templatesRes.data ?? [];
  const logs = logsRes.data?.items ?? [];
  const players = playersRes.data?.items ?? [];

  const activeSquadId = squadId || squads[0]?.id || '';

  function handleTemplateChange(nextTplId: string) {
    setTemplateId(nextTplId);
    if (nextTplId === 'none') return;
    const tpl = templates.find((t) => t.id === nextTplId);
    if (tpl) {
      setChannel(tpl.channel);
      const selectedSquad = squads.find((s) => s.id === activeSquadId);
      const rendered = tpl.bodyTemplate
        .replace(/\{\{squad\}\}/g, selectedSquad?.name ?? 'Squad')
        .replace(/\{\{ground\}\}/g, 'the assigned ground')
        .replace(/\{\{time\}\}/g, 'scheduled time');
      setBody(rendered);
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (targetMode === 'squad' && !activeSquadId) {
      setSubmitError('Select a squad.');
      return;
    }
    if (targetMode === 'player' && !studentId) {
      setSubmitError('Select a player.');
      return;
    }
    if (body.trim().length < 3) {
      setSubmitError('Enter a message (at least 3 characters).');
      return;
    }

    setSubmitting(true);
    setSubmitError(null);
    try {
      const res = await sendCommunication({
        channel,
        templateId: templateId === 'none' ? undefined : templateId,
        squadId: targetMode === 'squad' ? activeSquadId : undefined,
        studentId: targetMode === 'player' ? studentId : undefined,
        body: body.trim(),
      });
      setLastResult(res);
      toast.success('Notice logged', res.summary);
      logsRes.reload();
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Could not log notice.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Communication Centre"
        description={
          role === 'coach'
            ? 'Send squad updates to parents in your assigned squads and keep a communication log.'
            : 'Prepare squad announcements or guardian notices and maintain a complete sent log.'
        }
      />

      <div className="grid items-start gap-6 lg:grid-cols-12">
        <Panel
          className="lg:col-span-5"
          title="Compose notice"
          titleId="compose-notice-heading"
          description="Logs the message and generates WhatsApp, SMS or email launch links."
          bodyClassName="p-5 space-y-4"
        >
          <form onSubmit={handleSubmit} noValidate className="space-y-4">
            {submitError && (
              <div role="alert" className="rounded-control border border-error/30 bg-error-subtle px-3.5 py-2.5 text-table text-error-ink">
                {submitError}
              </div>
            )}

            <div className="grid grid-cols-2 gap-2">
              <Button
                type="button"
                variant={targetMode === 'squad' ? 'primary' : 'secondary'}
                onClick={() => setTargetMode('squad')}
              >
                Entire squad
              </Button>
              <Button
                type="button"
                variant={targetMode === 'player' ? 'primary' : 'secondary'}
                onClick={() => setTargetMode('player')}
              >
                Single player
              </Button>
            </div>

            {targetMode === 'squad' ? (
              <Select
                label="Target squad"
                name="squadId"
                value={activeSquadId}
                onValueChange={setSquadId}
                options={squads.map((s) => ({ value: s.id, label: `${s.name} (${s.ageGroup})` }))}
              />
            ) : (
              <div className="space-y-3">
                <TextField
                  label="Find player"
                  name="playerQuery"
                  value={playerQuery}
                  onChange={(e) => setPlayerQuery(e.target.value)}
                  placeholder="Type name or code…"
                />
                <Select
                  label="Player"
                  name="studentId"
                  value={studentId}
                  onValueChange={setStudentId}
                  placeholder={playersRes.status === 'loading' ? 'Loading…' : 'Select player…'}
                  options={players.map((p) => ({ value: p.id, label: `${p.fullName} (${p.squadName})` }))}
                />
              </div>
            )}

            <div className="grid gap-4 sm:grid-cols-2">
              <Select
                label="Channel"
                name="channel"
                value={channel}
                onValueChange={(v) => setChannel(v as MessageChannel)}
                options={CHANNEL_OPTIONS}
              />
              <Select
                label="Template"
                name="templateId"
                value={templateId}
                onValueChange={handleTemplateChange}
                options={[
                  { value: 'none', label: 'Custom message' },
                  ...templates.map((t) => ({ value: t.id, label: t.title })),
                ]}
              />
            </div>

            <div>
              <label htmlFor="comm-body" className="mb-1.5 block text-label text-ink">
                Message
              </label>
              <textarea
                id="comm-body"
                rows={4}
                value={body}
                onChange={(e) => setBody(e.target.value)}
                placeholder="Write a clear message for parents and guardians…"
                className="w-full rounded-control border border-line bg-surface p-3 text-body text-ink placeholder:text-ink-tertiary focus:border-accent focus:outline-none focus:ring-3 focus:ring-accent/20 sm:text-table"
              />
            </div>

            <Button
              type="submit"
              variant="primary"
              className="w-full"
              loading={submitting}
              icon={<Send className="size-4" aria-hidden="true" />}
            >
              {submitting ? 'Preparing links…' : 'Log & prepare launch links'}
            </Button>
          </form>

          {lastResult && (
            <div className="border-t border-line-subtle pt-4">
              <p className="text-label font-medium text-ink">{lastResult.summary}</p>
              <ul className="mt-2.5 max-h-56 space-y-1.5 overflow-y-auto">
                {lastResult.launchLinks.map((lnk, idx) => (
                  <li key={`${lnk.recipient}-${idx}`} className="flex items-center justify-between gap-2 rounded-control border border-line-subtle bg-surface-muted px-3 py-2">
                    <div className="min-w-0">
                      <p className="truncate text-meta font-medium text-ink">{lnk.recipientName}</p>
                      <p className="truncate text-meta text-ink-secondary">{lnk.playerName}</p>
                    </div>
                    <a
                      href={lnk.url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex shrink-0 items-center gap-1 text-meta font-medium text-accent-ink hover:underline"
                    >
                      Open
                      <ExternalLink className="size-3" aria-hidden="true" />
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </Panel>

        <Panel
          className="lg:col-span-7"
          title="Sent communication log"
          titleId="comm-logs-heading"
          description={logsRes.data ? `${logsRes.data.total} logged message(s)` : 'Recent academy notices'}
        >
          {logsRes.status === 'loading' ? (
            <SkeletonRows rows={6} label="Loading sent logs" />
          ) : logsRes.status === 'error' ? (
            <ErrorState title="Could not load logs" error={logsRes.error} onRetry={logsRes.reload} />
          ) : logs.length === 0 ? (
            <EmptyState
              icon={<MessageSquare className="size-5" />}
              title="No messages logged yet"
              description="Prepared squad updates and parent reminders will appear here."
            />
          ) : (
            <ul className="divide-y divide-line-subtle">
              {logs.map((m) => (
                <li key={m.id} className="space-y-1 px-4 py-3.5 sm:px-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-table font-medium text-ink">
                        {m.guardianName ?? m.recipient}
                      </span>
                      {m.squadName && <Badge tone="neutral" dot={false}>{m.squadName}</Badge>}
                      <Badge tone="accent" dot={false}>{m.channel.toUpperCase()}</Badge>
                    </div>
                    <span className="tabular text-meta text-ink-secondary">{formatDateTime(m.sentAt)}</span>
                  </div>
                  <p className="text-table text-ink">{m.renderedBody}</p>
                  <p className="text-meta text-ink-secondary">
                    {m.playerName ? `Player: ${m.playerName} · ` : ''}Logged by {m.sentByName}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </div>
  );
}

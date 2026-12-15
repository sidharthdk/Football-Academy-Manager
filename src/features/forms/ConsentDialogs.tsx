import { useState, type FormEvent } from 'react';
import { Check, Copy, ExternalLink } from 'lucide-react';
import { createConsentRequest, getConsentEvents, listPlayers } from '@/data/api';
import { useResource } from '@/hooks/useResource';
import { formatDateTime } from '@/lib/format';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { Select } from '@/components/ui/Select';
import { EmptyState, ErrorState, SkeletonRows } from '@/components/ui/States';
import { TextField } from '@/components/ui/TextField';
import { useToast } from '@/components/ui/Toast';
import type { ConsentTemplate } from '@/types/domain';

export function SendConsentDialog({
  open,
  onOpenChange,
  templates,
  onSent,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  templates: ConsentTemplate[];
  onSent: () => void;
}) {
  const toast = useToast();
  const [playerQuery, setPlayerQuery] = useState('');
  const [studentId, setStudentId] = useState('');
  const [templateId, setTemplateId] = useState(templates[0]?.id ?? '');
  const [expiresInDays, setExpiresInDays] = useState('14');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [createdShareUrl, setCreatedShareUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const playersRes = useResource(open ? `consent-players:${playerQuery.trim()}` : 'consent-players:closed', (signal) =>
    open
      ? listPlayers({ q: playerQuery.trim() || undefined, limit: 30 }, signal)
      : Promise.resolve({ items: [], total: 0, page: 1, pageSize: 30 }),
  );
  const players = playersRes.data?.items ?? [];

  function handleClose(next: boolean) {
    if (submitting) return;
    if (!next) {
      setStudentId('');
      setPlayerQuery('');
      setCreatedShareUrl(null);
      setSubmitError(null);
      setCopied(false);
    }
    onOpenChange(next);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!studentId || !templateId) {
      setSubmitError('Select a player and consent template.');
      return;
    }
    setSubmitting(true);
    setSubmitError(null);
    try {
      const res = await createConsentRequest({
        studentId,
        templateId,
        expiresInDays: Math.min(60, Math.max(1, Number(expiresInDays) || 14)),
      });
      const fullUrl = `${window.location.origin}${res.sharePath}`;
      setCreatedShareUrl(fullUrl);
      toast.success('Consent link ready', `Created ${res.record.templateTitle} for ${res.record.playerName}.`);
      onSent();
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Could not create consent link.');
    } finally {
      setSubmitting(false);
    }
  }

  async function copyLink() {
    if (!createdShareUrl) return;
    try {
      await navigator.clipboard.writeText(createdShareUrl);
      setCopied(true);
      toast.success('Link copied', 'Share this link directly with the parent or guardian.');
    } catch {
      toast.error('Copy failed', 'Select and copy the URL manually.');
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={handleClose}
      title={createdShareUrl ? 'Guardian consent link ready' : 'Send consent request'}
      description={
        createdShareUrl
          ? 'The raw link is shown once for sharing. Only its cryptographic hash is stored in the database.'
          : 'Creates a versioned, single-use guardian consent link valid for a limited number of days.'
      }
      size="md"
      dismissible={!submitting}
      footer={
        createdShareUrl ? (
          <Button variant="primary" onClick={() => handleClose(false)}>Done</Button>
        ) : (
          <>
            <Button onClick={() => handleClose(false)} disabled={submitting}>Cancel</Button>
            <Button type="submit" form="send-consent-form" variant="primary" loading={submitting}>
              {submitting ? 'Generating link…' : 'Generate consent link'}
            </Button>
          </>
        )
      }
    >
      {createdShareUrl ? (
        <div className="space-y-4">
          <div className="rounded-control border border-line-subtle bg-surface-muted p-3.5">
            <p className="text-meta text-ink-secondary">Guardian link</p>
            <p className="mt-1 break-all font-mono text-meta text-ink">{createdShareUrl}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="primary"
              icon={copied ? <Check className="size-3.5" aria-hidden="true" /> : <Copy className="size-3.5" aria-hidden="true" />}
              onClick={() => void copyLink()}
            >
              {copied ? 'Copied' : 'Copy link'}
            </Button>
            <a
              href={createdShareUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex h-8 items-center gap-1.5 rounded-control border border-line bg-surface px-3 text-label font-medium text-ink hover:bg-fill"
            >
              <ExternalLink className="size-3.5" aria-hidden="true" />
              Open preview
            </a>
          </div>
        </div>
      ) : (
        <form id="send-consent-form" onSubmit={handleSubmit} noValidate className="space-y-4">
          {submitError && (
            <div role="alert" className="rounded-control border border-error/30 bg-error-subtle px-3.5 py-2.5 text-table text-error-ink">
              {submitError}
            </div>
          )}
          <TextField
            label="Find player"
            name="playerQuery"
            value={playerQuery}
            onChange={(e) => setPlayerQuery(e.target.value)}
            placeholder="Type player name or code…"
          />
          <Select
            label="Player"
            name="studentId"
            value={studentId}
            onValueChange={setStudentId}
            placeholder={playersRes.status === 'loading' ? 'Loading players…' : 'Select player…'}
            options={players.map((p) => ({ value: p.id, label: `${p.fullName} (${p.squadName})` }))}
          />
          <Select
            label="Consent template"
            name="templateId"
            value={templateId}
            onValueChange={setTemplateId}
            options={templates.map((t) => ({ value: t.id, label: `${t.title} (${t.version})` }))}
          />
          <TextField
            label="Link valid for (days)"
            name="expiresInDays"
            type="number"
            min="1"
            max="60"
            value={expiresInDays}
            onChange={(e) => setExpiresInDays(e.target.value)}
          />
        </form>
      )}
    </Dialog>
  );
}

export function ConsentHistoryDialog({
  open,
  onOpenChange,
  consentId,
  title,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  consentId: string;
  title: string;
}) {
  const eventsRes = useResource(open ? `consent-events:${consentId}` : 'consent-events:closed', (signal) =>
    open ? getConsentEvents(consentId, signal) : Promise.resolve([]),
  );
  const events = eventsRes.data ?? [];

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="Consent audit timeline"
      description={title}
      size="md"
      footer={<Button onClick={() => onOpenChange(false)}>Close</Button>}
    >
      {eventsRes.status === 'loading' ? (
        <SkeletonRows rows={4} label="Loading consent timeline" />
      ) : eventsRes.status === 'error' ? (
        <ErrorState title="Could not load history" error={eventsRes.error} onRetry={eventsRes.reload} />
      ) : events.length === 0 ? (
        <EmptyState title="No events recorded" />
      ) : (
        <ol className="divide-y divide-line-subtle rounded-control border border-line-subtle">
          {events.map((ev) => (
            <li key={ev.id} className="px-3.5 py-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-table font-medium capitalize text-ink">{ev.eventType}</span>
                <span className="tabular text-meta text-ink-secondary">{formatDateTime(ev.createdAt)}</span>
              </div>
              <p className="mt-0.5 text-meta text-ink-secondary">Actor: {ev.actorType}</p>
              {ev.reason && <p className="mt-0.5 text-meta text-ink">Reason: {ev.reason}</p>}
            </li>
          ))}
        </ol>
      )}
    </Dialog>
  );
}

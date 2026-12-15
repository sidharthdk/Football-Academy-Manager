import { useState, type FormEvent } from 'react';
import { createAssessment, listPlayers, updateAssessment } from '@/data/api';
import { useResource } from '@/hooks/useResource';
import { todayISO } from '@/lib/format';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { Select, type SelectOption } from '@/components/ui/Select';
import { TextField } from '@/components/ui/TextField';
import { useToast } from '@/components/ui/Toast';
import type { PlayerAssessment } from '@/types/domain';

const SCORE_OPTIONS: SelectOption[] = [
  { value: 'unset', label: 'Not scored' },
  { value: '1', label: '1 — Developing' },
  { value: '2', label: '2 — Emerging' },
  { value: '3', label: '3 — Consistent' },
  { value: '4', label: '4 — Strong' },
  { value: '5', label: '5 — Standout' },
];

export function AssessmentDialog({
  open,
  onOpenChange,
  editing,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editing: PlayerAssessment | null;
  onSaved: () => void;
}) {
  const toast = useToast();
  const [playerQuery, setPlayerQuery] = useState('');
  const [studentId, setStudentId] = useState(editing?.studentId ?? '');
  const [termLabel, setTermLabel] = useState(editing?.termLabel ?? 'Term 2 · 2026');
  const [assessedOn, setAssessedOn] = useState(editing?.assessedOn ?? todayISO());
  const [tech, setTech] = useState(editing?.technicalScore ? String(editing.technicalScore) : '3');
  const [tact, setTact] = useState(editing?.tacticalScore ? String(editing.tacticalScore) : '3');
  const [phys, setPhys] = useState(editing?.physicalScore ? String(editing.physicalScore) : '3');
  const [att, setAtt] = useState(editing?.attitudeScore ? String(editing.attitudeScore) : '4');
  const [strengths, setStrengths] = useState(editing?.strengths ?? '');
  const [areasToImprove, setAreasToImprove] = useState(editing?.areasToImprove ?? '');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const playersRes = useResource(
    open && !editing ? `dev-players:${playerQuery.trim()}` : 'dev-players:closed',
    (signal) =>
      open && !editing
        ? listPlayers({ q: playerQuery.trim() || undefined, limit: 30 }, signal)
        : Promise.resolve({ items: [], total: 0, page: 1, pageSize: 30 }),
  );
  const players = playersRes.data?.items ?? [];

  const parseScore = (v: string) => (v === 'unset' ? undefined : Number(v));

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if ((!editing && !studentId) || !termLabel.trim() || !assessedOn) {
      setSubmitError('Select player, term label and assessment date.');
      return;
    }

    setSubmitting(true);
    setSubmitError(null);
    try {
      if (editing) {
        const updated = await updateAssessment(editing.id, {
          termLabel: termLabel.trim(),
          assessedOn,
          technicalScore: parseScore(tech) ?? null,
          tacticalScore: parseScore(tact) ?? null,
          physicalScore: parseScore(phys) ?? null,
          attitudeScore: parseScore(att) ?? null,
          strengths: strengths.trim() || null,
          areasToImprove: areasToImprove.trim() || null,
        });
        toast.success('Evaluation updated', `${updated.playerName} (${updated.termLabel})`);
      } else {
        const created = await createAssessment({
          studentId,
          termLabel: termLabel.trim(),
          assessedOn,
          technicalScore: parseScore(tech),
          tacticalScore: parseScore(tact),
          physicalScore: parseScore(phys),
          attitudeScore: parseScore(att),
          strengths: strengths.trim() || undefined,
          areasToImprove: areasToImprove.trim() || undefined,
        });
        toast.success('Evaluation saved', `${created.playerName} (${created.termLabel})`);
      }
      onOpenChange(false);
      onSaved();
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Could not save evaluation.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(n) => !submitting && onOpenChange(n)}
      title={editing ? `Edit evaluation · ${editing.playerName}` : 'Add player evaluation'}
      description="Coaches can assess players enrolled in their assigned squads."
      size="md"
      dismissible={!submitting}
      footer={
        <>
          <Button onClick={() => onOpenChange(false)} disabled={submitting}>Cancel</Button>
          <Button type="submit" form="assessment-form" variant="primary" loading={submitting}>
            {submitting ? 'Saving…' : 'Save evaluation'}
          </Button>
        </>
      }
    >
      <form id="assessment-form" onSubmit={handleSubmit} noValidate className="space-y-4">
        {submitError && (
          <div role="alert" className="rounded-control border border-error/30 bg-error-subtle px-3.5 py-2.5 text-table text-error-ink">
            {submitError}
          </div>
        )}

        {!editing && (
          <>
            <TextField
              label="Find player"
              name="playerQuery"
              value={playerQuery}
              onChange={(e) => setPlayerQuery(e.target.value)}
              placeholder="Search name or code…"
            />
            <Select
              label="Player"
              name="studentId"
              value={studentId}
              onValueChange={setStudentId}
              placeholder={playersRes.status === 'loading' ? 'Loading players…' : 'Select player…'}
              options={players.map((p) => ({ value: p.id, label: `${p.fullName} (${p.squadName})` }))}
            />
          </>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label="Term label" name="termLabel" value={termLabel} onChange={(e) => setTermLabel(e.target.value)} />
          <TextField label="Assessed on" name="assessedOn" type="date" value={assessedOn} onChange={(e) => setAssessedOn(e.target.value)} />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Select label="Technical (1–5)" name="technicalScore" value={tech} onValueChange={setTech} options={SCORE_OPTIONS} />
          <Select label="Tactical (1–5)" name="tacticalScore" value={tact} onValueChange={setTact} options={SCORE_OPTIONS} />
          <Select label="Physical (1–5)" name="physicalScore" value={phys} onValueChange={setPhys} options={SCORE_OPTIONS} />
          <Select label="Attitude (1–5)" name="attitudeScore" value={att} onValueChange={setAtt} options={SCORE_OPTIONS} />
        </div>

        <TextField label="Key strengths" optional name="strengths" value={strengths} onChange={(e) => setStrengths(e.target.value)} placeholder="e.g. Composed first touch under pressure" />
        <TextField label="Focus areas" optional name="areasToImprove" value={areasToImprove} onChange={(e) => setAreasToImprove(e.target.value)} placeholder="e.g. Weak-foot scanning before receiving" />
      </form>
    </Dialog>
  );
}

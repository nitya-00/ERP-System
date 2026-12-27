import { useState } from "react";
import { useApp } from "../../store/AppContext";
import { DEFAULT_GRADE_BANDS, type GradeBand } from "../../data/db";
import { Card, Icon } from "../../components/ui";

type DraftBand = { label: string; min: string; gpa: string };

const toDraft = (bands: GradeBand[]): DraftBand[] =>
  [...bands]
    .sort((a, b) => b.minPercent - a.minPercent)
    .map((b) => ({ label: b.label, min: String(b.minPercent), gpa: b.gpa == null ? "" : String(b.gpa) }));

/**
 * The school's grading configuration. The API grades every saved mark from the
 * active scale, so editing a band here changes report-card letters at once;
 * with no custom scale the built-in default applies.
 */
export function GradeScaleEditor() {
  const { gradeScale, saveGradeScale, resetGradeScale } = useApp();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState("");
  const [bands, setBands] = useState<DraftBand[]>([]);
  const [busy, setBusy] = useState(false);

  const shown = gradeScale ?? DEFAULT_GRADE_BANDS;

  const startEditing = () => {
    setBands(toDraft(shown));
    setName(gradeScale ? "School grading scale" : "School grading scale");
    setEditing(true);
  };

  const update = (index: number, patch: Partial<DraftBand>) =>
    setBands((rows) => rows.map((row, i) => (i === index ? { ...row, ...patch } : row)));

  const save = async () => {
    const payload = {
      name: name.trim() || "School grading scale",
      bands: bands
        .map((b) => ({
          label: b.label.trim(),
          minPercent: Number(b.min),
          gpa: b.gpa.trim() === "" ? null : Number(b.gpa),
        }))
        .filter((b) => b.label !== "" && Number.isFinite(b.minPercent)),
    };
    if (payload.bands.length === 0) return;
    setBusy(true);
    try {
      await saveGradeScale(payload);
      setEditing(false);
    } catch {
      /* the context already surfaced the API's message as a toast */
    } finally {
      setBusy(false);
    }
  };

  const reset = async () => {
    if (!window.confirm("Reset to the default grading scale?")) return;
    setBusy(true);
    try {
      await resetGradeScale();
      setEditing(false);
    } catch {
      /* toast already shown */
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card
      title="Grading scale"
      sub={
        gradeScale
          ? "Custom scale — grades derive from these bands"
          : "Using the built-in default — define a custom scale to change report-card grades"
      }
      right={
        !editing && (
          <div className="flex" style={{ gap: 8 }}>
            <button className="btn btn-outline btn-sm" onClick={startEditing}>
              <Icon name="edit" size={14} /> Customize
            </button>
            {gradeScale && (
              <button className="btn btn-outline btn-sm" onClick={reset} disabled={busy}>
                Reset
              </button>
            )}
          </div>
        )
      }
    >
      {!editing ? (
        <>
          <div className="flex" style={{ flexWrap: "wrap", gap: 8 }}>
            {shown.map((b) => (
              <span key={b.label} className="badge b-gray plain">
                <b>{b.label}</b>&nbsp;≥ {b.minPercent}%
                {b.gpa != null ? ` · ${b.gpa} GPA` : ""}
              </span>
            ))}
          </div>
          <div className="hint" style={{ marginTop: 12 }}>
            Percentages below the lowest band fall into it. Pass or fail still follows each mark
            sheet&apos;s pass mark.
          </div>
        </>
      ) : (
        <div>
          <div className="field" style={{ maxWidth: 320, marginBottom: 14 }}>
            <label className="label" htmlFor="scale-name">Scale name *</label>
            <input
              id="scale-name"
              className="input"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. School grading scale"
              maxLength={60}
            />
          </div>
          <div className="flex" style={{ gap: 8, marginBottom: 6 }}>
            <div className="label" style={{ width: 140 }}>Grade</div>
            <div className="label" style={{ width: 130 }}>Minimum %</div>
            <div className="label" style={{ width: 100 }}>GPA (optional)</div>
            <div className="label" style={{ flex: 1 }} />
          </div>
          {bands.map((b, i) => (
            <div className="flex" style={{ gap: 8, marginBottom: 8 }} key={i}>
              <input
                className="input"
                style={{ width: 140 }}
                value={b.label}
                maxLength={20}
                placeholder="A+"
                onChange={(e) => update(i, { label: e.target.value })}
              />
              <input
                className="input"
                style={{ width: 130 }}
                type="number"
                min={0}
                max={100}
                value={b.min}
                onChange={(e) => update(i, { min: e.target.value })}
              />
              <input
                className="input"
                style={{ width: 100 }}
                type="number"
                min={0}
                max={10}
                step="0.1"
                value={b.gpa}
                placeholder="—"
                onChange={(e) => update(i, { gpa: e.target.value })}
              />
              <button
                className="btn btn-outline btn-sm"
                onClick={() => setBands((rows) => rows.filter((_, j) => j !== i))}
                aria-label={`Remove ${b.label || "band"}`}
              >
                <Icon name="close" size={14} />
              </button>
            </div>
          ))}
          <div className="flex" style={{ gap: 10, marginTop: 12, alignItems: "center" }}>
            <button className="btn btn-outline btn-sm" onClick={() => setBands((rows) => [...rows, { label: "", min: "0", gpa: "" }])}>
              <Icon name="plus" size={14} /> Add band
            </button>
            <button className="btn btn-primary btn-sm" onClick={save} disabled={busy || bands.length === 0}>
              <Icon name="check" size={14} /> {busy ? "Saving…" : "Save scale"}
            </button>
            <button className="btn btn-ghost btn-sm" onClick={() => setEditing(false)} disabled={busy}>
              Cancel
            </button>
            <span className="small muted">One band must start at 0%.</span>
          </div>
        </div>
      )}
    </Card>
  );
}

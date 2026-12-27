import { useMemo, useState, type FormEvent } from "react";
import { useApp } from "../../store/AppContext";
import { DEFAULT_GRADE_BANDS, gradeColor, gradeForPct } from "../../data/db";
import { Badge, Card, Empty, Icon, Modal, PageHead, Person, Stat, statusTone } from "../../components/ui";
import { GradeScaleEditor } from "./GradeScaleEditor";

type SheetStatus = "DRAFT" | "SUBMITTED" | "VERIFIED" | "PUBLISHED";

const sheetTone: Record<SheetStatus, string> = {
  DRAFT: "b-warning",
  SUBMITTED: "b-info",
  VERIFIED: "b-primary",
  PUBLISHED: "b-success",
};

/** Button label per status the sheet would move to. */
const transitionLabel: Record<SheetStatus, string> = {
  DRAFT: "Send back",
  SUBMITTED: "Submit",
  VERIFIED: "Verify",
  PUBLISHED: "Publish",
};

/**
 * Admin exams: schedule, the DRAFT → SUBMITTED → VERIFIED → PUBLISHED marks
 * workflow (parents only ever receive PUBLISHED sheets), the per-class result
 * sheet, and the school's grading scale.
 */
export default function Exams() {
  const { exams, marks, sheets, students, gradeScale, transitionSheet } = useApp();
  const [examId, setExamId] = useState("");
  const [q, setQ] = useState("");
  const [showCreate, setShowCreate] = useState(false);
  const [showAddSheet, setShowAddSheet] = useState(false);

  const exam = exams.find((e) => e.id === examId) ?? exams[0];
  const examSheets = exam ? sheets.filter((s) => s.examId === exam.id) : [];
  const classStudents = exam ? students.filter((s) => s.className === exam.className) : [];
  const bands = gradeScale ?? DEFAULT_GRADE_BANDS;

  const rows = useMemo(
    () =>
      classStudents
        .filter((s) => s.name.toLowerCase().includes(q.toLowerCase()))
        .map((s) => {
          const ms = marks.filter((m) => m.studentId === s.id && m.examId === exam?.id);
          const obtained = ms.reduce((a, b) => a + b.marks, 0);
          const total = ms.reduce((a, b) => a + b.max, 0);
          const pct = total ? Math.round((obtained / total) * 100) : 0;
          return { s, ms, obtained, total, pct, grade: gradeForPct(pct, gradeScale) };
        })
        .sort((a, b) => b.pct - a.pct),
    [classStudents, marks, exam?.id, q, gradeScale],
  );

  const avg = rows.length ? Math.round(rows.reduce((a, b) => a + b.pct, 0) / rows.length) : 0;
  const pass = rows.filter((r) => r.pct >= 33).length;

  const appearing = (className: string) =>
    students.filter((s) => s.className === className).length;

  const passedIn = (examId: string) => {
    const per = new Map<string, { got: number; max: number }>();
    marks
      .filter((m) => m.examId === examId)
      .forEach((m) => {
        const c = per.get(m.studentId) ?? { got: 0, max: 0 };
        c.got += m.marks;
        c.max += m.max;
        per.set(m.studentId, c);
      });
    const rows2 = [...per.values()];
    if (!rows2.length) return null;
    return rows2.filter((r) => r.max > 0 && r.got / r.max >= 0.33).length;
  };

  const overall = useMemo(() => {
    const done = exams.filter((e) => e.status !== "Upcoming");
    const bySubject: Record<string, { got: number; max: number }> = {};
    marks.forEach((m) => {
      const ex = exams.find((e) => e.id === m.examId);
      if (!ex || !done.find((d) => d.id === ex.id)) return;
      bySubject[m.subject] ??= { got: 0, max: 0 };
      bySubject[m.subject].got += m.marks;
      bySubject[m.subject].max += m.max;
    });
    return Object.entries(bySubject)
      .filter(([, v]) => v.max > 0)
      .map(([k, v]) => ({
        subject: k,
        pct: Math.round((v.got / v.max) * 100),
      }));
  }, [exams, marks]);

  if (!exam) {
    return (
      <>
        <PageHead
          title="Exams & Results"
          desc="Create examinations, enter marks and publish report cards to parents."
          actions={
            <button className="btn btn-primary" onClick={() => setShowCreate(true)}>
              <Icon name="plus" size={16} /> Create Exam
            </button>
          }
        />
        <Empty icon="📝" title="No exams yet" sub="Create an exam to schedule it, add mark sheets and start entering marks." />
        <div className="mt">
          <GradeScaleEditor />
        </div>
        {showCreate && <CreateExamModal onClose={() => setShowCreate(false)} />}
      </>
    );
  }

  return (
    <>
      <PageHead
        title="Exams & Results"
        desc="Create examinations, enter marks and publish report cards to parents."
        actions={
          <>
            <button className="btn btn-outline" onClick={() => window.print()}>
              <Icon name="download" size={16} /> Export date sheet
            </button>
            <button className="btn btn-primary" onClick={() => setShowCreate(true)}>
              <Icon name="plus" size={16} /> Create Exam
            </button>
          </>
        }
      />

      <div className="grid g-4">
        <Stat label="Exams Scheduled" value={exams.length} icon="calendar" tone="bg-primary" foot={`${exams.filter((e) => e.status === "Upcoming").length} upcoming`} />
        <Stat label="Completed" value={exams.filter((e) => e.status === "Completed").length} icon="check" tone="bg-success" foot="Results published" />
        <Stat label="Average Score" value={`${avg}%`} icon="chart" tone="bg-info" foot={`${exam.className} · ${exam.name}`} trend={avg >= 60 ? "up" : "down"} />
        <Stat label="Pass Rate" value={`${rows.length ? Math.round((pass / rows.length) * 100) : 0}%`} icon="star" tone="bg-violet" foot={`${pass} of ${rows.length} students`} />
      </div>

      <Card title="Examination Schedule" sub="All exams for the current session · appearing, passed and status" pad={false}>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Exam</th>
                <th>Term</th>
                <th>Class</th>
                <th>Dates</th>
                <th className="num">Appearing</th>
                <th className="num">Passed</th>
                <th>Status</th>
                <th className="num">Results</th>
              </tr>
            </thead>
            <tbody>
              {exams.map((e) => (
                <tr key={e.id}>
                  <td className="strong">{e.name}</td>
                  <td>{e.term}</td>
                  <td>{e.className}</td>
                  <td className="nowrap">{e.from} → {e.to}</td>
                  <td className="num">{appearing(e.className) || "—"}</td>
                  <td className="num">{passedIn(e.id) ?? "—"}</td>
                  <td><Badge tone={statusTone(e.status)}>{e.status}</Badge></td>
                  <td className="num">
                    <button
                      className={`btn btn-sm ${e.id === exam.id ? "btn-soft" : "btn-outline"}`}
                      onClick={() => setExamId(e.id)}
                    >
                      {e.id === exam.id ? "Viewing" : "View"}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {exams.length === 0 && <Empty icon="🗓️" title="No exams scheduled" sub="Create the first exam of the session to get started." />}
        </div>
      </Card>

      {/* ---- the workflow: teachers submit, admins verify and publish ---- */}
      <div className="mt">
        <Card
          title={`Marks workflow — ${exam.name}`}
          sub="Draft → Submitted → Verified → Published · only published sheets reach parents"
          pad={false}
          right={
            <button className="btn btn-primary btn-sm" onClick={() => setShowAddSheet(true)}>
              <Icon name="plus" size={14} /> Add sheet
            </button>
          }
        >
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Section</th>
                  <th>Subject</th>
                  <th>Status</th>
                  <th className="num">Entered</th>
                  <th className="num">Average</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {examSheets.map((sheet) => (
                  <tr key={sheet.id}>
                    <td className="strong">{sheet.section.class.name} – {sheet.section.name}</td>
                    <td>{sheet.subject.name}</td>
                    <td><Badge tone={sheetTone[sheet.status]}>{titleCase(sheet.status)}</Badge></td>
                    <td className="num">{sheet.summary.entered}</td>
                    <td className="num">{sheet.summary.average}%</td>
                    <td>
                      <div className="flex" style={{ gap: 6, flexWrap: "wrap" }}>
                        {(sheet.availableTransitions ?? []).map((target) => (
                          <button
                            key={target}
                            className={`btn btn-sm ${target === "PUBLISHED" ? "btn-primary" : "btn-outline"}`}
                            onClick={() => transitionSheet(sheet.id, target).catch(() => undefined)}
                          >
                            {transitionLabel[target]}
                          </button>
                        ))}
                        {(sheet.availableTransitions ?? []).length === 0 && (
                          <span className="small muted">Published ✓ — final</span>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {examSheets.length === 0 && (
              <Empty
                icon="📋"
                title="No mark sheets yet"
                sub="Add a sheet per section and subject — teachers can then enter marks against it."
              />
            )}
          </div>
        </Card>
      </div>

      <div className="grid g-23 mt">
        <Card
          title={`${exam.className} — ${exam.name} Result Sheet`}
          sub={`${rows.length} students · ${exam.subjects.length} subjects`}
          pad={false}
          right={
            <div className="search" style={{ width: 190 }}>
              <Icon name="search" size={15} />
              <input placeholder="Search student…" value={q} onChange={(e) => setQ(e.target.value)} />
            </div>
          }
        >
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Student</th>
                  {exam.subjects.map((s) => <th key={s} className="num">{s.slice(0, 4)}</th>)}
                  <th className="num">Total</th>
                  <th className="num">%</th>
                  <th>Grade</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r, i) => (
                  <tr key={r.s.id}>
                    <td className="muted">{i + 1}</td>
                    <td><Person name={r.s.name} sub={`Roll ${r.s.roll}`} /></td>
                    {exam.subjects.map((sub) => {
                      const m = r.ms.find((x) => x.subject === sub);
                      return (
                        <td className="num" key={sub}>
                          {m ? (
                            <span className={m.marks / m.max < 0.4 ? "strong" : ""} style={m.marks / m.max < 0.4 ? { color: "var(--danger)" } : undefined}>
                              {m.marks}
                            </span>
                          ) : (
                            <span className="muted">—</span>
                          )}
                        </td>
                      );
                    })}
                    <td className="num strong">{r.obtained}/{r.total}</td>
                    <td className="num strong">{r.pct}%</td>
                    <td><Badge tone={gradeColor(r.grade)}>{r.grade}</Badge></td>
                  </tr>
                ))}
              </tbody>
            </table>
            {rows.length === 0 && <Empty icon="📝" title="No students found" sub="Marks appear once students of this class are enrolled." />}
          </div>
        </Card>

        <div className="grid" style={{ alignContent: "start" }}>
          <Card title="Subject-wise average" sub="Across all completed exams">
            {overall.length === 0 ? (
              <Empty icon="📊" title="No published marks yet" sub="Subject averages appear once marks are entered for a completed exam." />
            ) : (
              <div className="hbar">
                {overall.map((o) => (
                  <div className="row" key={o.subject}>
                    <div className="top"><span>{o.subject}</span><b>{o.pct}%</b></div>
                    <div className="progress"><i style={{ width: `${o.pct}%` }} /></div>
                  </div>
                ))}
              </div>
            )}
          </Card>

          <Card title="Grade distribution" sub={`${exam.className} · ${exam.name}`}>
            <div className="flex" style={{ flexWrap: "wrap", gap: 10 }}>
              {bands.map((b) => {
                const n = rows.filter((r) => r.grade === b.label).length;
                return (
                  <div key={b.label} className="stat" style={{ flex: "1 1 90px", padding: 13 }}>
                    <div className="label">{b.label}</div>
                    <div className="value" style={{ fontSize: 22 }}>{n}</div>
                  </div>
                );
              })}
            </div>
            <div className="hint" style={{ marginTop: 12 }}>
              {bands.map((b) => `${b.label} ≥ ${b.minPercent}%`).join(" · ")}
            </div>
          </Card>
        </div>
      </div>

      <div className="mt">
        <GradeScaleEditor />
      </div>

      {showCreate && <CreateExamModal onClose={() => setShowCreate(false)} />}
      {showAddSheet && <AddSheetModal examId={exam.id} onClose={() => setShowAddSheet(false)} />}
    </>
  );
}

const titleCase = (value: string) => value.charAt(0) + value.slice(1).toLowerCase();

function CreateExamModal({ onClose }: { onClose: () => void }) {
  const { createExam } = useApp();
  const [name, setName] = useState("");
  const [date, setDate] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy || !name.trim()) return;
    setBusy(true);
    try {
      await createExam({ name: name.trim(), examDate: date });
      onClose();
    } catch {
      /* the context already surfaced the API error as a toast */
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title="Create examination" onClose={onClose}>
      <form onSubmit={submit}>
        <div className="field">
          <label className="label" htmlFor="exam-name">Exam name *</label>
          <input
            id="exam-name"
            className="input"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Half Yearly Examination"
            maxLength={80}
          />
        </div>
        <div className="field">
          <label className="label" htmlFor="exam-date">Exam date</label>
          <input id="exam-date" className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          <div className="hint">Optional — the schedule status derives from it.</div>
        </div>
        <div className="flex mt" style={{ gap: 10 }}>
          <button className="btn btn-primary" type="submit" disabled={busy || !name.trim()}>
            <Icon name="check" size={16} /> {busy ? "Creating…" : "Create exam"}
          </button>
          <button className="btn btn-outline" type="button" onClick={onClose}>Cancel</button>
        </div>
      </form>
    </Modal>
  );
}

function AddSheetModal({ examId, onClose }: { examId: string; onClose: () => void }) {
  const { apiClasses, subjects, createSheet } = useApp();
  const sectionOptions = apiClasses.flatMap((c) =>
    c.sections.filter((s) => s.status === "ACTIVE").map((s) => ({ id: s.id, label: `${c.name} – ${s.name}` })),
  );
  const [sectionId, setSectionId] = useState(sectionOptions[0]?.id ?? "");
  const [subjectId, setSubjectId] = useState(subjects[0]?.id ?? "");
  const [maxMarks, setMaxMarks] = useState("100");
  const [passMarks, setPassMarks] = useState("35");
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy || !sectionId || !subjectId) return;
    setBusy(true);
    try {
      await createSheet(examId, {
        sectionId,
        subjectId,
        maxMarks: Number(maxMarks) || 100,
        passMarks: Number(passMarks) || 0,
      });
      onClose();
    } catch {
      /* toast already shown */
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title="Add mark sheet" onClose={onClose}>
      <form onSubmit={submit}>
        <div className="field">
          <label className="label" htmlFor="sheet-section">Class &amp; section *</label>
          <select id="sheet-section" className="select" value={sectionId} onChange={(e) => setSectionId(e.target.value)}>
            {sectionOptions.map((s) => (
              <option key={s.id} value={s.id}>{s.label}</option>
            ))}
          </select>
        </div>
        <div className="field">
          <label className="label" htmlFor="sheet-subject">Subject *</label>
          <select id="sheet-subject" className="select" value={subjectId} onChange={(e) => setSubjectId(e.target.value)}>
            {subjects.map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </select>
          <div className="hint">Only subjects taught in that class for this year are accepted.</div>
        </div>
        <div className="form-row">
          <div className="field">
            <label className="label" htmlFor="sheet-max">Maximum marks *</label>
            <input id="sheet-max" className="input" type="number" min={1} max={1000} value={maxMarks} onChange={(e) => setMaxMarks(e.target.value)} />
          </div>
          <div className="field">
            <label className="label" htmlFor="sheet-pass">Pass marks *</label>
            <input id="sheet-pass" className="input" type="number" min={0} max={1000} value={passMarks} onChange={(e) => setPassMarks(e.target.value)} />
          </div>
        </div>
        <div className="flex mt" style={{ gap: 10 }}>
          <button className="btn btn-primary" type="submit" disabled={busy || !sectionId || !subjectId}>
            <Icon name="check" size={16} /> {busy ? "Adding…" : "Add sheet"}
          </button>
          <button className="btn btn-outline" type="button" onClick={onClose}>Cancel</button>
        </div>
      </form>
    </Modal>
  );
}

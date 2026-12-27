import { useState } from "react";
import { useApp } from "../../store/AppContext";
import { DEFAULT_GRADE_BANDS, classLabel, gradeColor, gradeForPct } from "../../data/db";
import { Badge, Card, Empty, Icon, PageHead, Stat } from "../../components/ui";
import { useFamily } from "../../store/family";

export default function ParentResults() {
  const { marks, exams, gradeScale } = useApp();
  const kids = useFamily();
  const [kid, setKid] = useState(kids[0]?.id ?? "");
  const [examId, setExamId] = useState("");
  const child = kids.find((k) => k.id === kid) ?? kids[0];

  const published = exams.filter((e) => e.status !== "Upcoming");
  const exam = published.find((e) => e.id === examId) ?? published[0];
  const bands = gradeScale ?? DEFAULT_GRADE_BANDS;

  const rows = exam
    ? exam.subjects.map((sub) => {
        const m = marks.find(
          (x) => x.studentId === child?.id && x.examId === exam.id && x.subject === sub,
        );
        return {
          subject: sub,
          got: m?.marks ?? null,
          max: m?.max ?? exam.maxMarks,
          // the server's grade for this mark, from the school's scale
          grade: m?.grade,
        };
      })
    : [];

  const entered = rows.filter((r) => r.got !== null);
  const total = entered.reduce((a, b) => a + (b.got ?? 0), 0);
  const maxTotal = entered.reduce((a, b) => a + b.max, 0) || 1;
  const pct = Math.round((total / maxTotal) * 100);
  const grade = gradeForPct(pct, gradeScale);

  const allMarks = child ? marks.filter((m) => m.studentId === child.id) : [];
  const overallTot = allMarks.reduce((a, b) => a + b.max, 0);
  const overallPct = overallTot ? Math.round((allMarks.reduce((a, b) => a + b.marks, 0) / overallTot) * 100) : 0;

  const terms = [
    { label: "Overall session average", value: `${overallPct}%` },
    { label: "Best subject", value: bestSubject(allMarks) },
    { label: "Subjects cleared", value: `${entered.filter((r) => ((r.got ?? 0) / r.max) * 100 >= 33).length} / ${entered.length}` },
    { label: "Class rank (indicative)", value: `#${Math.max(1, Math.round((100 - pct) / 6))}` },
  ];

  return (
    <>
      <PageHead
        title="Results"
        desc="Marks, grades and the term report card for your child."
        actions={
          <>
            <button className="btn btn-outline" onClick={() => window.print()}>
              <Icon name="download" size={16} /> Download marksheet
            </button>
            <button className="btn btn-primary" onClick={() => window.print()}>
              <Icon name="print" size={16} /> Print report card
            </button>
          </>
        }
      />

      {kids.length > 1 && (
        <div className="chipbar" style={{ marginBottom: 18 }}>
          {kids.map((k) => (
            <button key={k.id} className={`chip-pill ${kid === k.id ? "on" : ""}`} onClick={() => setKid(k.id)}>
              {k.name} · {k.className}
            </button>
          ))}
        </div>
      )}

      <div className="card" style={{ padding: 16 }}>
        <div className="flex flex-wrap" style={{ gap: 12 }}>
          <div>
            <label className="label">Examination</label>
            {published.length > 0 ? (
              <select className="select" style={{ width: 280 }} value={exam?.id ?? ""} onChange={(e) => setExamId(e.target.value)}>
                {published.map((e) => (
                  <option key={e.id} value={e.id}>{e.className} · {e.name} ({e.term})</option>
                ))}
              </select>
            ) : (
              <div className="muted small" style={{ paddingTop: 6 }}>No published examinations yet</div>
            )}
          </div>
          <div style={{ marginLeft: "auto", textAlign: "right" }}>
            <div className="small muted">Report card</div>
            <div className="strong" style={{ fontSize: 17 }}>{child?.name}</div>
            <div className="small muted">{classLabel(child?.className ?? "", child?.section ?? "")} · {child?.admNo}</div>
          </div>
        </div>
      </div>

      <div className="grid g-4 mt">
        <Stat label="Aggregate" value={`${pct}%`} icon="chart" tone={pct >= 60 ? "bg-success" : "bg-warning"} foot={exam?.name} trend={pct >= 60 ? "up" : "down"} />
        <Stat label="Grade" value={grade} icon="star" tone="bg-primary" foot={pct >= 91 ? "Distinction" : pct >= 60 ? "First class" : "Needs effort"} />
        <Stat label="Total Score" value={`${total}/${maxTotal}`} icon="file" tone="bg-info" foot={`${entered.length} subjects`} />
        <Stat label="Session Average" value={`${overallPct}%`} icon="trend" tone="bg-violet" foot="All published exams" />
      </div>

      <div className="grid g-23 mt">
        <Card
          title="Subject-wise marks"
          sub={exam ? `${exam.name} · ${exam.term} · ${exam.from ?? ""}` : "Waiting for published results…"}
          pad={false}
        >
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr><th>Subject</th><th className="num">Marks</th><th className="num">Percentage</th><th>Grade</th><th>Remark</th></tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const p = r.got === null ? null : Math.round(((r.got ?? 0) / r.max) * 100);
                  const g = p === null ? "—" : (r.grade ?? gradeForPct(p, gradeScale));
                  return (
                    <tr key={r.subject}>
                      <td className="strong">{r.subject}</td>
                      <td className="num">{r.got === null ? "—" : `${r.got} / ${r.max}`}</td>
                      <td className="num">{p === null ? "—" : `${p}%`}</td>
                      <td>{p === null ? <span className="muted">—</span> : <Badge tone={gradeColor(g)}>{g}</Badge>}</td>
                      <td className="muted small">
                        {p === null ? "Awaiting publication" : p >= 90 ? "Outstanding" : p >= 75 ? "Excellent" : p >= 60 ? "Good" : p >= 40 ? "Average" : "Needs improvement"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {entered.length === 0 && <Empty icon="📊" title="Results not published yet" sub="Marks will appear here once the school publishes them." />}
          </div>
        </Card>

        <div className="grid" style={{ alignContent: "start" }}>
          <Card title="Report card summary">
            {terms.map((t) => (
              <div className="kv" key={t.label}><span className="k">{t.label}</span><span className="v">{t.value}</span></div>
            ))}
          </Card>

          <Card title="Grade scale" sub={gradeScale ? "As configured by the school" : "Built-in default scale"}>
            {bands.map((b, i) => {
              const upper = i === 0 ? 100 : bands[i - 1].minPercent - 1;
              return (
                <div className="kv" key={b.label}>
                  <span className="k">{b.label}</span>
                  <span className="v">{b.minPercent} – {upper}%</span>
                </div>
              );
            })}
          </Card>
        </div>
      </div>

      <div className="mt"><Card title="Performance trend" sub="Percentage across published examinations">
        <div className="bars">
          {published.map((e) => {
            const ms = marks.filter((m) => m.studentId === child?.id && m.examId === e.id);
            const t = ms.reduce((a, b) => a + b.max, 0);
            const p = t ? Math.round((ms.reduce((a, b) => a + b.marks, 0) / t) * 100) : 0;
            return (
              <div className="bar" key={e.id} title={`${e.name}: ${p}%`}>
                <i style={{ height: `${p}%` }} />
                <span>{e.name.split(" ").slice(0, 2).join(" ")}</span>
              </div>
            );
          })}
        </div>
      </Card></div>
    </>
  );
}

function bestSubject(ms: { subject: string; marks: number; max: number }[]) {
  const by: Record<string, { g: number; m: number }> = {};
  ms.forEach((x) => {
    by[x.subject] ??= { g: 0, m: 0 };
    by[x.subject].g += x.marks;
    by[x.subject].m += x.max;
  });
  const best = Object.entries(by).sort(
    (a, b) => b[1].g / b[1].m - a[1].g / a[1].m,
  )[0];
  return best ? best[0] : "—";
}

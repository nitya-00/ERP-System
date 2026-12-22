import { useState } from "react";
import { useApp } from "../../store/AppContext";
import { inr, todayISO, type Payment } from "../../data/db";
import { Bars, Badge, Card, Donut, Empty, Icon, PageHead, PrivacyProvider, PrivacyToggle, Stat } from "../../components/ui";
import FinanceGate from "../../components/FinanceGate";

const reports = [
  { id: "attendance", icon: "✅", title: "Attendance Report", desc: "Daily, monthly and class-wise attendance with defaulters list." },
  { id: "fees", icon: "💰", title: "Fee Collection Report", desc: "Collections, outstanding dues and mode-wise breakdown." },
  { id: "students", icon: "👨‍🎓", title: "Student Strength Report", desc: "Enrolment by class, gender and admission status." },
  { id: "academic", icon: "📈", title: "Academic Performance Report", desc: "Subject averages, toppers and pass percentage." },
];

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const monthKey = (date: string) => {
  const d = new Date(`${date}T00:00:00`);
  return Number.isNaN(d.getTime()) ? null : d.getFullYear() * 12 + d.getMonth();
};

const received = (p: Payment) => p.paid ?? (p.status === "Paid" ? p.amount : 0);
const outstanding = (p: Payment) => p.balance ?? (p.status !== "Paid" ? p.amount : 0);

export default function Reports() {
  const { toast, notices, students, classes, attendance, payments, feeStructures, marks, exams, school } = useApp();
  const [active, setActive] = useState("attendance");

  const today = todayISO();
  const todays = attendance.filter((a) => a.date === today);
  const present = todays.filter((a) => a.status === "Present").length;
  const absent = todays.filter((a) => a.status === "Absent").length;
  const late = todays.filter((a) => a.status === "Late").length;
  const todayPct = todays.length ? Math.round((present / todays.length) * 100) : 0;

  const collected = payments.reduce((a, p) => a + received(p), 0);
  const dues = payments.reduce((a, p) => a + outstanding(p), 0);

  /* ---- monthly attendance %: present / total records per month ---- */
  const monthlyAttendance = (() => {
    const by = new Map<number, { present: number; total: number }>();
    for (const a of attendance) {
      const key = monthKey(a.date);
      if (key === null) continue;
      const c = by.get(key) ?? { present: 0, total: 0 };
      c.total += 1;
      if (a.status === "Present") c.present += 1;
      by.set(key, c);
    }
    return [...by.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([key, v]) => ({ m: MONTHS[key % 12], v: v.total ? Math.round((v.present / v.total) * 100) : 0 }));
  })();

  /* ---- monthly collection: money received per month, last 6 months ---- */
  const monthlyCollection = (() => {
    const by = new Map<number, number>();
    for (const p of payments) {
      const key = monthKey(p.date);
      if (key === null) continue;
      by.set(key, (by.get(key) ?? 0) + received(p));
    }
    const out: { m: string; v: number }[] = [];
    const now = new Date();
    for (let i = 5; i >= 0; i--) {
      const key = now.getFullYear() * 12 + now.getMonth() - i;
      out.push({ m: MONTHS[((key % 12) + 12) % 12], v: by.get(key) ?? 0 });
    }
    return { data: out, months: by.size };
  })();

  /* students with some attendance recorded, sorted worst-first */
  const defaulters = students
    .map((s) => {
      const rows = attendance.filter((a) => a.studentId === s.id);
      const p = rows.filter((r) => r.status === "Present").length;
      return { s, total: rows.length, pct: rows.length ? Math.round((p / rows.length) * 100) : 0 };
    })
    .filter((r) => r.total > 0 && r.pct < 82)
    .sort((a, b) => a.pct - b.pct)
    .slice(0, 8);

  /* ---- academic performance, from marks of completed exams ---- */
  const completedIds = new Set(exams.filter((e) => e.status === "Completed").map((e) => e.id));
  const subjectTotals = new Map<string, { got: number; max: number }>();
  const studentTotals = new Map<string, { got: number; max: number }>();
  for (const m of marks) {
    if (!completedIds.has(m.examId)) continue;
    const s = subjectTotals.get(m.subject) ?? { got: 0, max: 0 };
    s.got += m.marks;
    s.max += m.max;
    subjectTotals.set(m.subject, s);
    const t = studentTotals.get(m.studentId) ?? { got: 0, max: 0 };
    t.got += m.marks;
    t.max += m.max;
    studentTotals.set(m.studentId, t);
  }
  const subjectAverages = [...subjectTotals.entries()]
    .filter(([, v]) => v.max > 0)
    .map(([subject, v]) => ({ subject, pct: Math.round((v.got / v.max) * 100) }))
    .sort((a, b) => b.pct - a.pct);
  const aggregates = [...studentTotals.entries()]
    .filter(([, v]) => v.max > 0)
    .map(([id, v]) => ({ id, pct: Math.round((v.got / v.max) * 100) }))
    .sort((a, b) => b.pct - a.pct);

  const nameOf = (id: string) => students.find((s) => s.id === id)?.name ?? "—";
  const schoolAvg = aggregates.length
    ? Math.round(aggregates.reduce((a, b) => a + b.pct, 0) / aggregates.length)
    : 0;
  const passRate = aggregates.length
    ? Math.round((aggregates.filter((a) => a.pct >= 33).length / aggregates.length) * 100)
    : 0;
  const distinctions = aggregates.filter((a) => a.pct >= 90).length;
  const topSubject = subjectAverages[0];
  const lowSubject = subjectAverages[subjectAverages.length - 1];

  /* most improved: first vs last completed exam, only when both exist */
  const completedList = exams
    .filter((e) => e.status === "Completed")
    .sort((a, b) => (a.to < b.to ? -1 : 1));
  const pctIn = (examId: string, studentId: string) => {
    let got = 0;
    let max = 0;
    for (const m of marks) {
      if (m.examId === examId && m.studentId === studentId) {
        got += m.marks;
        max += m.max;
      }
    }
    return max ? Math.round((got / max) * 100) : null;
  };
  let improved: { name: string; delta: number } | null = null;
  if (completedList.length >= 2) {
    const firstId = completedList[0].id;
    const lastId = completedList[completedList.length - 1].id;
    for (const s of students) {
      const a = pctIn(firstId, s.id);
      const b = pctIn(lastId, s.id);
      if (a === null || b === null) continue;
      const delta = b - a;
      if (!improved || delta > improved.delta) improved = { name: s.name, delta };
    }
  }

  const boys = students.filter((s) => s.gender === "Male").length;
  const girls = students.filter((s) => s.gender === "Female").length;
  const pctOf = (n: number) => (students.length ? Math.round((n / students.length) * 100) : 0);

  const classStrength = classes.map((c) => ({
    c,
    n: students.filter((s) => s.className === c.className && s.section === c.section).length,
  }));
  const maxStrength = Math.max(1, ...classStrength.map((x) => x.n));

  const maxRevenue = Math.max(1, ...feeStructures.map((f) => f.total));

  return (
    <PrivacyProvider>
      <PageHead
        title="Reports"
        desc="Generate, preview and export operational reports for the management."
        actions={
          <>
            {active === "fees" && <PrivacyToggle />}
            <button className="btn btn-primary" onClick={() => toast("Report queued — download will start shortly")}>
              <Icon name="download" size={16} /> Export current report
            </button>
          </>
        }
      />

      <div className="grid g-4">
        {reports.map((r) => (
          <button
            key={r.id}
            onClick={() => setActive(r.id)}
            className="card"
            style={{
              textAlign: "left",
              cursor: "pointer",
              padding: 18,
              borderColor: active === r.id ? "var(--primary)" : undefined,
              boxShadow: active === r.id ? "0 0 0 3px rgba(79,70,229,.12), var(--shadow)" : undefined,
            }}
          >
            <div style={{ fontSize: 24 }}>{r.icon}</div>
            <div className="strong" style={{ marginTop: 8 }}>{r.title}</div>
            <div className="small muted" style={{ marginTop: 4 }}>{r.desc}</div>
          </button>
        ))}
      </div>

      {active === "attendance" && (
        <>
          <div className="grid g-4 mt">
            <Stat label="Present Today" value={present} icon="check" tone="bg-success" foot={`${todayPct}% of strength`} trend="up" />
            <Stat label="Absent Today" value={absent} icon="close" tone="bg-danger" foot="Parents notified" />
            <Stat label="Late Arrivals" value={late} icon="clock" tone="bg-warning" foot="After 8:30 AM" />
            <Stat label="Defaulters (<82%)" value={defaulters.length} icon="bell" tone="bg-primary" foot="Action required" />
          </div>

          <div className="grid g-23 mt">
            <Card title="Monthly attendance %" sub="School average across all classes">
              {monthlyAttendance.length === 0 ? (
                <Empty icon="🗓️" title="No attendance recorded yet" sub="Monthly averages appear once registers are marked." />
              ) : (
                <Bars data={monthlyAttendance} tone="alt" suffix="%" />
              )}
            </Card>
            <Card title="Today's split" sub={today}>
              {todays.length === 0 ? (
                <Empty icon="📋" title="No register marked today" sub="Today's split appears after attendance is saved." />
              ) : (
                <Donut
                  parts={[
                    { label: "Present", value: present, color: "#0e9f6e" },
                    { label: "Late", value: late, color: "#d97706" },
                    { label: "Absent", value: absent, color: "#e02424" },
                  ]}
                />
              )}
            </Card>
          </div>

          <div className="mt"><Card title="Attendance Defaulters" sub="Students below the 82% threshold" pad={false}>
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr><th>Student</th><th>Class</th><th>Attendance %</th><th>Status</th></tr>
                </thead>
                <tbody>
                  {defaulters.map((d) => (
                    <tr key={d.s.id}>
                      <td className="strong">{d.s.name}</td>
                      <td>{d.s.className} – {d.s.section}</td>
                      <td>
                        <div className="flex">
                          <div className="progress" style={{ width: 130 }}>
                            <i style={{ width: `${d.pct}%`, background: d.pct < 75 ? "var(--danger)" : "var(--warning)" }} />
                          </div>
                          <b>{d.pct}%</b>
                        </div>
                      </td>
                      <td>
                        <Badge tone={d.pct < 75 ? "b-danger" : "b-warning"}>
                          {d.pct < 75 ? "Critical" : "Watch"}
                        </Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {defaulters.length === 0 && (
                <Empty icon="✅" title="No defaulters" sub="Everyone with recorded attendance is above the 82% threshold." />
              )}
            </div>
          </Card></div>
        </>
      )}

      {active === "fees" && (
        <FinanceGate title="Fee report is locked">
          <div className="grid g-4 mt">
            <Stat label="Collected" value={inr(collected)} icon="wallet" tone="bg-success" foot={`Session ${school.session}`} trend="up" secret />
            <Stat label="Outstanding" value={inr(dues)} icon="clock" tone="bg-warning" foot="Across all classes" secret />
            <Stat label="Collection Rate" value={`${Math.round((collected / (collected + dues || 1)) * 100)}%`} icon="trend" tone="bg-info" foot="Target 95%" />
            <Stat label="Receipts" value={payments.length} icon="file" tone="bg-primary" foot="Issued this session" />
          </div>
          <div className="grid g-2 mt">
            <Card title="Monthly collection" sub="Money received, last 6 months">
              {monthlyCollection.months < 2 ? (
                <Empty icon="💰" title="No fee data yet" sub="Collection history appears once invoices are raised." />
              ) : (
                <Bars data={monthlyCollection.data} />
              )}
            </Card>
            <Card title="Expected revenue by class group" sub="Fee structure totals">
              {feeStructures.length === 0 ? (
                <Empty icon="₹" title="No fee structures yet" sub="Configure fee structures to see expected revenue." />
              ) : (
                <div className="hbar">
                  {feeStructures.map((f) => (
                    <div className="row" key={f.id}>
                      <div className="top"><span>{f.className}</span><b>{inr(f.total)}</b></div>
                      <div className="progress"><i style={{ width: `${(f.total / maxRevenue) * 100}%` }} /></div>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </div>
        </FinanceGate>
      )}

      {active === "students" && (
        <>
          <div className="grid g-4 mt">
            <Stat label="Total Enrolment" value={students.length} icon="users" tone="bg-primary" foot="All classes" trend="up" />
            <Stat label="Boys" value={boys} icon="users" tone="bg-info" foot={`${pctOf(boys)}% of strength`} />
            <Stat label="Girls" value={girls} icon="users" tone="bg-violet" foot={`${pctOf(girls)}% of strength`} />
            <Stat label="Classes Running" value={classes.length} icon="book" tone="bg-success" foot="Primary + secondary" />
          </div>
          <div className="mt"><Card title="Class-wise enrolment" sub="Strength per class section">
            {classStrength.length === 0 ? (
              <Empty icon="🏫" title="No classes yet" sub="Enrolment appears once class sections are set up." />
            ) : (
              <div className="hbar">
                {classStrength.map(({ c, n }) => (
                  <div className="row" key={c.id}>
                    <div className="top">
                      <span>{c.className}{c.section ? ` – ${c.section}` : ""}</span>
                      <b>{n} students</b>
                    </div>
                    <div className="progress"><i style={{ width: `${(n / maxStrength) * 100}%` }} /></div>
                  </div>
                ))}
              </div>
            )}
          </Card></div>
        </>
      )}

      {active === "academic" && (
        <Card title="Academic performance summary" sub="Subject averages across completed examinations">
          <div className="grid g-2">
            <div className="hbar">
              {subjectAverages.length === 0 ? (
                <div className="muted small">No published marks yet — averages appear after a completed exam.</div>
              ) : (
                subjectAverages.map((s) => (
                  <div className="row" key={s.subject}>
                    <div className="top"><span>{s.subject}</span><b>{s.pct}%</b></div>
                    <div className="progress"><i style={{ width: `${s.pct}%` }} /></div>
                  </div>
                ))
              )}
            </div>
            <div>
              <div className="kv"><span className="k">School average</span><span className="v">{aggregates.length ? `${schoolAvg}%` : "—"}</span></div>
              <div className="kv"><span className="k">Highest subject</span><span className="v">{topSubject ? `${topSubject.subject} — ${topSubject.pct}%` : "—"}</span></div>
              <div className="kv"><span className="k">Needs attention</span><span className="v">{subjectAverages.length > 1 && lowSubject ? `${lowSubject.subject} — ${lowSubject.pct}%` : "—"}</span></div>
              <div className="kv"><span className="k">Overall pass rate</span><span className="v">{aggregates.length ? `${passRate}%` : "—"}</span></div>
              <div className="kv"><span className="k">Distinctions (≥90%)</span><span className="v">{aggregates.length ? `${distinctions} students` : "—"}</span></div>
              <div className="kv"><span className="k">Report cards issued</span><span className="v">{notices.length > 0 ? "Yes" : "No"}</span></div>
            </div>
          </div>
          <div className="grid g-3 mt">
            <div className="stat">
              <div className="label">Topper — overall</div>
              <div className="value" style={{ fontSize: 20 }}>{aggregates.length ? nameOf(aggregates[0].id) : "—"}</div>
              <div className="foot">{aggregates.length ? `${aggregates[0].pct}% aggregate` : "No results published"}</div>
            </div>
            <div className="stat">
              <div className="label">Highest subject</div>
              <div className="value" style={{ fontSize: 20 }}>{topSubject ? topSubject.subject : "—"}</div>
              <div className="foot">{topSubject ? `${topSubject.pct}% average` : "No results published"}</div>
            </div>
            <div className="stat">
              <div className="label">Most improved</div>
              <div className="value" style={{ fontSize: 20 }}>{improved ? improved.name : "—"}</div>
              <div className="foot">
                {improved
                  ? `${improved.delta >= 0 ? "+" : ""}${improved.delta}% vs first exam`
                  : "Needs two completed exams"}
              </div>
            </div>
          </div>
        </Card>
      )}
    </PrivacyProvider>
  );
}

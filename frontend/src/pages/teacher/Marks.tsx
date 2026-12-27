import { useState } from "react";
import { useApp } from "../../store/AppContext";
import { useTeacher } from "../../store/TeacherContext";
import {
  PASS_PERCENT,
  classLabel,
  fmtDate,
  gradeColor,
  gradeForPct,
} from "../../data/db";
import { Badge, Card, Empty, Icon, PageHead, Person, Stat } from "../../components/ui";
import { rosterOf } from "./shared";

const sheetTone: Record<string, string> = {
  DRAFT: "b-warning",
  SUBMITTED: "b-info",
  VERIFIED: "b-primary",
  PUBLISHED: "b-success",
};

const titleCase = (value: string) => value.charAt(0) + value.slice(1).toLowerCase();

/**
 * Marks entry against the API's mark sheet: editable only while the sheet is
 * DRAFT, then submitted for the admin to verify and publish. Grades come from
 * the school's configured scale.
 */
export default function TeacherMarks() {
  const { students, classes, exams, sheets, gradeScale, transitionSheet } = useApp();
  const {
    classes: myClasses,
    classId,
    setClassId,
    markOf,
    setMark,
    publishMarks,
    me,
  } = useTeacher();

  const [examId, setExamId] = useState("");

  const exam = exams.find((e) => e.id === examId) ?? exams[0];
  const cls = classes.find((c) => c.id === classId) ?? myClasses[0];
  const roster = rosterOf(students, cls);
  const subject = me?.subject ?? "";

  // the exact sheet this screen edits: this exam × this section × this subject
  const sheet =
    exam && cls
      ? sheets.find((s) => s.examId === exam.id && s.sectionId === cls.id && s.subject.name === subject)
      : undefined;

  const maxMarks = sheet?.maxMarks ?? exam?.maxMarks ?? 100;
  const passMarks = sheet?.passMarks ?? PASS_PERCENT;
  // Only a DRAFT sheet accepts edits; later states are admin territory.
  const editable = Boolean(sheet) && sheet?.status === "DRAFT";

  // no examination yet — nothing to enter marks against
  if (!exam) {
    return (
      <>
        <PageHead title="Marks Entry" desc="No examinations available yet" />
        <Card>
          <Empty
            icon="📝"
            title="No exams published"
            sub="Marks entry opens once an examination is scheduled."
          />
        </Card>
      </>
    );
  }

  const value = (id: string) => markOf(id, exam.id, subject);
  const entered = roster.filter((s) => value(s.id) !== null).length;
  const nums = roster
    .map((s) => value(s.id))
    .filter((v): v is number => v !== null);
  const avg = nums.length ? Math.round(nums.reduce((a, b) => a + b, 0) / nums.length) : 0;
  const top = nums.length ? Math.max(...nums) : 0;
  const passed = nums.filter((v) => v >= passMarks).length;
  const failed = nums.length - passed;

  const save = async () => {
    const rows = roster
      .filter((s) => value(s.id) !== null)
      .map((s) => ({
        studentId: s.id,
        examId: exam.id,
        subject,
        marks: value(s.id) as number,
        max: maxMarks,
        sectionId: cls?.id,
      }));
    await publishMarks(rows);
  };

  const submit = async () => {
    if (!sheet) return;
    await transitionSheet(sheet.id, "SUBMITTED").catch(() => undefined);
  };

  return (
    <>
      <PageHead
        title="Marks Entry"
        desc={`${cls ? classLabel(cls.className, cls.section) : "—"} · ${exam.name} · ${subject} · ${fmtDate(exam.from)} – ${fmtDate(exam.to)}`}
        actions={
          <>
            <button className="btn btn-outline" onClick={() => window.print()}>
              <Icon name="download" size={16} /> Export sheet
            </button>
            <button className="btn btn-primary" onClick={save} disabled={!editable}>
              <Icon name="check" size={16} /> Save marks
            </button>
            {editable && (
              <button className="btn btn-outline" onClick={submit}>
                <Icon name="arrow" size={16} /> Submit for verification
              </button>
            )}
          </>
        }
      />

      <div className="card" style={{ padding: 16 }}>
        <div className="flex flex-wrap" style={{ gap: 12 }}>
          <div>
            <label className="label">Class</label>
            <select
              className="select"
              style={{ width: 200 }}
              value={cls?.id ?? ""}
              onChange={(e) => setClassId(e.target.value)}
            >
              {myClasses.map((c) => (
                <option key={c.id} value={c.id}>
                  {classLabel(c.className, c.section)}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label">Examination</label>
            <select
              className="select"
              style={{ width: 240 }}
              value={exam.id}
              onChange={(e) => setExamId(e.target.value)}
            >
              {exams.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.name} · {e.status}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label">Subject</label>
            <div
              className="input"
              style={{ width: 160, background: "var(--surface-2)", fontWeight: 700 }}
            >
              {subject}
            </div>
          </div>
          <div style={{ marginLeft: "auto" }}>
            <label className="label">Max marks / pass mark</label>
            <div className="flex" style={{ gap: 8 }}>
              <div
                className="input"
                style={{ width: 84, background: "var(--surface-2)", fontWeight: 700 }}
              >
                {maxMarks}
              </div>
              <div
                className="input"
                style={{ width: 96, background: "var(--surface-2)", fontWeight: 700 }}
              >
                {passMarks}
              </div>
            </div>
          </div>
        </div>
        <div className="hint" style={{ marginTop: 10 }}>
          {sheet
            ? `Marks sheet: ${titleCase(sheet.status)} — ${
                sheet.status === "DRAFT"
                  ? "enter marks, save, then submit for verification."
                  : sheet.status === "SUBMITTED"
                    ? "submitted; the admin will verify and publish."
                    : sheet.status === "VERIFIED"
                      ? "verified; awaiting publication."
                      : "published — parents can see these results."
              }`
            : `No mark sheet for ${subject} in this exam yet — ask an administrator to add one.`}
        </div>
      </div>

      {!sheet ? (
        <div className="mt">
          <Card>
            <Empty
              icon="📋"
              title="No mark sheet for this subject"
              sub="An administrator adds a sheet per section and subject; entry opens once it exists."
            />
          </Card>
        </div>
      ) : (
        <>
          <div className="grid g-4 mt">
            <Stat
              label="Marks Entered"
              value={`${entered}/${roster.length}`}
              icon="edit"
              tone="bg-info"
              foot={titleCase(sheet.status)}
            />
            <Stat
              label="Class Average"
              value={nums.length ? avg : "—"}
              icon="chart"
              tone="bg-success"
              foot={`out of ${maxMarks}`}
              trend={nums.length && avg >= maxMarks * 0.6 ? "up" : "down"}
            />
            <Stat
              label="Highest Score"
              value={nums.length ? top : "—"}
              icon="star"
              tone="bg-violet"
              foot={nums.length ? `${gradeForPct((top / maxMarks) * 100, gradeScale)} grade` : "No entries yet"}
            />
            <Stat
              label="Passed"
              value={nums.length ? passed : "—"}
              icon="check"
              tone={failed ? "bg-warning" : "bg-success"}
              foot={nums.length ? `${failed} below pass mark (${passMarks})` : `Pass mark ${passMarks}`}
            />
          </div>

          <Card
            title={`${exam.name} — ${subject}`}
            sub={`${cls ? classLabel(cls.className, cls.section) : ""} · enter marks out of ${maxMarks}`}
            pad={false}
            right={<Badge tone={sheetTone[sheet.status]}>{titleCase(sheet.status)}</Badge>}
          >
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Roll</th>
                    <th>Student</th>
                    <th className="num">Marks</th>
                    <th className="num">%</th>
                    <th>Grade</th>
                    <th>Result</th>
                    <th>Remark</th>
                  </tr>
                </thead>
                <tbody>
                  {roster.map((s) => {
                    const n = value(s.id);
                    const pct = n === null ? 0 : Math.round((n / maxMarks) * 100);
                    const g = n === null ? "—" : gradeForPct(pct, gradeScale);
                    return (
                      <tr key={s.id}>
                        <td className="strong">{s.roll}</td>
                        <td>
                          <Person name={s.name} sub={s.admNo} />
                        </td>
                        <td className="num">
                          <input
                            className="input"
                            type="number"
                            value={n === null ? "" : String(n)}
                            min={0}
                            max={maxMarks}
                            placeholder="—"
                            disabled={!editable}
                            onChange={(e) => {
                              setMark(s.id, exam.id, subject, e.target.value, maxMarks);
                            }}
                            style={{ width: 96, textAlign: "right", padding: "7px 10px" }}
                          />
                        </td>
                        <td className="num strong">{n === null ? "—" : `${pct}%`}</td>
                        <td>
                          {n === null ? (
                            <span className="muted">—</span>
                          ) : (
                            <Badge tone={gradeColor(g)}>{g}</Badge>
                          )}
                        </td>
                        <td>
                          {n === null ? (
                            <span className="muted small">Awaiting</span>
                          ) : n >= passMarks ? (
                            <Badge tone="b-success">Passed</Badge>
                          ) : (
                            <Badge tone="b-danger">Failed</Badge>
                          )}
                        </td>
                        <td className="muted small">
                          {n === null
                            ? "Awaiting entry"
                            : pct >= 90
                              ? "Excellent"
                              : pct >= 75
                                ? "Very good"
                                : pct >= 50
                                  ? "Satisfactory"
                                  : n >= passMarks
                                    ? "Needs improvement"
                                    : "Below pass mark"}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {roster.length === 0 && (
                <Empty
                  icon="📝"
                  title="No students"
                  sub="This class-section has no enrolled students yet."
                />
              )}
            </div>
          </Card>
        </>
      )}
    </>
  );
}

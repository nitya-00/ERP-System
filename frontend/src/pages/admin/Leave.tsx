import { useMemo, useState } from "react";
import { useApp } from "../../store/AppContext";
import { leaveApplicant, type ApiLeave } from "../../api/mappers";
import { Badge, Card, Empty, Icon, Modal, PageHead, Person, Stat } from "../../components/ui";
import { LEAVE_KINDS, LEAVE_LABEL, LeaveFields, leaveDates, leaveFormDays, leaveStatusTone } from "../teacher/Leave";

const STATUS_FILTERS = ["All", "Pending", "Approved", "Rejected", "Cancelled"] as const;
const STATUS_LABEL: Record<ApiLeave["status"], string> = {
  PENDING: "Pending",
  APPROVED: "Approved",
  REJECTED: "Rejected",
  CANCELLED: "Cancelled",
};
const STATUS_VALUE: Record<(typeof STATUS_FILTERS)[number], ApiLeave["status"] | undefined> = {
  All: undefined,
  Pending: "PENDING",
  Approved: "APPROVED",
  Rejected: "REJECTED",
  Cancelled: "CANCELLED",
};

export default function AdminLeave() {
  const { leave, staff, teachers, decideLeave, recordLeave } = useApp();
  const [filter, setFilter] = useState<(typeof STATUS_FILTERS)[number]>("All");
  const [rejecting, setRejecting] = useState<ApiLeave | null>(null);
  const [recording, setRecording] = useState(false);

  const rows = useMemo(
    () => leave.filter((l) => filter === "All" || l.status === STATUS_VALUE[filter]),
    [leave, filter],
  );

  const stats = useMemo(() => {
    const approved = leave.filter((l) => l.status === "APPROVED");
    const today = new Date().toISOString().slice(0, 10);
    return {
      pending: leave.filter((l) => l.status === "PENDING").length,
      onToday: approved.filter((l) => l.startDate.slice(0, 10) <= today && l.endDate.slice(0, 10) >= today).length,
      approved: approved.length,
      decided: leave.filter((l) => l.status === "REJECTED" || l.status === "CANCELLED").length,
    };
  }, [leave]);

  return (
    <>
      <PageHead
        title="Leave"
        desc="Teacher and staff leave requests — approve, reject, or record leave on someone's behalf."
        actions={
          <button className="btn btn-primary" onClick={() => setRecording(true)}>
            <Icon name="plus" size={16} /> Record leave
          </button>
        }
      />

      <div className="stats">
        <Stat label="Pending approval" value={stats.pending} icon="clock" tone="bg-amber" foot="Needs your decision" />
        <Stat label="On leave today" value={stats.onToday} icon="calendar" tone="bg-primary" foot="Approved and active" />
        <Stat label="Approved" value={stats.approved} icon="check" tone="bg-green" foot="This session" />
        <Stat label="Rejected / withdrawn" value={stats.decided} icon="close" tone="bg-muted" foot="Closed requests" />
      </div>

      <Card
        title="Requests"
        sub={`${rows.length} of ${leave.length}`}
        pad={false}
        right={
          <select className="select" value={filter} onChange={(e) => setFilter(e.target.value as (typeof STATUS_FILTERS)[number])}>
            {STATUS_FILTERS.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        }
      >
        {rows.length === 0 ? (
          <Empty icon="🗓️" title={leave.length === 0 ? "No leave requests" : "Nothing in this filter"} sub="Requests from teachers appear here for approval." />
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>APPLICANT</th>
                  <th>TYPE</th>
                  <th>DATES</th>
                  <th>DAYS</th>
                  <th>REASON</th>
                  <th>STATUS</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {rows.map((l) => {
                  const applicant = leaveApplicant(l);
                  return (
                    <tr key={l.id}>
                      <td>
                        {applicant ? (
                          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                            <Person
                              name={`${applicant.person.firstName} ${applicant.person.lastName}`.trim()}
                              sub={`${applicant.side} · ${applicant.person.employeeNumber}`}
                            />
                          </div>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td>{LEAVE_LABEL[l.kind]}</td>
                      <td>{leaveDates(l)}</td>
                      <td className="mono">{l.days}</td>
                      <td className="clamp">{l.reason || "—"}</td>
                      <td>
                        <Badge tone={leaveStatusTone(l.status)} plain>
                          {STATUS_LABEL[l.status]}
                        </Badge>
                        {l.decisionNote && <div className="small muted">{l.decisionNote}</div>}
                      </td>
                      <td className="right">
                        {l.status === "PENDING" && (
                          <span className="row-actions">
                            <button className="btn btn-primary btn-sm" onClick={() => decideLeave(l.id, "APPROVED")}>
                              Approve
                            </button>
                            <button className="btn btn-outline btn-sm" onClick={() => setRejecting(l)}>
                              Reject
                            </button>
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {rejecting && <RejectModal leave={rejecting} onClose={() => setRejecting(null)} onDone={() => setRejecting(null)} />}
      {recording && (
        <RecordLeaveModal
          onClose={() => setRecording(false)}
          onSubmit={recordLeave}
          teachers={teachers}
          staff={staff}
        />
      )}
    </>
  );
}

function RejectModal({ leave, onClose, onDone }: { leave: ApiLeave; onClose: () => void; onDone: () => void }) {
  const { decideLeave } = useApp();
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const applicant = leaveApplicant(leave);

  const submit = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await decideLeave(leave.id, "REJECTED", note.trim() || undefined);
      onDone();
    } catch {
      /* toast already shown */
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title={`Reject ${applicant ? `${applicant.person.firstName}'s` : "this"} leave`}
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-outline" onClick={onClose}>
            Cancel
          </button>
          <button className="btn btn-primary" onClick={submit} disabled={busy}>
            <Icon name="close" size={16} /> {busy ? "Saving…" : "Reject request"}
          </button>
        </>
      }
    >
      <div className="field">
        <label className="label">Note to the applicant (optional)</label>
        <input
          className="input"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="e.g. Term exams that week — please reschedule"
        />
      </div>
      <div className="hint">
        {LEAVE_LABEL[leave.kind]} · {leaveDates(leave)} · {leave.days} day{leave.days === 1 ? "" : "s"}
      </div>
    </Modal>
  );
}

function RecordLeaveModal({
  onClose,
  onSubmit,
  teachers,
  staff,
}: {
  onClose: () => void;
  onSubmit: ReturnType<typeof useApp>["recordLeave"];
  teachers: ReturnType<typeof useApp>["teachers"];
  staff: ReturnType<typeof useApp>["staff"];
}) {
  const [busy, setBusy] = useState(false);
  const [side, setSide] = useState<"teacher" | "staff">("teacher");
  const [targetId, setTargetId] = useState("");
  const [status, setStatus] = useState<"PENDING" | "APPROVED">("PENDING");
  const [f, setF] = useState({ kind: "CASUAL" as ApiLeave["kind"], startDate: "", endDate: "", reason: "" });

  const set = (k: keyof typeof f, v: string) => setF((prev) => ({ ...prev, [k]: v }));
  const options =
    side === "teacher"
      ? teachers.map((t) => ({ id: t.id, name: t.name }))
      : staff.map((s) => ({ id: s.id, name: `${s.firstName} ${s.lastName}`.trim() }));
  const days = leaveFormDays(f.startDate, f.endDate);
  const valid = Boolean(targetId) && days >= 1 && days <= 180;

  const submit = async () => {
    if (!valid || busy) return;
    setBusy(true);
    try {
      await onSubmit({
        kind: f.kind,
        startDate: f.startDate,
        endDate: f.endDate,
        reason: f.reason.trim() || undefined,
        status,
        ...(side === "teacher" ? { teacherId: targetId } : { staffId: targetId }),
      });
      onClose();
    } catch {
      /* toast already shown */
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title="Record leave"
      onClose={onClose}
      wide
      footer={
        <>
          <button className="btn btn-outline" onClick={onClose}>
            Cancel
          </button>
          <button className="btn btn-primary" onClick={submit} disabled={!valid || busy}>
            <Icon name="check" size={16} /> {busy ? "Saving…" : status === "APPROVED" ? "Record & approve" : "Record request"}
          </button>
        </>
      }
    >
      <div className="form-row">
        <div className="field">
          <label className="label">For</label>
          <select className="select" value={side} onChange={(e) => { setSide(e.target.value as "teacher" | "staff"); setTargetId(""); }}>
            <option value="teacher">Teacher</option>
            <option value="staff">Staff member</option>
          </select>
        </div>
        <div className="field">
          <label className="label">Person *</label>
          <select className="select" value={targetId} onChange={(e) => setTargetId(e.target.value)}>
            <option value="">Choose…</option>
            {options.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label className="label">Record as</label>
          <select className="select" value={status} onChange={(e) => setStatus(e.target.value as "PENDING" | "APPROVED")}>
            <option value="PENDING">Pending (needs approval)</option>
            <option value="APPROVED">Approved (already taken)</option>
          </select>
        </div>
      </div>
      <LeaveFields f={f} set={set} />
      <div className="hint">
        {days >= 1
          ? `${days} day${days === 1 ? "" : "s"} of ${LEAVE_KINDS.find((k) => k.value === f.kind)?.label.toLowerCase()}`
          : "Pick both dates to see the day count."}
      </div>
    </Modal>
  );
}

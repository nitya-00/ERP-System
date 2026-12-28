import { useMemo, useState } from "react";
import { useApp } from "../../store/AppContext";
import type { ApiLeave } from "../../api/mappers";
import { Badge, Card, Empty, Icon, Modal, PageHead, Stat, statusTone } from "../../components/ui";

export const LEAVE_KINDS: { value: ApiLeave["kind"]; label: string }[] = [
  { value: "SICK", label: "Sick leave" },
  { value: "CASUAL", label: "Casual leave" },
  { value: "EARNED", label: "Earned leave" },
  { value: "UNPAID", label: "Unpaid leave" },
  { value: "OTHER", label: "Other" },
];

export const LEAVE_LABEL: Record<ApiLeave["kind"], string> = Object.fromEntries(
  LEAVE_KINDS.map((k) => [k.value, k.label]),
) as Record<ApiLeave["kind"], string>;

const STATUS_LABEL: Record<ApiLeave["status"], string> = {
  PENDING: "Pending",
  APPROVED: "Approved",
  REJECTED: "Rejected",
  CANCELLED: "Cancelled",
};

export const leaveStatusTone = (status: ApiLeave["status"]) =>
  statusTone(STATUS_LABEL[status]);

export const leaveDates = (row: ApiLeave) =>
  `${new Date(row.startDate).toLocaleDateString("en-GB", { day: "2-digit", month: "short" })} – ${new Date(
    row.endDate,
  ).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })}`;

/** Shared date+kind+reason form body used by both portals' leave modals. */
export function LeaveFields({
  f,
  set,
}: {
  f: { kind: ApiLeave["kind"]; startDate: string; endDate: string; reason: string };
  set: (k: "kind" | "startDate" | "endDate" | "reason", v: string) => void;
}) {
  return (
    <>
      <div className="form-row">
        <div className="field">
          <label className="label">Leave type *</label>
          <select className="select" value={f.kind} onChange={(e) => set("kind", e.target.value)}>
            {LEAVE_KINDS.map((k) => (
              <option key={k.value} value={k.value}>
                {k.label}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label className="label">Reason</label>
          <input className="input" value={f.reason} onChange={(e) => set("reason", e.target.value)} placeholder="e.g. Fever and rest advised" />
        </div>
      </div>
      <div className="form-row">
        <div className="field">
          <label className="label">From *</label>
          <input className="input" type="date" value={f.startDate} onChange={(e) => set("startDate", e.target.value)} />
        </div>
        <div className="field">
          <label className="label">To *</label>
          <input className="input" type="date" value={f.endDate} min={f.startDate} onChange={(e) => set("endDate", e.target.value)} />
        </div>
      </div>
    </>
  );
}

/** Inclusive calendar days between two yyyy-mm-dd dates (mirrors the API). */
export function leaveFormDays(startDate: string, endDate: string): number {
  if (!startDate || !endDate) return 0;
  const start = new Date(`${startDate}T00:00:00Z`).getTime();
  const end = new Date(`${endDate}T00:00:00Z`).getTime();
  if (Number.isNaN(start) || Number.isNaN(end) || end < start) return 0;
  return Math.round((end - start) / 86_400_000) + 1;
}

export default function TeacherLeave() {
  const { leave, cancelLeave } = useApp();
  const [showApply, setShowApply] = useState(false);

  const stats = useMemo(() => {
    const approved = leave.filter((l) => l.status === "APPROVED");
    return {
      pending: leave.filter((l) => l.status === "PENDING").length,
      approved: approved.length,
      days: approved.reduce((a, l) => a + l.days, 0),
      rejected: leave.filter((l) => l.status === "REJECTED" || l.status === "CANCELLED").length,
    };
  }, [leave]);

  return (
    <>
      <PageHead
        title="Leave"
        desc="Apply for leave and track your requests — the admin approves or rejects each one."
        actions={
          <button className="btn btn-primary" onClick={() => setShowApply(true)}>
            <Icon name="plus" size={16} /> Apply for leave
          </button>
        }
      />

      <div className="stats">
        <Stat label="Pending" value={stats.pending} icon="clock" tone="bg-amber" foot="Awaiting approval" />
        <Stat label="Approved requests" value={stats.approved} icon="check" tone="bg-green" foot="This session" />
        <Stat label="Approved days" value={stats.days} icon="calendar" tone="bg-primary" foot="Days on record" />
        <Stat label="Declined / withdrawn" value={stats.rejected} icon="close" tone="bg-muted" foot="Not taken" />
      </div>

      <Card title="My applications" sub={`${leave.length} request${leave.length === 1 ? "" : "s"}`} pad={false}>
        {leave.length === 0 ? (
          <Empty icon="🗓️" title="No leave requests yet" sub="Use “Apply for leave” when you need time off — it goes to the admin for approval." />
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>TYPE</th>
                  <th>DATES</th>
                  <th>DAYS</th>
                  <th>REASON</th>
                  <th>STATUS</th>
                  <th>DECIDED BY</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {leave.map((l) => (
                  <tr key={l.id}>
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
                    <td>{l.decidedBy ? l.decidedBy.displayName || l.decidedBy.email : "—"}</td>
                    <td className="right">
                      {l.status === "PENDING" && (
                        <button className="btn btn-outline btn-sm" onClick={() => cancelLeave(l.id)}>
                          Withdraw
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {showApply && <ApplyLeaveModal onClose={() => setShowApply(false)} />}
    </>
  );
}

function ApplyLeaveModal({ onClose }: { onClose: () => void }) {
  const { applyLeave } = useApp();
  const [busy, setBusy] = useState(false);
  const [f, setF] = useState({ kind: "SICK" as ApiLeave["kind"], startDate: "", endDate: "", reason: "" });

  const set = (k: keyof typeof f, v: string) => setF((prev) => ({ ...prev, [k]: v }));
  const days = leaveFormDays(f.startDate, f.endDate);
  const valid = days >= 1 && days <= 180;

  const submit = async () => {
    if (!valid || busy) return;
    setBusy(true);
    try {
      await applyLeave({ kind: f.kind, startDate: f.startDate, endDate: f.endDate, reason: f.reason.trim() || undefined });
      onClose();
    } catch {
      /* toast already shown */
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title="Apply for leave"
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-outline" onClick={onClose}>
            Cancel
          </button>
          <button className="btn btn-primary" onClick={submit} disabled={!valid || busy}>
            <Icon name="check" size={16} /> {busy ? "Submitting…" : "Submit request"}
          </button>
        </>
      }
    >
      <LeaveFields f={f} set={set} />
      <div className="hint">
        {days >= 1 ? `${days} day${days === 1 ? "" : "s"} of leave` : "Pick both dates — a same-day request counts as 1 day."} · the
        request stays pending until the admin decides.
      </div>
    </Modal>
  );
}

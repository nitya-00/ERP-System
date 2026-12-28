import { useEffect, useState } from "react";
import { useApp } from "../../store/AppContext";
import { monthLabel, structurePerson, type ApiPayrollRunDetail, type ApiPayrollRun, type ApiSalaryStructure } from "../../api/mappers";
import { Badge, Card, Empty, Icon, Modal, Money, PageHead, Person, PrivacyProvider, PrivacyToggle, Stat, statusTone } from "../../components/ui";
import FinanceGate from "../../components/FinanceGate";
import { inr } from "../../data/db";

const runTone = (status: ApiPayrollRun["status"]) =>
  status === "PAID" ? "b-success" : status === "POSTED" ? "b-info" : "b-warning";

const RUN_LABEL: Record<ApiPayrollRun["status"], string> = { DRAFT: "Draft", POSTED: "Posted", PAID: "Paid" };

export default function Payroll() {
  const { salaryStructures, payrollRuns, financeLocked, transitionPayrollRun } = useApp();
  const [structModal, setStructModal] = useState<ApiSalaryStructure | "new" | null>(null);
  const [genOpen, setGenOpen] = useState(false);
  const [detailId, setDetailId] = useState<string | null>(null);

  const active = salaryStructures.filter((s) => s.status === "ACTIVE");
  const monthlyPayroll = active.reduce((sum, s) => sum + Number(s.base) + Number(s.allowances), 0);
  const drafts = payrollRuns.filter((r) => r.status === "DRAFT").length;
  const paidRuns = payrollRuns.filter((r) => r.status === "PAID").length;

  const actions = financeLocked ? undefined : (
    <>
      <button className="btn btn-outline" onClick={() => setGenOpen(true)}>
        <Icon name="calendar" size={16} /> Generate run
      </button>
      <button className="btn btn-primary" onClick={() => setStructModal("new")}>
        <Icon name="plus" size={16} /> Add salary structure
      </button>
    </>
  );

  return (
    <PrivacyProvider>
      <PageHead title="Payroll" desc="Salary structures and monthly payroll runs — every figure sits behind the finance vault." actions={actions} />

      <FinanceGate title="Payroll is locked">
        <div className="stats">
          <Stat label="Monthly payroll" value={inr(monthlyPayroll)} icon="money" tone="bg-success" foot={`${active.length} on salary`} secret />
          <Stat label="Salary structures" value={salaryStructures.length} icon="file" foot={`${active.length} active`} />
          <Stat label="Draft runs" value={drafts} icon="clock" tone="bg-amber" foot="Not yet posted" />
          <Stat label="Paid runs" value={paidRuns} icon="check" tone="bg-green" foot="Money out" />
        </div>

        <Card
          title="Payroll runs"
          sub={payrollRuns.length === 0 ? "One run per month — generate, post, pay" : `${payrollRuns.length} month${payrollRuns.length === 1 ? "" : "s"} on record`}
          pad={false}
          right={<PrivacyToggle label={false} />}
        >
          {payrollRuns.length === 0 ? (
            <Empty
              icon="💸"
              title="No payroll runs yet"
              sub={
                salaryStructures.length === 0
                  ? "Add salary structures first, then generate a month's run."
                  : "Generate this month's run — payslips are computed from structures and unpaid leave."
              }
            />
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>MONTH</th>
                    <th>STATUS</th>
                    <th>PAYSLIPS</th>
                    <th>NET PAY</th>
                    <th>NOTE</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {payrollRuns.map((run) => (
                    <tr key={run.id}>
                      <td>
                        <strong>{monthLabel(run.year, run.month)}</strong>
                      </td>
                      <td>
                        <Badge tone={runTone(run.status)} plain>
                          {RUN_LABEL[run.status]}
                        </Badge>
                        {run.postedAt && <div className="small muted">Posted {new Date(run.postedAt).toLocaleDateString("en-GB")}</div>}
                        {run.paidAt && <div className="small muted">Paid {new Date(run.paidAt).toLocaleDateString("en-GB")}</div>}
                      </td>
                      <td className="mono">{run.payslipCount}</td>
                      <td className="mono">
                        <Money n={run.totalNet} />
                      </td>
                      <td className="clamp">{run.note || "—"}</td>
                      <td className="right">
                        <span className="row-actions">
                          <button className="btn btn-outline btn-sm" onClick={() => setDetailId(run.id)}>
                            Open
                          </button>
                          {run.status === "DRAFT" && (
                            <button className="btn btn-primary btn-sm" onClick={() => transitionPayrollRun(run.id, "POSTED")}>
                              Post
                            </button>
                          )}
                          {run.status === "POSTED" && (
                            <button className="btn btn-primary btn-sm" onClick={() => transitionPayrollRun(run.id, "PAID")}>
                              Mark paid
                            </button>
                          )}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <Card
          title="Salary structures"
          sub={`${salaryStructures.length} record${salaryStructures.length === 1 ? "" : "s"} — monthly base + allowances`}
          pad={false}
          right={<PrivacyToggle label={false} />}
        >
          {salaryStructures.length === 0 ? (
            <Empty icon="🪙" title="No salary structures yet" sub="Set the monthly salary for each teacher and staff member to enable payroll runs." />
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>PERSON</th>
                    <th>BASE / MONTH</th>
                    <th>ALLOWANCES</th>
                    <th>TOTAL</th>
                    <th>STATUS</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {salaryStructures.map((s) => {
                    const holder = structurePerson(s);
                    const base = Number(s.base);
                    const allowances = Number(s.allowances);
                    return (
                      <tr key={s.id}>
                        <td>
                          {holder ? (
                            <Person
                              name={[holder.person.firstName, holder.person.lastName].join(" ")}
                              sub={`${holder.side} · ${holder.person.employeeNumber}`}
                            />
                          ) : (
                            "—"
                          )}
                        </td>
                        <td className="mono">
                          <Money n={base} />
                        </td>
                        <td className="mono">
                          <Money n={allowances} />
                        </td>
                        <td className="mono">
                          <strong>
                            <Money n={base + allowances} />
                          </strong>
                        </td>
                        <td>
                          <Badge tone={statusTone(s.status === "ACTIVE" ? "Active" : "Inactive")} plain>
                            {s.status === "ACTIVE" ? "Active" : "Inactive"}
                          </Badge>
                        </td>
                        <td className="right">
                          <button className="btn btn-outline btn-sm" onClick={() => setStructModal(s)}>
                            Edit
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </FinanceGate>

      {structModal && <StructureModal record={structModal === "new" ? null : structModal} onClose={() => setStructModal(null)} />}
      {genOpen && <GenerateRunModal onClose={() => setGenOpen(false)} />}
      {detailId && <RunDetailModal runId={detailId} onClose={() => setDetailId(null)} />}
    </PrivacyProvider>
  );
}

function StructureModal({ record, onClose }: { record: ApiSalaryStructure | null; onClose: () => void }) {
  const { teachers, staff, saveSalaryStructure } = useApp();
  const [busy, setBusy] = useState(false);
  const existing = record ? structurePerson(record) : null;
  const [side, setSide] = useState<"Teacher" | "Staff">(existing?.side ?? "Teacher");
  const [personId, setPersonId] = useState(existing?.person.id ?? "");
  const [base, setBase] = useState(record ? String(record.base) : "");
  const [allowances, setAllowances] = useState(record ? String(record.allowances) : "0");
  const [status, setStatus] = useState<ApiSalaryStructure["status"]>(record?.status ?? "ACTIVE");

  const options =
    side === "Teacher"
      ? teachers.map((t) => ({ id: t.id, name: t.name }))
      : staff.map((s) => ({ id: s.id, name: [s.firstName, s.lastName].filter(Boolean).join(" ") }));

  const baseNum = Number(base);
  const allowanceNum = Number(allowances || 0);
  const valid = Boolean(personId) && baseNum > 0 && baseNum < 10_000_000 && allowanceNum >= 0;

  const submit = async () => {
    if (!valid || busy) return;
    setBusy(true);
    try {
      await saveSalaryStructure(
        {
          ...(side === "Teacher" ? { teacherId: personId } : { staffId: personId }),
          base: baseNum,
          allowances: allowanceNum,
          ...(record ? { status } : {}),
        },
        record?.id,
      );
      onClose();
    } catch {
      /* toast already shown */
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title={record ? "Edit salary structure" : "Add salary structure"}
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-outline" onClick={onClose}>
            Cancel
          </button>
          <button className="btn btn-primary" onClick={submit} disabled={!valid || busy}>
            <Icon name="check" size={16} /> {busy ? "Saving…" : record ? "Save changes" : "Create structure"}
          </button>
        </>
      }
    >
      <div className="form-row">
        <div className="field">
          <label className="label">Person type</label>
          <select
            className="select"
            value={side}
            disabled={Boolean(record)}
            onChange={(e) => {
              setSide(e.target.value as "Teacher" | "Staff");
              setPersonId("");
            }}
          >
            <option value="Teacher">Teacher</option>
            <option value="Staff">Staff member</option>
          </select>
        </div>
        <div className="field">
          <label className="label">Person *</label>
          <select className="select" value={personId} onChange={(e) => setPersonId(e.target.value)} disabled={Boolean(record)}>
            <option value="">{record ? "—" : "Choose…"}</option>
            {options.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </select>
        </div>
        {record && (
          <div className="field">
            <label className="label">Status</label>
            <select className="select" value={status} onChange={(e) => setStatus(e.target.value as ApiSalaryStructure["status"])}>
              <option value="ACTIVE">Active</option>
              <option value="INACTIVE">Inactive (excluded from runs)</option>
            </select>
          </div>
        )}
      </div>
      <div className="form-row">
        <div className="field">
          <label className="label">Base salary / month (₹) *</label>
          <input className="input" type="number" min={1} step="0.01" value={base} onChange={(e) => setBase(e.target.value)} placeholder="e.g. 45000" />
        </div>
        <div className="field">
          <label className="label">Allowances / month (₹)</label>
          <input className="input" type="number" min={0} step="0.01" value={allowances} onChange={(e) => setAllowances(e.target.value)} placeholder="e.g. 5000" />
        </div>
      </div>
      <div className="hint">
        {baseNum > 0 ? `Gross monthly pay: ${inr(baseNum + (Number(allowances) || 0))}` : "Enter the monthly base salary."} · runs deduct
        approved unpaid leave per day from this gross.
      </div>
    </Modal>
  );
}

function GenerateRunModal({ onClose }: { onClose: () => void }) {
  const { generatePayrollRun, payrollRuns } = useApp();
  const [busy, setBusy] = useState(false);
  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [note, setNote] = useState("");

  const existing = payrollRuns.find((r) => r.year === year && r.month === month);
  const valid = !existing;

  const submit = async () => {
    if (!valid || busy) return;
    setBusy(true);
    try {
      await generatePayrollRun(year, month, note.trim() || undefined);
      onClose();
    } catch {
      /* toast already shown */
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title="Generate payroll run"
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-outline" onClick={onClose}>
            Cancel
          </button>
          <button className="btn btn-primary" onClick={submit} disabled={!valid || busy}>
            <Icon name="check" size={16} /> {busy ? "Generating…" : "Generate DRAFT run"}
          </button>
        </>
      }
    >
      <div className="form-row">
        <div className="field">
          <label className="label">Month</label>
          <select className="select" value={month} onChange={(e) => setMonth(Number(e.target.value))}>
            {Array.from({ length: 12 }, (_, i) => (
              <option key={i + 1} value={i + 1}>
                {monthLabel(year, i + 1)}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label className="label">Year</label>
          <input className="input" type="number" min={2000} max={2100} value={year} onChange={(e) => setYear(Number(e.target.value))} />
        </div>
      </div>
      <div className="field">
        <label className="label">Note (optional)</label>
        <input className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. December salaries" />
      </div>
      <div className="hint">
        {existing
          ? `${monthLabel(year, month)} already has a run (${RUN_LABEL[existing.status]}) — open it instead of generating another.`
          : "The run starts as a DRAFT: payslips are computed from active salary structures and approved unpaid leave, and you can adjust deductions before posting."}
      </div>
    </Modal>
  );
}

function RunDetailModal({ runId, onClose }: { runId: string; onClose: () => void }) {
  const { getPayrollRun, transitionPayrollRun, regeneratePayrollRun, savePayslipDeduction } = useApp();
  const [detail, setDetail] = useState<ApiPayrollRunDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [adjusting, setAdjusting] = useState<{ id: string; value: string } | null>(null);

  const load = async () => {
    try {
      setDetail(await getPayrollRun(runId));
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to load the run.");
    }
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [runId]);

  const saveAdjustment = async () => {
    if (!adjusting) return;
    const value = Number(adjusting.value);
    if (Number.isNaN(value) || value < 0) {
      setAdjusting(null);
      return;
    }
    try {
      await savePayslipDeduction(adjusting.id, value);
      setAdjusting(null);
      await load();
    } catch {
      /* toast already shown */
      setAdjusting(null);
    }
  };

  const draft = detail?.status === "DRAFT";

  return (
    <Modal title={detail ? `${monthLabel(detail.year, detail.month)} payroll` : "Payroll run"} onClose={onClose} wide>
      {error && <div className="hint" style={{ color: "var(--danger)" }}>{error}</div>}
      {!detail && !error && <div className="hint">Loading payslips…</div>}
      {detail && (
        <>
          <div className="flex" style={{ gap: 8, alignItems: "center", marginBottom: 12 }}>
            <Badge tone={runTone(detail.status)} plain>
              {RUN_LABEL[detail.status]}
            </Badge>
            <span className="small muted">
              {detail.payslips.length} payslip{detail.payslips.length === 1 ? "" : "s"}
              {detail.note ? ` · ${detail.note}` : ""}
            </span>
            <span style={{ marginLeft: "auto" }} className="small muted">
              Net total{" "}
              <strong className="mono">
                <Money n={detail.totals.net} />
              </strong>
            </span>
          </div>

          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>PERSON</th>
                  <th>GROSS</th>
                  <th>UNPAID</th>
                  <th>LEAVE DED.</th>
                  <th>OTHER DED.</th>
                  <th>NET PAY</th>
                </tr>
              </thead>
              <tbody>
                {detail.payslips.map((p) => (
                  <tr key={p.id}>
                    <td>
                      <Person name={p.name} sub={`${p.side} · ${p.employeeNumber}`} />
                    </td>
                    <td className="mono">
                      <Money n={p.gross} />
                    </td>
                    <td className="mono">{p.unpaidLeaveDays ? `${p.unpaidLeaveDays}d` : "—"}</td>
                    <td className="mono">{p.leaveDeduction ? <Money n={p.leaveDeduction} /> : "—"}</td>
                    <td className="mono">
                      {draft && adjusting?.id === p.id ? (
                        <input
                          className="input"
                          type="number"
                          min={0}
                          autoFocus
                          value={adjusting.value}
                          onChange={(e) => setAdjusting({ id: p.id, value: e.target.value })}
                          onBlur={() => void saveAdjustment()}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") void saveAdjustment();
                            if (e.key === "Escape") setAdjusting(null);
                          }}
                          style={{ width: 110 }}
                        />
                      ) : (
                        <button
                          className="btn btn-outline btn-sm"
                          disabled={!draft}
                          onClick={() => setAdjusting({ id: p.id, value: String(p.otherDeduction) })}
                          title={draft ? "Edit adjustment" : "Frozen after posting"}
                        >
                          {p.otherDeduction ? <Money n={p.otherDeduction} /> : "—"}
                        </button>
                      )}
                    </td>
                    <td className="mono">
                      <strong>
                        <Money n={p.net} />
                      </strong>
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td>
                    <strong>Totals</strong>
                  </td>
                  <td className="mono">
                    <Money n={detail.totals.gross} />
                  </td>
                  <td />
                  <td className="mono">
                    <Money n={detail.totals.leaveDeduction} />
                  </td>
                  <td className="mono">
                    <Money n={detail.totals.otherDeduction} />
                  </td>
                  <td className="mono">
                    <strong>
                      <Money n={detail.totals.net} />
                    </strong>
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>

          <div className="hint">
            {draft
              ? "Draft: adjust deductions, regenerate after salary changes, then post. Leave deduction = gross ÷ days in month × approved unpaid days."
              : detail.status === "POSTED"
                ? "Posted: payslips are final — mark paid once the transfer is done."
                : "Paid: this run is closed and read-only."}
          </div>

          {draft && (
            <div className="flex" style={{ gap: 8, marginTop: 12, justifyContent: "flex-end" }}>
              <button
                className="btn btn-outline"
                onClick={async () => {
                  await regeneratePayrollRun(runId);
                  await load();
                }}
              >
                <Icon name="edit" size={16} /> Regenerate from structures
              </button>
              <button
                className="btn btn-primary"
                onClick={async () => {
                  await transitionPayrollRun(runId, "POSTED");
                  await load();
                }}
              >
                <Icon name="check" size={16} /> Post run
              </button>
            </div>
          )}
          {detail.status === "POSTED" && (
            <div className="flex" style={{ gap: 8, marginTop: 12, justifyContent: "flex-end" }}>
              <button
                className="btn btn-primary"
                onClick={async () => {
                  await transitionPayrollRun(runId, "PAID");
                  await load();
                }}
              >
                <Icon name="money" size={16} /> Mark paid
              </button>
            </div>
          )}
        </>
      )}
    </Modal>
  );
}

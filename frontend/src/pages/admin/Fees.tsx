import { useMemo, useState } from "react";
import { useApp } from "../../store/AppContext";
import { fmtDate, inr, type Payment } from "../../data/db";
import { Badge, Card, Empty, Icon, Modal, Money, PageHead, Person, PrivacyProvider, PrivacyToggle, Stat, statusTone } from "../../components/ui";
import FinanceGate from "../../components/FinanceGate";

const tabs = ["Overview", "Fee Structure", "Payments", "Pending"] as const;

const MODES = ["UPI", "Card", "Cash", "Bank Transfer"] as const;

/** money actually received against an invoice row */
const received = (p: Payment) => p.paid ?? (p.status === "Paid" ? p.amount : 0);
/** outstanding money on an invoice row */
const outstanding = (p: Payment) => p.balance ?? (p.status !== "Paid" ? p.amount : 0);

export default function Fees() {
  const { payments, students: liveStudents, addPayment, feeStructures, school, financeLocked } = useApp();
  const [tab, setTab] = useState<(typeof tabs)[number]>("Overview");
  const [q, setQ] = useState("");
  const [receipt, setReceipt] = useState<string | null>(null);
  const [payOpen, setPayOpen] = useState(false);

  const collected = payments.reduce((a, p) => a + received(p), 0);
  const pending = payments.filter((p) => p.status === "Pending").reduce((a, p) => a + outstanding(p), 0);
  const overdue = payments.filter((p) => p.status === "Overdue").reduce((a, p) => a + outstanding(p), 0);
  const rate = Math.round((collected / (collected + pending + overdue || 1)) * 100);

  const rows = useMemo(
    () =>
      payments.filter((p) => {
        const st = liveStudents.find((s) => s.id === p.studentId);
        const name = (st?.name ?? p.studentName ?? "").toLowerCase();
        const hit =
          q === "" ||
          name.includes(q.toLowerCase()) ||
          p.receiptNo.toLowerCase().includes(q.toLowerCase());
        if (tab === "Pending") return p.status !== "Paid" && hit;
        if (tab === "Payments") return hit;
        return true;
      }),
    [payments, liveStudents, q, tab],
  );

  const rcpt = payments.find((p) => p.id === receipt);

  const modeTotals = MODES.map((m) => ({
    m,
    v: payments.filter((p) => p.mode === m).reduce((a, b) => a + received(b), 0),
  }));
  const maxMode = Math.max(1, ...modeTotals.map((x) => x.v));

  /* outstanding money grouped by the student's class */
  const duesByClass = useMemo(() => {
    const by = new Map<string, number>();
    for (const p of payments) {
      const bal = outstanding(p);
      if (bal <= 0) continue;
      const st = liveStudents.find((s) => s.id === p.studentId);
      const key = st?.className || "Unassigned";
      by.set(key, (by.get(key) ?? 0) + bal);
    }
    return [...by.entries()]
      .map(([c, v]) => ({ c, v }))
      .sort((a, b) => b.v - a.v)
      .slice(0, 5);
  }, [payments, liveStudents]);
  const maxDues = Math.max(1, ...duesByClass.map((d) => d.v));

  return (
    <PrivacyProvider>
      <PageHead
        title="Fees"
        desc="Fee structure, collections, pending dues and downloadable receipts."
        actions={
          financeLocked ? undefined : (
            <>
              <button className="btn btn-outline" onClick={() => window.print()}>
                <Icon name="download" size={16} /> Download report
              </button>
              <button className="btn btn-primary" onClick={() => setPayOpen(true)}>
                <Icon name="money" size={16} /> Record payment
              </button>
            </>
          )
        }
      />

      <FinanceGate title="Fees are locked">
      <div className="grid g-4">
        <Stat label="Total Collected" value={inr(collected)} icon="wallet" tone="bg-success" foot={`${rate}% of billed amount`} trend="up" secret />
        <Stat label="Pending" value={inr(pending)} icon="clock" tone="bg-warning" foot={`${payments.filter((p) => p.status === "Pending").length} invoices due`} secret />
        <Stat label="Overdue" value={inr(overdue)} icon="bell" tone="bg-danger" foot={`${payments.filter((p) => p.status === "Overdue").length} invoices` } trend="down" secret />
        <Stat label="Receipts Issued" value={payments.length} icon="file" tone="bg-primary" foot="This session" />
      </div>

      <div className="card mt" style={{ padding: "14px 20px" }}>
        <div className="seg">
          {tabs.map((t) => (
            <button key={t} className={tab === t ? "on" : ""} onClick={() => setTab(t)}>{t}</button>
          ))}
        </div>
      </div>

      {tab === "Fee Structure" ? (
        <Card title={`Fee Structure ${school.session}`} sub="Annual charges per student, in ₹" pad={false}>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Class Group</th>
                  <th>Fee structure</th>
                  <th>Breakdown</th>
                  <th className="num">Total / Year</th>
                  <th className="num">Term-1 (50%)</th>
                </tr>
              </thead>
              <tbody>
                {feeStructures.map((f) => (
                  <tr key={f.id}>
                    <td className="strong">{f.className}</td>
                    <td>{f.name}</td>
                    <td>
                      {f.items.length === 0 ? (
                        <span className="muted">—</span>
                      ) : (
                        f.items.map((i) => (
                          <div key={i.label} className="small muted">
                            {i.label}: {inr(i.amount)}
                          </div>
                        ))
                      )}
                    </td>
                    <td className="num strong">{inr(f.total)}</td>
                    <td className="num">{inr(Math.round(f.total / 2))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {feeStructures.length === 0 && (
              <Empty icon="₹" title="No fee structures yet" sub="Structures appear once they are configured in academics setup." />
            )}
          </div>
        </Card>
      ) : (
        <Card
          title={tab === "Pending" ? "Pending & Overdue Dues" : "Payment Ledger"}
          sub={`${rows.length} records`}
          pad={false}
          right={
            <div className="search" style={{ width: 220 }}>
              <Icon name="search" size={15} />
              <input placeholder="Search receipt / student…" value={q} onChange={(e) => setQ(e.target.value)} />
            </div>
          }
        >
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Receipt</th>
                  <th>Student</th>
                  <th>Fee head</th>
                  <th>Date</th>
                  <th>Mode</th>
                  <th className="num">Amount</th>
                  <th>Status</th>
                  <th className="num">Receipt</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((p) => {
                  const st = liveStudents.find((s) => s.id === p.studentId);
                  const name = st?.name ?? p.studentName ?? p.studentId;
                  return (
                    <tr key={p.id}>
                      <td className="strong">{p.receiptNo}</td>
                      <td>
                        {st ? (
                          <Person name={st.name} sub={`${st.className} – ${st.section}`} />
                        ) : (
                          <Person name={name} sub={p.studentId} />
                        )}
                      </td>
                      <td>{p.head}</td>
                      <td className="nowrap">{fmtDate(p.date)}</td>
                      <td><Badge tone="b-gray" plain>{p.mode}</Badge></td>
                      <td className="num strong">{inr(p.amount)}</td>
                      <td><Badge tone={statusTone(p.status)}>{p.status}</Badge></td>
                      <td className="num">
                        <button className="btn btn-outline btn-sm" onClick={() => setReceipt(p.id)}>
                          <Icon name="eye" size={14} /> View
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {rows.length === 0 && <Empty icon="🧾" title="No payment records" sub="Nothing matches this view yet." />}
          </div>
        </Card>
      )}

      <div className="grid g-3 mt">
        <Card title="Collection by mode" right={<PrivacyToggle label={false} />}>
          {payments.length === 0 ? (
            <div className="muted small">No fee data yet.</div>
          ) : (
            <div className="hbar">
              {modeTotals.map(({ m, v }) => (
                <div className="row" key={m}>
                  <div className="top"><span>{m}</span><b><Money n={v} /></b></div>
                  <div className="progress"><i style={{ width: `${(v / maxMode) * 100}%` }} /></div>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card title="Class-wise dues" right={<PrivacyToggle label={false} />}>
          {duesByClass.length === 0 ? (
            <div className="muted small">No outstanding dues.</div>
          ) : (
            <div className="hbar">
              {duesByClass.map(({ c, v }) => (
                <div className="row" key={c}>
                  <div className="top"><span>{c}</span><b><Money n={v} /></b></div>
                  <div className="progress"><i style={{ width: `${(v / maxDues) * 100}%`, background: "var(--warning)" }} /></div>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card title="Quick actions">
          <div className="flex flex-wrap">
            <button className="btn btn-outline btn-block" onClick={() => setPayOpen(true)}>
              <Icon name="plus" size={15} /> Record a payment
            </button>
            <button className="btn btn-outline btn-block" onClick={() => window.print()}>
              <Icon name="download" size={15} /> Export ledger (CSV)
            </button>
            <button className="btn btn-outline btn-block" onClick={() => setTab("Pending")}>
              <Icon name="bell" size={15} /> Send dues reminders
            </button>
            <button className="btn btn-soft btn-block" onClick={() => setTab("Fee Structure")}>
              <Icon name="edit" size={15} /> Edit fee structure
            </button>
          </div>
          <div className="hint" style={{ marginTop: 12 }}>
            Reminders are pushed to the parent portal and to registered mobile numbers.
          </div>
        </Card>
      </div>

      {rcpt && <ReceiptModal p={rcpt} onClose={() => setReceipt(null)} />}
      {payOpen && <RecordPayment invoices={payments} onClose={() => setPayOpen(false)} onDone={addPayment} />}
      </FinanceGate>
    </PrivacyProvider>
  );
}

function ReceiptModal({ p, onClose }: { p: Payment; onClose: () => void }) {
  const { students: live, school } = useApp();
  const st = live.find((s) => s.id === p.studentId);
  const name = st?.name ?? p.studentName ?? p.studentId;
  return (
    <Modal
      title={`Receipt ${p.receiptNo}`}
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-outline" onClick={onClose}>Close</button>
          <button className="btn btn-primary" onClick={() => window.print()}>
            <Icon name="print" size={15} /> Print / Save PDF
          </button>
        </>
      }
    >
      <div className="flex" style={{ justifyContent: "space-between", marginBottom: 8 }}>
        <div>
          <div className="strong" style={{ fontSize: 17 }}>{school.name}</div>
          <div className="small muted">{school.address}</div>
        </div>
        <Badge tone={statusTone(p.status)}>{p.status}</Badge>
      </div>
      <div className="divider" />
      <div className="kv"><span className="k">Receipt no</span><span className="v">{p.receiptNo}</span></div>
      <div className="kv"><span className="k">Date</span><span className="v">{fmtDate(p.date)}</span></div>
      <div className="kv"><span className="k">Student</span><span className="v">{name}</span></div>
      <div className="kv"><span className="k">Class</span><span className="v">{st ? `${st.className} – ${st.section}` : "—"}</span></div>
      <div className="kv"><span className="k">Admission no</span><span className="v">{st?.admNo ?? "—"}</span></div>
      <div className="kv"><span className="k">Fee head</span><span className="v">{p.head}</span></div>
      <div className="kv"><span className="k">Mode</span><span className="v">{p.mode}</span></div>
      <div className="kv"><span className="k">Amount paid</span><span className="v" style={{ fontSize: 18 }}>{inr(received(p))}</span></div>
      <div className="hint" style={{ marginTop: 14 }}>
        This is a computer-generated receipt and does not require a signature.
      </div>
    </Modal>
  );
}

function RecordPayment({
  invoices,
  onClose,
  onDone,
}: {
  invoices: Payment[];
  onClose: () => void;
  onDone: (invoiceId: string, p: { amount: number; method: string; receiptNumber?: string }) => Promise<void>;
}) {
  const [invoiceId, setInvoiceId] = useState(invoices[0]?.id ?? "");
  const [amount, setAmount] = useState(String(invoices[0] ? outstanding(invoices[0]) || invoices[0].amount : 0));
  const [mode, setMode] = useState<(typeof MODES)[number]>("UPI");
  const [receiptNumber, setReceiptNumber] = useState("");

  const invoice = invoices.find((p) => p.id === invoiceId);

  const pickInvoice = (id: string) => {
    setInvoiceId(id);
    const inv = invoices.find((p) => p.id === id);
    if (inv) setAmount(String(outstanding(inv) || inv.amount));
  };

  const save = () => {
    if (!invoice) return;
    const value = Number(amount) || 0;
    if (value <= 0) return;
    onDone(invoice.id, {
      amount: value,
      method: mode,
      receiptNumber: receiptNumber.trim() || undefined,
    })
      .then(() => onClose())
      .catch(() => {
        /* AppContext already surfaced the error as a toast — keep the modal open */
      });
  };

  return (
    <Modal
      title="Record Payment"
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-outline" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" onClick={save} disabled={!invoice}>
            <Icon name="check" size={16} /> Save & generate receipt
          </button>
        </>
      }
    >
      {invoices.length === 0 ? (
        <Empty icon="🧾" title="No invoices yet" sub="Raise a fee invoice for a student before recording a payment." />
      ) : (
        <>
          <div className="field">
            <label className="label">Invoice</label>
            <select className="select" value={invoiceId} onChange={(e) => pickInvoice(e.target.value)}>
              {invoices.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.receiptNo} — {p.studentName ?? p.studentId} · {inr(outstanding(p))} due ({p.status})
                </option>
              ))}
            </select>
          </div>
          <div className="form-row">
            <div className="field">
              <label className="label">Amount (₹)</label>
              <input className="input" type="number" value={amount} onChange={(e) => setAmount(e.target.value)} />
            </div>
            <div className="field">
              <label className="label">Payment mode</label>
              <select className="select" value={mode} onChange={(e) => setMode(e.target.value as (typeof MODES)[number])}>
                <option>UPI</option>
                <option>Cash</option>
                <option>Card</option>
                <option>Bank Transfer</option>
              </select>
            </div>
          </div>
          <div className="field">
            <label className="label">Receipt number (optional)</label>
            <input
              className="input"
              value={receiptNumber}
              onChange={(e) => setReceiptNumber(e.target.value)}
              placeholder="Generated automatically when left blank"
            />
          </div>
          <div className="hint">
            The payment is posted against the selected invoice and a receipt is generated immediately.
          </div>
        </>
      )}
    </Modal>
  );
}

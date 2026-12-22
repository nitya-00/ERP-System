import { useState, type FormEvent, type ReactNode } from "react";
import { useApp } from "../store/AppContext";
import { Icon } from "./ui";

/**
 * Password gate for money figures. The backend refuses every administrative
 * fee read (and the fees CSV export) without a finance-vault token from
 * POST /auth/vault, so this panel is the only way totals, pending dues,
 * overdue amounts and receipts ever reach the screen.
 *
 * Non-admin viewers pass straight through: a parent reading their own
 * child's fees is a different, self-scoped path that is never gated.
 */
export default function FinanceGate({
  children,
  title = "Finance figures are locked",
}: {
  children: ReactNode;
  title?: string;
}) {
  const { role, financeLocked, unlockVault } = useApp();
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (role !== "admin" || !financeLocked) return <>{children}</>;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!password || busy) return;
    setBusy(true);
    setError(null);
    const message = await unlockVault(password);
    setBusy(false);
    if (message) setError(message);
    else setPassword("");
  };

  return (
    <section className="card">
      <div className="card-body" style={{ textAlign: "center", padding: "38px 24px" }}>
        <div className="chip bg-warning" style={{ margin: "0 auto 12px" }}>
          <Icon name="shield" size={20} />
        </div>
        <h3 style={{ marginBottom: 6 }}>{title}</h3>
        <p className="muted small" style={{ maxWidth: 460, margin: "0 auto 18px" }}>
          Totals collected, pending dues, overdue amounts and receipts are kept behind the
          finance vault. Enter the vault password — shared only with the people allowed to
          see the money — to reveal them.
        </p>
        <form onSubmit={submit} className="flex" style={{ gap: 8, justifyContent: "center", flexWrap: "wrap" }}>
          <input
            className="input"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Finance vault password"
            aria-label="Finance vault password"
            autoComplete="off"
            style={{ maxWidth: 280 }}
          />
          <button className="btn btn-primary" type="submit" disabled={busy || !password}>
            {busy ? "Checking…" : "Unlock"}
          </button>
        </form>
        {error && (
          <div className="small" style={{ color: "var(--danger)", marginTop: 12 }}>
            {error}
          </div>
        )}
      </div>
    </section>
  );
}

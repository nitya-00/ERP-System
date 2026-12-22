import { useState, type FormEvent } from "react";
import { useApp } from "../../store/AppContext";
import { Badge, Card, Icon, PageHead } from "../../components/ui";

/**
 * Admin settings: maintain your own profile (the name that shows up on
 * notices, audit trails and class assignments) plus a read-only view of
 * the account the ERP provisioned for you.
 */
export default function Settings() {
  const { identity, school, updateProfile } = useApp();
  const [name, setName] = useState(identity?.displayName ?? "");
  const [phone, setPhone] = useState(identity?.phone ?? "");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (busy || !name.trim()) return;
    setBusy(true);
    setError(null);
    const message = await updateProfile({ displayName: name.trim(), phone: phone.trim() });
    setBusy(false);
    if (message) setError(message);
  };

  return (
    <>
      <PageHead
        title="Settings"
        desc="Maintain your administrator profile and review your account access."
      />

      <div className="grid g-23">
        <Card title="Profile" sub="How your name appears across the ERP — notices, audit trails and assignments.">
          <form onSubmit={save}>
            <div className="form-row">
              <div className="field">
                <label className="label" htmlFor="profile-name">Display name *</label>
                <input
                  id="profile-name"
                  className="input"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Priya Nair"
                  maxLength={120}
                />
              </div>
              <div className="field">
                <label className="label" htmlFor="profile-phone">Contact phone</label>
                <input
                  id="profile-phone"
                  className="input"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+91 …"
                  maxLength={30}
                />
              </div>
            </div>
            {error && (
              <div className="small" style={{ color: "var(--danger)", marginBottom: 12 }}>
                {error}
              </div>
            )}
            <div className="flex" style={{ gap: 10, alignItems: "center" }}>
              <button className="btn btn-primary" type="submit" disabled={busy || !name.trim()}>
                <Icon name="check" size={16} /> {busy ? "Saving…" : "Save profile"}
              </button>
              <span className="small muted">Changes are recorded in the audit trail.</span>
            </div>
          </form>
        </Card>

        <Card title="Account" sub="Read-only details from your ERP account.">
          <div className="kv">
            <span className="k">Email</span>
            <span className="v">{identity?.email ?? "—"}</span>
          </div>
          <div className="kv">
            <span className="k">Roles</span>
            <span className="v flex" style={{ gap: 6, flexWrap: "wrap" }}>
              {(identity?.roles ?? []).map((r) => (
                <Badge key={r} tone={r === "ADMIN" ? "b-primary" : "b-gray"}>{r}</Badge>
              ))}
              {(identity?.roles ?? []).length === 0 && "—"}
            </span>
          </div>
          <div className="kv">
            <span className="k">School</span>
            <span className="v">{school.name}</span>
          </div>
          <div className="kv">
            <span className="k">Session</span>
            <span className="v">{school.session}</span>
          </div>
          <div className="kv">
            <span className="k">Permissions</span>
            <span className="v">{identity?.permissions.length ?? 0} granted</span>
          </div>
          <div className="hint" style={{ marginTop: 12 }}>
            Sign-in credentials are managed by your school's sign-in provider — use the
            login screen to change your password. Finance-vault access is a separate
            password shared only with the people who may see money figures.
          </div>
        </Card>
      </div>
    </>
  );
}

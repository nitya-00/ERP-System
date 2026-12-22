import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useApp } from "../store/AppContext";
import { type Role } from "../data/db";
import { isDevAuth } from "../lib/supabase";
import { Icon, Logo } from "../components/ui";

/** Shared password of the three local demo accounts (see backend DEV_LOGIN_PASSWORD). */
const DEV_PASSWORD = "school-dev-2026";

/** Local dev accounts issued by `POST /auth/dev-login` — never used in Supabase mode. */
const DEV_ACCOUNTS: Record<Role, string> = {
  admin: "admin@school.edu",
  teacher: "teacher@school.edu",
  parent: "parent@school.edu",
};

const PORTALS: { role: Role; icon: string; label: string }[] = [
  { role: "admin", icon: "🏫", label: "Admin" },
  { role: "teacher", icon: "📚", label: "Teacher" },
  { role: "parent", icon: "👨‍👩‍👧", label: "Parent" },
];

export default function Login() {
  const { signIn, authError, school } = useApp();
  const nav = useNavigate();
  const [portal, setPortal] = useState<Role>("admin");
  const [email, setEmail] = useState(isDevAuth ? DEV_ACCOUNTS.admin : "");
  const [pw, setPw] = useState(isDevAuth ? DEV_PASSWORD : "");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  const choosePortal = (next: Role) => {
    setPortal(next);
    // In dev mode each portal maps to its seeded account, so switching the
    // card switches who you sign in as. The server still decides the role.
    if (isDevAuth) setEmail(DEV_ACCOUNTS[next]);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr("");
    setBusy(true);
    try {
      await signIn(email.trim(), pw);
      nav("/", { replace: true });
    } catch (error) {
      setErr(error instanceof Error ? error.message : "Unable to sign in.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="login-wrap">
      <section className="login-hero">
        <div className="flex">
          <Logo size={44} />
          <div>
            <div style={{ fontWeight: 750, fontSize: 15.5, lineHeight: 1.25 }}>{school.name}</div>
            <div style={{ fontSize: 12.5, color: "#9aa5cc", letterSpacing: ".06em" }}>
              SCHOOL ERP · {school.session}
            </div>
          </div>
        </div>

        <h2>
          One system for admissions, fees, attendance, exams &amp; school communication.
        </h2>
        <p className="lede">
          Separate, simple dashboards for the admin office, teachers and parents — so everyone
          sees exactly what they need, nothing more.
        </p>

        <div className="hero-feats">
          <div className="hero-feat">
            <span className="n">🏫</span>
            <div>
              <div className="t">Complete school overview</div>
              <div className="d">Students, staff, fees, attendance and results in one screen.</div>
            </div>
          </div>
          <div className="hero-feat">
            <span className="n">📢</span>
            <div>
              <div className="t">Instant school communication</div>
              <div className="d">
                Publish a notice to the entire school, a class, a section, parents or teachers —
                and push it to their devices.
              </div>
            </div>
          </div>
          <div className="hero-feat">
            <span className="n">👥</span>
            <div>
              <div className="t">Role-based portals</div>
              <div className="d">Admin · Teacher · Parent — each with its own dashboard.</div>
            </div>
          </div>
        </div>
      </section>

      <section className="login-side">
        <form className="login-box" onSubmit={submit}>
          <h1>Welcome back</h1>
          <p className="sub">
            {isDevAuth ? "Choose your portal and sign in." : "Sign in with the account provided by your school."}
          </p>

          <div className="field">
            <span className="label" id="portal-label">Portal</span>
            <div role="group" aria-labelledby="portal-label" style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 8 }}>
              {PORTALS.map(({ role, icon, label }) => {
                const active = portal === role;
                return (
                  <button
                    key={role}
                    type="button"
                    onClick={() => choosePortal(role)}
                    aria-pressed={active}
                    style={{
                      display: "flex",
                      flexDirection: "column",
                      alignItems: "center",
                      gap: 4,
                      padding: "10px 6px",
                      borderRadius: 10,
                      cursor: "pointer",
                      border: active ? "1.5px solid var(--primary)" : "1.5px solid var(--border)",
                      background: active ? "rgba(79, 70, 229, 0.07)" : "#fff",
                      color: active ? "var(--primary)" : "var(--text-2)",
                      fontWeight: 700,
                      fontSize: 13,
                    }}
                  >
                    <span style={{ fontSize: 18, lineHeight: 1 }}>{icon}</span>
                    {label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="field">
            <label className="label" htmlFor="email">Email address</label>
            <input
              id="email"
              className="input"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@school.edu"
              autoComplete="username"
            />
          </div>

          <div className="field">
            <label className="label" htmlFor="pw">Password</label>
            <input
              id="pw"
              type="password"
              className="input"
              value={pw}
              onChange={(e) => setPw(e.target.value)}
              placeholder="••••••••"
              autoComplete="current-password"
            />
            {err && (
              <div className="hint" style={{ color: "var(--danger)", fontWeight: 600 }}>
                ⚠ {err}
              </div>
            )}
          </div>

          {authError && (
            <div className="hint" style={{ color: "var(--danger)", fontWeight: 600, margin: "4px 0 16px" }}>
              ⚠ {authError}
            </div>
          )}

          <button className="btn btn-primary btn-lg btn-block" disabled={busy}>
            {busy ? "Signing in…" : "Sign in"}
            {!busy && <Icon name="arrow" size={16} />}
          </button>

          <div className="demo-box">
            <div className="t">{isDevAuth ? "Local development sign-in" : "Secure school account"}</div>
            <div className="hint" style={{ marginTop: 8 }}>
              {isDevAuth ? (
                <>
                  Three demo portals share the password <b>{DEV_PASSWORD}</b> — pick a portal above and
                  sign in. The server checks your account and decides what each role can see.
                </>
              ) : (
                "Your portal is assigned by the school. The server verifies your account and role after sign-in."
              )}
            </div>
          </div>
        </form>
      </section>
    </div>
  );
}

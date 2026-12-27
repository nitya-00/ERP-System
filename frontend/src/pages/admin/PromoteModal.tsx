import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useApp } from "../../store/AppContext";
import { Icon, Modal } from "../../components/ui";

/**
 * Bulk promotion: move a class (or one section of it) into the next academic
 * year. The API creates a fresh enrolment in the target year and retires the
 * old one — it never rewrites history — and skips students already placed.
 */
export function PromoteModal({ onClose }: { onClose: () => void }) {
  const { apiClasses, academicYears, currentYearId, promoteStudents } = useApp();

  const [fromYear, setFromYear] = useState(currentYearId);
  const [toYear, setToYear] = useState(
    academicYears.find((y) => y.id !== currentYearId && y.status === "ACTIVE")?.id ?? "",
  );
  const [fromClass, setFromClass] = useState(apiClasses[0]?.id ?? "");
  const [toClass, setToClass] = useState(apiClasses[1]?.id ?? apiClasses[0]?.id ?? "");
  const [fromSection, setFromSection] = useState("");
  const [toSection, setToSection] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Setup data may arrive after the modal mounts — fill the year pickers then.
  useEffect(() => {
    if (!fromYear && currentYearId) setFromYear(currentYearId);
    if (!toYear) {
      const others = academicYears.filter((y) => y.id !== (fromYear || currentYearId));
      const target = others.find((y) => y.status === "ACTIVE") ?? others[0];
      if (target) setToYear(target.id);
    }
  }, [academicYears, currentYearId, fromYear, toYear]);

  // Never allow promoting into the year we are promoting out of.
  useEffect(() => {
    if (toYear && toYear === fromYear) setToYear("");
  }, [toYear, fromYear]);

  const otherYears = academicYears.filter((y) => y.id !== fromYear);
  const fromSections = apiClasses.find((c) => c.id === fromClass)?.sections.filter((s) => s.status === "ACTIVE") ?? [];
  const toSections = apiClasses.find((c) => c.id === toClass)?.sections.filter((s) => s.status === "ACTIVE") ?? [];
  const sectionRequired = fromSection !== "";

  const yearName = (id: string) => academicYears.find((y) => y.id === id)?.name ?? "—";

  const ready = useMemo(
    () =>
      Boolean(fromYear && toYear && fromClass && toClass && fromYear !== toYear) &&
      (!sectionRequired || toSection !== ""),
    [fromYear, toYear, fromClass, toClass, sectionRequired, toSection],
  );

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy || !ready) return;
    setBusy(true);
    setError(null);
    try {
      await promoteStudents({
        fromAcademicYearId: fromYear,
        classId: fromClass,
        sectionId: fromSection || undefined,
        toAcademicYearId: toYear,
        toClassId: toClass,
        toSectionId: toSection || undefined,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to promote students.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title="Promote class to the next year" onClose={onClose}>
      <form onSubmit={submit}>
        <div className="hint" style={{ marginBottom: 14 }}>
          Active students of the source class get a new enrolment in the target year; the old
          enrolment is marked PROMOTED. Students already placed in the target year are skipped.
        </div>

        <div className="form-row">
          <div className="field">
            <label className="label" htmlFor="promo-from-year">From academic year *</label>
            <select
              id="promo-from-year"
              className="select"
              value={fromYear}
              onChange={(e) => setFromYear(e.target.value)}
            >
              {academicYears.map((y) => (
                <option key={y.id} value={y.id}>{y.name}{y.isCurrent ? " (current)" : ""}</option>
              ))}
            </select>
          </div>
          <div className="field">
            <label className="label" htmlFor="promo-to-year">To academic year *</label>
            <select id="promo-to-year" className="select" value={toYear} onChange={(e) => setToYear(e.target.value)}>
              <option value="">Choose a year…</option>
              {otherYears.map((y) => (
                <option key={y.id} value={y.id}>{y.name}</option>
              ))}
            </select>
            {otherYears.length === 0 && (
              <div className="hint" style={{ color: "var(--danger)" }}>
                No other academic year yet — create one under Settings → Academic years.
              </div>
            )}
          </div>
        </div>

        <div className="form-row">
          <div className="field">
            <label className="label" htmlFor="promo-from-class">From class *</label>
            <select id="promo-from-class" className="select" value={fromClass} onChange={(e) => setFromClass(e.target.value)}>
              {apiClasses.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </div>
          <div className="field">
            <label className="label" htmlFor="promo-to-class">To class *</label>
            <select id="promo-to-class" className="select" value={toClass} onChange={(e) => setToClass(e.target.value)}>
              {apiClasses.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </div>
        </div>

        <div className="form-row">
          <div className="field">
            <label className="label" htmlFor="promo-from-section">From section</label>
            <select id="promo-from-section" className="select" value={fromSection} onChange={(e) => setFromSection(e.target.value)}>
              <option value="">Whole class (all sections)</option>
              {fromSections.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
          </div>
          <div className="field">
            <label className="label" htmlFor="promo-to-section">To section{sectionRequired ? " *" : ""}</label>
            <select
              id="promo-to-section"
              className="select"
              value={toSection}
              disabled={!sectionRequired}
              onChange={(e) => setToSection(e.target.value)}
            >
              <option value="">
                {sectionRequired ? "Choose the target section…" : "Match sections by name"}
              </option>
              {toSections.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
            <div className="hint">
              {sectionRequired
                ? "A source section is promoted into an explicit target section."
                : "Without a source section, sections are matched by name in the target class."}
            </div>
          </div>
        </div>

        {error && <div className="hint" style={{ color: "var(--danger)" }}>{error}</div>}

        <div className="flex mt" style={{ gap: 10 }}>
          <button className="btn btn-primary" type="submit" disabled={busy || !ready}>
            <Icon name="cap" size={16} /> {busy ? "Promoting…" : `Promote to ${yearName(toYear)}`}
          </button>
          <button className="btn btn-outline" type="button" onClick={onClose}>Cancel</button>
        </div>
      </form>
    </Modal>
  );
}

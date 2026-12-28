import { useMemo, useState } from "react";
import { useApp } from "../../store/AppContext";
import { personName, type ApiStaff } from "../../api/mappers";
import { Badge, Card, Empty, Icon, Modal, PageHead, Person, Stat, statusTone } from "../../components/ui";

const FILTERS = ["All", "Active", "On Leave", "Inactive", "Left"] as const;
const STATUS_LABEL: Record<ApiStaff["status"], string> = {
  ACTIVE: "Active",
  ON_LEAVE: "On Leave",
  INACTIVE: "Inactive",
  LEFT: "Left",
};
const STATUS_KEY: Record<(typeof FILTERS)[number], ApiStaff["status"] | undefined> = {
  All: undefined,
  Active: "ACTIVE",
  "On Leave": "ON_LEAVE",
  Inactive: "INACTIVE",
  Left: "LEFT",
};

export default function Staff() {
  const { staff } = useApp();
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>("All");
  const [editing, setEditing] = useState<ApiStaff | "new" | null>(null);

  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return staff.filter((s) => {
      if (filter !== "All" && s.status !== STATUS_KEY[filter]) return false;
      if (!needle) return true;
      return [personName(s), s.employeeNumber, s.designation ?? "", s.department ?? "", s.email ?? ""]
        .join(" ")
        .toLowerCase()
        .includes(needle);
    });
  }, [staff, q, filter]);

  const count = (status: ApiStaff["status"]) => staff.filter((s) => s.status === status).length;

  return (
    <>
      <PageHead
        title="Staff"
        desc="Non-teaching employees — office, support and support staff records."
        actions={
          <button className="btn btn-primary" onClick={() => setEditing("new")}>
            <Icon name="userPlus" size={16} /> Add staff member
          </button>
        }
      />

      <div className="stats">
        <Stat label="Total staff" value={staff.length} icon="users" foot={`${count("ACTIVE")} on roll`} />
        <Stat label="Active" value={count("ACTIVE")} icon="check" tone="bg-green" foot="Working today" />
        <Stat label="On leave" value={count("ON_LEAVE")} icon="calendar" tone="bg-amber" foot="Approved absence" />
        <Stat label="Inactive / Left" value={count("INACTIVE") + count("LEFT")} icon="clock" tone="bg-muted" foot="No longer on roll" />
      </div>

      <Card
        title="Staff register"
        sub={`${rows.length} of ${staff.length} records`}
        pad={false}
        right={
          <div className="inline-fields">
            <input className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, emp no, role…" />
            <select className="select" value={filter} onChange={(e) => setFilter(e.target.value as (typeof FILTERS)[number])}>
              {FILTERS.map((f) => (
                <option key={f}>{f}</option>
              ))}
            </select>
          </div>
        }
      >
        {rows.length === 0 ? (
          <Empty
            icon="👥"
            title={staff.length === 0 ? "No staff records yet" : "No matching staff"}
            sub={staff.length === 0 ? "Add your first non-teaching employee to start the register." : "Try a different search or filter."}
          />
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>EMP NO</th>
                  <th>NAME</th>
                  <th>ROLE</th>
                  <th>DEPARTMENT</th>
                  <th>CONTACT</th>
                  <th>JOINED</th>
                  <th>STATUS</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {rows.map((s) => (
                  <tr key={s.id}>
                    <td className="mono">{s.employeeNumber}</td>
                    <td>
                      <Person name={personName(s)} sub={s.email ?? undefined} />
                    </td>
                    <td>{s.designation || "—"}</td>
                    <td>{s.department || "—"}</td>
                    <td>{s.phone || "—"}</td>
                    <td>{s.joinDate ? new Date(s.joinDate).toLocaleDateString("en-GB") : "—"}</td>
                    <td>
                      <Badge tone={statusTone(STATUS_LABEL[s.status])} plain>
                        {STATUS_LABEL[s.status]}
                      </Badge>
                    </td>
                    <td className="right">
                      <button className="btn btn-outline btn-sm" onClick={() => setEditing(s)}>
                        Edit
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {editing && (
        <StaffFormModal
          record={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
        />
      )}
    </>
  );
}

function StaffFormModal({ record, onClose }: { record: ApiStaff | null; onClose: () => void }) {
  const { saveStaff } = useApp();
  const [busy, setBusy] = useState(false);
  const [f, setF] = useState({
    employeeNumber: record?.employeeNumber ?? "",
    firstName: record?.firstName ?? "",
    middleName: record?.middleName ?? "",
    lastName: record?.lastName ?? "",
    designation: record?.designation ?? "",
    department: record?.department ?? "",
    email: record?.email ?? "",
    phone: record?.phone ?? "",
    qualification: record?.qualification ?? "",
    joinDate: record?.joinDate ? record.joinDate.slice(0, 10) : "",
    status: record?.status ?? ("ACTIVE" as ApiStaff["status"]),
  });

  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setF({ ...f, [k]: e.target.value });

  const valid = Boolean(f.employeeNumber.trim() && f.firstName.trim() && f.lastName.trim());

  const submit = async () => {
    if (!valid || busy) return;
    setBusy(true);
    try {
      await saveStaff(
        {
          employeeNumber: f.employeeNumber.trim(),
          firstName: f.firstName.trim(),
          middleName: f.middleName.trim() || null,
          lastName: f.lastName.trim(),
          designation: f.designation.trim() || null,
          department: f.department.trim() || null,
          email: f.email.trim() || null,
          phone: f.phone.trim() || null,
          qualification: f.qualification.trim() || null,
          joinDate: f.joinDate || null,
          ...(record ? { status: f.status } : {}),
        },
        record?.id,
      );
      onClose();
    } catch {
      /* toast already shown by saveStaff */
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title={record ? `Edit ${personName(record)}` : "Add staff member"}
      onClose={onClose}
      wide
      footer={
        <>
          <button className="btn btn-outline" onClick={onClose}>
            Cancel
          </button>
          <button className="btn btn-primary" onClick={submit} disabled={!valid || busy}>
            <Icon name="check" size={16} /> {busy ? "Saving…" : record ? "Save changes" : "Create record"}
          </button>
        </>
      }
    >
      <div className="form-row">
        <div className="field">
          <label className="label">Employee number *</label>
          <input className="input" value={f.employeeNumber} onChange={set("employeeNumber")} placeholder="e.g. STF-101" />
        </div>
        <div className="field">
          <label className="label">Status</label>
          <select className="select" value={f.status} onChange={set("status")} disabled={!record}>
            {(Object.keys(STATUS_LABEL) as ApiStaff["status"][]).map((s) => (
              <option key={s} value={s}>
                {STATUS_LABEL[s]}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div className="form-row">
        <div className="field">
          <label className="label">First name *</label>
          <input className="input" value={f.firstName} onChange={set("firstName")} placeholder="e.g. Meera" />
        </div>
        <div className="field">
          <label className="label">Middle name</label>
          <input className="input" value={f.middleName} onChange={set("middleName")} placeholder="Optional" />
        </div>
        <div className="field">
          <label className="label">Last name *</label>
          <input className="input" value={f.lastName} onChange={set("lastName")} placeholder="e.g. Iyer" />
        </div>
      </div>
      <div className="form-row">
        <div className="field">
          <label className="label">Designation</label>
          <input className="input" value={f.designation} onChange={set("designation")} placeholder="e.g. Front office" />
        </div>
        <div className="field">
          <label className="label">Department</label>
          <input className="input" value={f.department} onChange={set("department")} placeholder="e.g. Administration" />
        </div>
      </div>
      <div className="form-row">
        <div className="field">
          <label className="label">Email</label>
          <input className="input" type="email" value={f.email} onChange={set("email")} placeholder="name@school.edu" />
        </div>
        <div className="field">
          <label className="label">Phone</label>
          <input className="input" value={f.phone} onChange={set("phone")} placeholder="+91 …" />
        </div>
      </div>
      <div className="form-row">
        <div className="field">
          <label className="label">Qualification</label>
          <input className="input" value={f.qualification} onChange={set("qualification")} placeholder="e.g. B.Com" />
        </div>
        <div className="field">
          <label className="label">Join date</label>
          <input className="input" type="date" value={f.joinDate} onChange={set("joinDate")} />
        </div>
      </div>
      <div className="hint">
        Staff are person records only — they have no portal login. Employee number is unique within the school.
      </div>
    </Modal>
  );
}

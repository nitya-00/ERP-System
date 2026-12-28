import { BrowserRouter, Navigate, Outlet, Route, Routes, useLocation } from "react-router-dom";
import Layout from "./components/Layout";
import Login from "./pages/Login";
import AdminDashboard from "./pages/admin/Dashboard";
import Admissions from "./pages/admin/Admissions";
import Students from "./pages/admin/Students";
import TeachersClasses from "./pages/admin/Teachers";
import Staff from "./pages/admin/Staff";
import AdminLeave from "./pages/admin/Leave";
import Payroll from "./pages/admin/Payroll";
import Fees from "./pages/admin/Fees";
import Exams from "./pages/admin/Exams";
import Reports from "./pages/admin/Reports";
import Settings from "./pages/admin/Settings";
import Notices from "./pages/Notices";
import Notifications from "./pages/Notifications";
import TeacherDashboard from "./pages/teacher/Dashboard";
import TeacherClasses from "./pages/teacher/MyClasses";
import TeacherClassDetail from "./pages/teacher/ClassDetail";
import TeacherAttendance from "./pages/teacher/Attendance";
import TeacherMarks from "./pages/teacher/Marks";
import TeacherLeave from "./pages/teacher/Leave";
import TeacherTimetable from "./pages/teacher/Timetable";
import MyChildren from "./pages/parent/MyChildren";
import ParentFees from "./pages/parent/Fees";
import ParentAttendance from "./pages/parent/Attendance";
import ParentResults from "./pages/parent/Results";
import { useApp } from "./store/AppContext";
import { classLabel, type Role } from "./data/db";

const titles: Record<string, string> = {
  "/admin": "Admin Dashboard",
  "/admin/admissions": "Admissions",
  "/admin/students": "Students",
  "/admin/teachers": "Teachers & Classes",
  "/admin/staff": "Staff",
  "/admin/leave": "Leave",
  "/admin/payroll": "Payroll",
  "/admin/fees": "Fees",
  "/admin/exams": "Exams & Results",
  "/admin/reports": "Reports",
  "/admin/settings": "Settings",
  "/admin/notices": "Notices & Communication",
  "/admin/notifications": "Notifications",

  "/teacher": "Dashboard",
  "/teacher/classes": "My Classes",
  "/teacher/attendance": "Attendance",
  "/teacher/marks": "Marks",
  "/teacher/leave": "Leave",
  "/teacher/timetable": "Timetable",
  "/teacher/notices": "Notices",
  "/teacher/notifications": "Notifications",

  "/parent": "My Children",
  "/parent/fees": "Fees",
  "/parent/attendance": "Attendance",
  "/parent/results": "Results",
  "/parent/notices": "Notices",
  "/parent/notifications": "Notifications",
};

/** routes that are not statically mapped (e.g. a single class) get a live title */
function titleFor(path: string, classes: { id: string; className: string; section: string }[]): string {
  const mapped = titles[path];
  if (mapped) return mapped;
  const m = path.match(/^\/teacher\/classes\/(.+)$/);
  if (m) {
    const cls = classes.find((c) => c.id === m[1]);
    if (cls) return classLabel(cls.className, cls.section);
    return "My Classes";
  }
  return "Dashboard";
}

function Portal({ role }: { role: Role }) {
  const { role: current, authStatus, classes } = useApp();
  const loc = useLocation();

  if (authStatus === "loading") return null;
  if (current !== role) return <Navigate to="/login" replace />;

  return (
    <Layout title={titleFor(loc.pathname, classes)}>
      <Outlet />
    </Layout>
  );
}

function Home() {
  const { role, authStatus } = useApp();
  if (authStatus === "loading") return null;
  if (!role) return <Navigate to="/login" replace />;
  return <Navigate to={`/${role}`} replace />;
}

export default function App() {
  const { role } = useApp();

  return (
    <BrowserRouter>
      <Routes>
      <Route path="/" element={<Home />} />
      <Route
        path="/login"
        element={role ? <Navigate to={`/${role}`} replace /> : <Login />}
      />

      <Route path="/admin" element={<Portal role="admin" />}>
        <Route index element={<AdminDashboard />} />
        <Route path="admissions" element={<Admissions />} />
        <Route path="students" element={<Students />} />
        <Route path="teachers" element={<TeachersClasses />} />
        <Route path="staff" element={<Staff />} />
        <Route path="leave" element={<AdminLeave />} />
        <Route path="payroll" element={<Payroll />} />
        <Route path="fees" element={<Fees />} />
        <Route path="exams" element={<Exams />} />
        <Route path="reports" element={<Reports />} />
        <Route path="settings" element={<Settings />} />
        <Route path="notices" element={<Notices title="Notices & Communication" />} />
        <Route path="notifications" element={<Notifications title="Notifications" />} />
      </Route>

      <Route path="/teacher" element={<Portal role="teacher" />}>
        <Route index element={<TeacherDashboard />} />
        <Route path="classes" element={<TeacherClasses />} />
        <Route path="classes/:classId" element={<TeacherClassDetail />} />
        <Route path="attendance" element={<TeacherAttendance />} />
        <Route path="marks" element={<TeacherMarks />} />
        <Route path="leave" element={<TeacherLeave />} />
        <Route path="timetable" element={<TeacherTimetable />} />
        <Route path="notices" element={<Notices title="Notices" />} />
        <Route path="notifications" element={<Notifications title="Notifications" />} />
      </Route>

      <Route path="/parent" element={<Portal role="parent" />}>
        <Route index element={<MyChildren />} />
        <Route path="fees" element={<ParentFees />} />
        <Route path="attendance" element={<ParentAttendance />} />
        <Route path="results" element={<ParentResults />} />
        <Route path="notices" element={<Notices title="Notices" />} />
        <Route path="notifications" element={<Notifications title="Notifications" />} />
      </Route>

        <Route path="*" element={<Home />} />
      </Routes>
    </BrowserRouter>
  );
}

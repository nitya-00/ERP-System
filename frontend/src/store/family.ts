import { useApp } from "./AppContext";
import { demoParentChildren } from "../data/db";

/** Children visible to the signed-in parent. Students have no ERP login. */
export function useFamily() {
  const { students } = useApp();
  return students.filter((s) => demoParentChildren.includes(s.id));
}

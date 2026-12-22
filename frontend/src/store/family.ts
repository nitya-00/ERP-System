import { useApp } from "./AppContext";

/** Children visible to the signed-in parent (guardian-linked, from `GET /children`). Students have no ERP login. */
export function useFamily() {
  const { children } = useApp();
  return children;
}

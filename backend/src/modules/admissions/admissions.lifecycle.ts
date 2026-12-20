/**
 * The admission lifecycle. Approving is not the same as enrolling: approval
 * records the decision, enrolment is the transactional step that actually
 * creates the student, guardians, links, and placement.
 */
export type AdmissionStatus =
  | "ENQUIRY"
  | "APPLICATION"
  | "DOCUMENT_REVIEW"
  | "INTERVIEW"
  | "APPROVED"
  | "REJECTED"
  | "ENROLLED";

export const ADMISSION_STATUSES: AdmissionStatus[] = [
  "ENQUIRY",
  "APPLICATION",
  "DOCUMENT_REVIEW",
  "INTERVIEW",
  "APPROVED",
  "REJECTED",
  "ENROLLED",
];

const TRANSITIONS: Record<AdmissionStatus, AdmissionStatus[]> = {
  ENQUIRY: ["APPLICATION", "REJECTED"],
  APPLICATION: ["DOCUMENT_REVIEW", "REJECTED"],
  DOCUMENT_REVIEW: ["INTERVIEW", "REJECTED"],
  INTERVIEW: ["APPROVED", "REJECTED"],
  // Enrolment happens through its own endpoint, which needs a placement.
  APPROVED: [],
  REJECTED: [],
  ENROLLED: [],
};

export function canTransition(from: AdmissionStatus, to: AdmissionStatus): boolean {
  return (TRANSITIONS[from] ?? []).includes(to);
}

/** Every status this application may move to next — what a screen should offer. */
export function availableTransitions(from: AdmissionStatus): AdmissionStatus[] {
  return TRANSITIONS[from] ?? [];
}

/** Rejection is allowed at any point before a decision has been made. */
export function isTerminal(status: AdmissionStatus): boolean {
  return status === "REJECTED" || status === "ENROLLED";
}

export function isDecided(status: AdmissionStatus): boolean {
  return status === "APPROVED" || isTerminal(status);
}

import { describe, expect, it } from "vitest";
import {
  ADMISSION_STATUSES,
  availableTransitions,
  canTransition,
  isDecided,
  isTerminal,
} from "../../src/modules/admissions/admissions.lifecycle.js";

describe("admission lifecycle", () => {
  it("walks forward through the review stages", () => {
    expect(canTransition("ENQUIRY", "APPLICATION")).toBe(true);
    expect(canTransition("APPLICATION", "DOCUMENT_REVIEW")).toBe(true);
    expect(canTransition("DOCUMENT_REVIEW", "INTERVIEW")).toBe(true);
    expect(canTransition("INTERVIEW", "APPROVED")).toBe(true);
  });

  it("never allows a step to be skipped or repeated", () => {
    expect(canTransition("ENQUIRY", "INTERVIEW")).toBe(false);
    expect(canTransition("APPLICATION", "APPROVED")).toBe(false);
    expect(canTransition("DOCUMENT_REVIEW", "APPLICATION")).toBe(false);
    expect(canTransition("INTERVIEW", "DOCUMENT_REVIEW")).toBe(false);
    expect(canTransition("APPROVED", "REJECTED")).toBe(false);
    expect(canTransition("ENROLLED", "ENROLLED")).toBe(false);
  });

  it("allows rejection at any point before a decision", () => {
    expect(canTransition("ENQUIRY", "REJECTED")).toBe(true);
    expect(canTransition("APPLICATION", "REJECTED")).toBe(true);
    expect(canTransition("DOCUMENT_REVIEW", "REJECTED")).toBe(true);
    expect(canTransition("INTERVIEW", "REJECTED")).toBe(true);
    expect(canTransition("REJECTED", "APPLICATION")).toBe(false);
    expect(canTransition("ENROLLED", "REJECTED")).toBe(false);
  });

  it("reserves enrolment for its own endpoint", () => {
    expect(availableTransitions("APPROVED")).toEqual([]);
    expect(canTransition("APPROVED", "ENROLLED")).toBe(false);
  });

  it("marks decisions and terminal states correctly", () => {
    expect(isDecided("APPROVED")).toBe(true);
    expect(isDecided("REJECTED")).toBe(true);
    expect(isDecided("ENROLLED")).toBe(true);
    expect(isDecided("INTERVIEW")).toBe(false);
    expect(isTerminal("ENROLLED")).toBe(true);
    expect(isTerminal("APPROVED")).toBe(false);
  });

  it("offers no next step for terminal states", () => {
    for (const status of ["REJECTED", "ENROLLED", "APPROVED"] as const) {
      expect(availableTransitions(status)).toEqual([]);
    }
    expect(ADMISSION_STATUSES).toHaveLength(7);
  });
});

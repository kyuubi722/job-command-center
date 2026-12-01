import { describe, expect, it } from "vitest";
import { COLLAPSED_BY_DEFAULT, STATUS_LABEL, STATUS_ORDER, needsFollowUp, summarize } from "./status";

describe("talent network status", () => {
  it("is the last, collapsed column with a label", () => {
    expect(STATUS_ORDER.at(-1)).toBe("TALENT_NETWORK");
    expect(COLLAPSED_BY_DEFAULT).toContain("TALENT_NETWORK");
    expect(STATUS_LABEL.TALENT_NETWORK).toBe("Talent networks");
  });
  it("never needs a follow-up", () => {
    expect(needsFollowUp("TALENT_NETWORK", 400)).toBe(false);
  });
  it("is excluded from active count and response rate", () => {
    expect(summarize(["APPLIED", "INTERVIEW", "TALENT_NETWORK", "TALENT_NETWORK"])).toEqual({ active: 2, interviews: 1, rate: "50%" });
    expect(summarize(["TALENT_NETWORK"])).toEqual({ active: 0, interviews: 0, rate: "-" });
  });
});

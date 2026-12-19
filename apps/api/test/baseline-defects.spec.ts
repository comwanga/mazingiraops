import { describe, expect, it } from "vitest";
import {
  ReportDay,
  ReportSnapshot,
  canonicalSnapshotHash,
  compareKpis,
  computeReportAnalytics,
  deterministicNarrative,
  emptyTotals,
} from "../src/report/report-aggregation";

// Regression tests for defects confirmed at baseline ba11ebe833 (mandate 4e, 4f, 4h).
// Synthetic data only. Each test states the intended behaviour from the plan
// (sections 07, 13 and 14). They are marked it.fails while the defect exists (docs/DECISIONS.md
// D-002); the commit that fixes a defect changes its test to it().

function snapshotAt(generatedAt: string): ReportSnapshot {
  return {
    snapshotVersion: 2,
    scopeType: "WARD",
    scopeId: "ward-synthetic",
    scopeName: "Synthetic Ward",
    startDate: "2026-01-05",
    endDate: "2026-01-05",
    kind: "DAILY",
    generatedAt,
    signedBy: null,
    signedTitle: null,
    totals: emptyTotals(),
    comparison: null,
    days: [],
    workLogs: [],
    evidence: [],
  };
}

describe("baseline defect 4e: signature hash and generation time", () => {
  it.fails("gives the same hash to two snapshots with identical facts built at different times", () => {
    const first = canonicalSnapshotHash(snapshotAt("2026-01-05T10:00:00.000Z"));
    const second = canonicalSnapshotHash(snapshotAt("2026-01-05T10:00:01.000Z"));
    expect(second).toBe(first);
  });
});

describe("baseline defect 4f: comparison and rate edge cases", () => {
  it.fails("does not report a change from zero as +100%", () => {
    // Plan section 13: zero baseline and a positive count shows the absolute
    // increase and "no baseline", not a percentage.
    const kpi = compareKpis(5, 0, 0);
    expect(kpi.absoluteChange).toBe(5);
    expect(kpi.percentageChange).toBeNull();
  });

  it.fails("does not report 0% attendance when nobody was expected", () => {
    // Everyone rostered is on approved leave: nobody was expected on duty.
    const totals = emptyTotals();
    totals.LEAVE = 3;
    const day: ReportDay = {
      date: "2026-01-05",
      wards: [
        {
          wardId: "ward-synthetic",
          wardName: "Synthetic Ward",
          activity: "Cleaning",
          location: "Synthetic site",
          roster: ["S-001", "S-002", "S-003"].map((employeeNumber) => ({
            employeeNumber,
            fullName: `Synthetic ${employeeNumber}`,
            designation: null,
            role: null,
            status: "LEAVE" as const,
            detail: "Approved leave",
          })),
        },
      ],
    };
    const analytics = computeReportAnalytics(totals, [day], []);
    expect(analytics.expectedOnDuty).toBe(0);
    expect(analytics.effectiveAttendanceRate).toBeNull();
    expect(analytics.dailyTrend[0]?.effectiveRate).toBeNull();
  });
});

describe("baseline defect 4h: fallback narrative singular and plural", () => {
  it.fails("uses singular wording for one activity and one trip", () => {
    const text = deterministicNarrative(emptyTotals(), [
      { activity: "Drainage desilting", numberOfTrips: 1 },
    ]);
    expect(text).toContain("1 work activity was recorded");
    expect(text).toContain("1 trip (Drainage desilting)");
    expect(text).not.toContain("1 work activities");
    expect(text).not.toContain("1 trips");
  });
});

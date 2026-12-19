import { execFileSync } from "node:child_process";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { NestFastifyApplication } from "@nestjs/platform-fastify";
import { PrismaClient } from "@ward-ops/database";
import { testConfig } from "./test-config";
import {
  api,
  bootstrapAdmin,
  buildApp,
  createUserWithAssignment,
  login,
  resetAuthData,
  type LoginSession,
} from "./test-utils";

// Regression tests for defects confirmed at baseline ba11ebe833 (mandate 4a-4d, 4g).
// Synthetic data only. Each test states the intended behaviour from the plan
// (sections 05, 07 and 14). They are marked it.fails while the defect exists (docs/DECISIONS.md
// D-002); the commit that fixes a defect changes its test to it().

const TEST_DB_URL = process.env.TEST_DATABASE_URL!;
const PASSWORD = "TestPass-123456";
const MONDAY = "2026-01-05";

const REPO_ROOT = path.resolve(process.cwd(), "../..");
const TSX_CLI = path.join(REPO_ROOT, "packages/database/node_modules/tsx/dist/cli.mjs");
const DATABASE_SEED = path.join(REPO_ROOT, "packages/database/src/seed.ts");

function runSeed(): void {
  execFileSync(process.execPath, [TSX_CLI, DATABASE_SEED], {
    cwd: REPO_ROOT,
    env: { ...process.env, DATABASE_URL: TEST_DB_URL },
    stdio: "pipe",
  });
}

describe("baseline defects (integration)", () => {
  let app: NestFastifyApplication;
  let prisma: PrismaClient;
  let makinaWardId: string;
  let officer: LoginSession;

  const dailyPayload = () => ({
    scopeType: "WARD",
    scopeId: makinaWardId,
    startDate: MONDAY,
    endDate: MONDAY,
    kind: "DAILY",
  });

  beforeAll(async () => {
    prisma = new PrismaClient();
    app = await buildApp(testConfig(TEST_DB_URL));
    makinaWardId = (await prisma.ward.findUniqueOrThrow({ where: { code: "MAKINA" } })).id;
  });

  // Leave no operational rows behind: later spec files delete employees
  // without first deleting attendance.
  async function clearOperationalData(): Promise<void> {
    await prisma.reportArtifact.deleteMany();
    await prisma.reportEvidence.deleteMany();
    await prisma.report.deleteMany();
    await prisma.evidence.deleteMany();
    await prisma.workLog.deleteMany();
    await prisma.attendance.deleteMany();
    await prisma.attendanceSession.deleteMany();
    await prisma.absenceRequest.deleteMany();
    await prisma.employeeProfile.deleteMany();
    await prisma.employee.deleteMany();
  }

  afterAll(async () => {
    await clearOperationalData();
    await resetAuthData(prisma);
    await app.close();
    await prisma.$disconnect();
  });

  beforeEach(async () => {
    await resetAuthData(prisma);
    await clearOperationalData();

    await createUserWithAssignment(prisma, {
      email: "officer@makina.test",
      password: PASSWORD,
      displayName: "Synthetic Ward Officer",
      roleCode: "WARD_OFFICER",
      scopeType: "WARD",
      scopeId: makinaWardId,
    });
    officer = await login(app, "officer@makina.test", PASSWORD);
    expect(officer.cookie).toBeTruthy();
  });

  async function createEmployee(employeeNumber: string, fullName: string): Promise<string> {
    const employee = await prisma.employee.create({
      data: {
        employeeNumber,
        fullName,
        phone: `0700${employeeNumber.slice(-6)}`,
        designation: "Green Army Staff",
        active: true,
        wardId: makinaWardId,
        profile: { create: { residence: null, rosterStatus: "ON_DUTY" } },
      },
    });
    return employee.id;
  }

  async function createSession(createdAt: string, activity: string): Promise<string> {
    const session = await prisma.attendanceSession.create({
      data: {
        token: `token-${Math.random().toString(36).slice(2)}`,
        wardId: makinaWardId,
        workDate: new Date(`${MONDAY}T00:00:00.000Z`),
        activity,
        location: "Synthetic site",
        opensAt: new Date(createdAt),
        closesAt: new Date(`${MONDAY}T14:00:00.000Z`),
        createdAt: new Date(createdAt),
        createdBy: "test",
      },
    });
    return session.id;
  }

  async function checkIn(employeeId: string, sessionId: string, checkedAt: string): Promise<void> {
    await prisma.attendance.create({
      data: {
        employeeId,
        sessionId,
        wardId: makinaWardId,
        workDate: new Date(`${MONDAY}T00:00:00.000Z`),
        checkedAt: new Date(checkedAt),
        status: "PRESENT",
        verificationMethod: "QR",
      },
    });
  }

  async function createWorkLog(
    status: "SUBMITTED" | "APPROVED",
    activity = "Drainage desilting",
  ): Promise<string> {
    const row = await prisma.workLog.create({
      data: {
        wardId: makinaWardId,
        workDate: new Date(`${MONDAY}T00:00:00.000Z`),
        activity,
        location: "Synthetic drain",
        description: "Synthetic work log",
        staffCount: 3,
        status,
        submittedBy: "test",
        reviewedBy: status === "APPROVED" ? "test" : null,
        detail: { create: { completionStatus: "COMPLETE" } },
        operations: {
          create: {
            areasRoads: "Synthetic road",
            numberOfTrips: 1,
            wasteTransferInvolved: false,
            cleanupDone: false,
            climateTeamCount: 0,
          },
        },
      },
    });
    return row.id;
  }

  async function finalize(session: LoginSession, extra: Record<string, unknown> = {}) {
    return api(app, {
      method: "POST",
      url: "/api/v1/reports",
      cookie: session.cookie,
      csrf: session.csrf,
      payload: { ...dailyPayload(), ...extra },
    });
  }

  // -- 4a: access ----------------------------------------------------------------

  it.fails("4a: the default administrator can finalise a Makina report", async () => {
    const owner = await bootstrapAdmin(app);
    expect(owner.cookie).toBeTruthy();
    const response = await finalize(owner);
    expect(response.statusCode).toBe(201);
  });

  it.fails("4a: the ward officer can export a finalised Makina report as CSV", async () => {
    const created = await finalize(officer);
    expect(created.statusCode).toBe(201);
    const csv = await api(app, {
      method: "GET",
      url: `/api/v1/reports/${created.json().id}/csv`,
      cookie: officer.cookie,
    });
    expect(csv.statusCode).toBe(200);
  });

  it.fails("4a: the ward officer can review (approve) submitted Makina work", async () => {
    const workLogId = await createWorkLog("SUBMITTED");
    const response = await api(app, {
      method: "POST",
      url: `/api/v1/work-logs/${workLogId}/actions`,
      cookie: officer.cookie,
      csrf: officer.csrf,
      payload: { action: "APPROVE", expectedVersion: 1 },
    });
    expect(response.statusCode).toBeLessThan(300);
  });

  // -- 4b: seed ------------------------------------------------------------------

  it.fails("4b: running the seed keeps operational rights granted to the administrator role", async () => {
    const role = await prisma.role.findUniqueOrThrow({ where: { code: "SYSTEM_ADMIN" } });
    const granted = await prisma.capability.findMany({
      where: { code: { in: ["REPORTS_FINALIZE", "REPORTS_EXPORT"] } },
    });
    try {
      // Simulates an operator-managed grant to the owner's role.
      await prisma.roleCapability.createMany({
        data: granted.map((capability) => ({ roleId: role.id, capabilityId: capability.id })),
        skipDuplicates: true,
      });
      await prisma.role.update({ where: { id: role.id }, data: { permissionsManagedAt: new Date() } });

      runSeed();
      runSeed();

      const after = await prisma.roleCapability.findMany({
        where: { roleId: role.id },
        include: { capability: true },
      });
      const codes = after.map((link) => link.capability.code);
      expect(codes).toEqual(expect.arrayContaining(["REPORTS_FINALIZE", "REPORTS_EXPORT"]));
    } finally {
      await prisma.role.update({ where: { id: role.id }, data: { permissionsManagedAt: null } });
      runSeed();
    }
  });

  // -- 4c: inclusion -------------------------------------------------------------

  it.fails("4c: reports exclude submitted work that has not been approved", async () => {
    await createWorkLog("SUBMITTED", "Unconfirmed sweeping");
    const preview = await api(app, {
      method: "GET",
      url: `/api/v1/reports/preview?scopeType=WARD&scopeId=${makinaWardId}&startDate=${MONDAY}&endDate=${MONDAY}&kind=DAILY`,
      cookie: officer.cookie,
    });
    expect(preview.statusCode).toBe(200);
    expect(preview.json().snapshot.workLogs).toHaveLength(0);
  });

  // -- 4d: preview text versus finalised figures ----------------------------------

  it.fails("4d: finalising refuses when the facts changed after the reviewed preview", async () => {
    await createWorkLog("APPROVED", "Drainage desilting");
    const preview = await api(app, {
      method: "GET",
      url: `/api/v1/reports/preview?scopeType=WARD&scopeId=${makinaWardId}&startDate=${MONDAY}&endDate=${MONDAY}&kind=DAILY`,
      cookie: officer.cookie,
    });
    expect(preview.statusCode).toBe(200);
    const reviewed = preview.json();
    expect(reviewed.snapshot.workLogs).toHaveLength(1);

    // A second confirmed activity arrives after the owner reviewed the preview.
    await createWorkLog("APPROVED", "Road sweeping");

    const response = await finalize(officer, {
      narrative: reviewed.narrative,
      reviewedSnapshotSha256: reviewed.snapshot.snapshotSha256,
    });
    // Baseline: 201, storing the one-activity preview text beside two-activity figures.
    expect(response.statusCode).toBe(409);
  });

  // -- 4g: several sessions on one day ----------------------------------------------

  it.fails("4g: reports count check-ins from every session on the day, not only the newest", async () => {
    const morning = await createEmployee("SYN-000001", "Synthetic Morning Worker");
    const later = await createEmployee("SYN-000002", "Synthetic Later Worker");
    const morningSession = await createSession(`${MONDAY}T04:30:00.000Z`, "Morning crew");
    const laterSession = await createSession(`${MONDAY}T09:00:00.000Z`, "Later crew");
    await checkIn(morning, morningSession, `${MONDAY}T05:00:00.000Z`);
    await checkIn(later, laterSession, `${MONDAY}T09:10:00.000Z`);

    const preview = await api(app, {
      method: "GET",
      url: `/api/v1/reports/preview?scopeType=WARD&scopeId=${makinaWardId}&startDate=${MONDAY}&endDate=${MONDAY}&kind=DAILY`,
      cookie: officer.cookie,
    });
    expect(preview.statusCode).toBe(200);
    const totals = preview.json().snapshot.totals;
    expect(totals.PRESENT).toBe(2);
    expect(totals.ABSENT).toBe(0);
  });
});

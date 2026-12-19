import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { PrismaClient } from "@ward-ops/database";
import { createEmployeeSchema } from "@ward-ops/validation";
import type { AppConfig } from "../../dist/config/config";
import type { AbsenceReminderService } from "../../dist/absence/absence-reminder.service";
import { ABSENCE_REMINDER_SERVICE } from "../../dist/absence/absence.module";
import { testConfig } from "./test-config";
import { buildApp, createEmployee, resetAuthData } from "./test-utils";

// Leave reminders are the only outbound email. These tests send them through a
// local Mailpit server (test-only; see docs/DECISIONS.md) so the SMTP client is
// exercised end to end: delivery, addressing, message content and failures.
// Mailpit accepts mail only with the synthetic credentials below.
const TEST_DB_URL = process.env.TEST_DATABASE_URL!;
const MAILPIT_API_URL = process.env.MAILPIT_API_URL;
const MAILPIT_SMTP_PORT = Number(process.env.MAILPIT_SMTP_PORT);
const SMTP_USERNAME = "synthetic-sender";
const SMTP_PASSWORD = "synthetic-secret";
// Nothing listens here, so connections are refused.
const CLOSED_PORT = 1;

interface MailpitAddress {
  Name: string;
  Address: string;
}

interface MailpitMessage {
  ID: string;
  From: MailpitAddress;
  To: MailpitAddress[];
  Cc: MailpitAddress[] | null;
  Bcc: MailpitAddress[] | null;
  ReturnPath: string;
  Subject: string;
  Text: string;
  Attachments: unknown[];
}

function todayNairobi(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Nairobi",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

function addDays(value: string, days: number): string {
  const date = new Date(`${value}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function longDate(value: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "UTC",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(new Date(`${value}T00:00:00.000Z`));
}

async function mailpit<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${MAILPIT_API_URL}${path}`, init);
  if (!response.ok) throw new Error(`Mailpit ${path} returned ${response.status}`);
  return (init?.method === "DELETE" ? undefined : await response.json()) as T;
}

async function receivedMessages(): Promise<MailpitMessage[]> {
  const list = await mailpit<{ messages: Array<{ ID: string }> }>("/api/v1/messages");
  return Promise.all(list.messages.map((item) => mailpit<MailpitMessage>(`/api/v1/message/${item.ID}`)));
}

describe("leave reminder email delivery over SMTP (integration)", () => {
  let prisma: PrismaClient;
  let wardId: string;

  // Builds the application with the given SMTP settings, so the transport is
  // created exactly as in production, runs one reminder pass and shuts down.
  async function runReminders(smtp: Partial<AppConfig["smtp"]>): Promise<number> {
    const base = testConfig(TEST_DB_URL);
    const instance = await buildApp({
      ...base,
      smtp: {
        ...base.smtp,
        host: "127.0.0.1",
        port: MAILPIT_SMTP_PORT,
        username: SMTP_USERNAME,
        password: SMTP_PASSWORD,
        from: "mazingira-ops@example.go.ke",
        configured: true,
        ...smtp,
      },
    });
    try {
      return await instance
        .get<AbsenceReminderService>(ABSENCE_REMINDER_SERVICE, { strict: false })
        .processReminders();
    } finally {
      await instance.close();
    }
  }

  let phoneSequence = 0;

  async function plannedLeave(email: string, fullName: string, number: string): Promise<string> {
    phoneSequence += 1;
    const employeeId = await createEmployee(prisma, {
      employeeNumber: number,
      fullName,
      phone: `07000000${String(phoneSequence).padStart(2, "0")}`,
      wardId,
    });
    await prisma.employee.update({ where: { id: employeeId }, data: { email } });
    const start = addDays(todayNairobi(), 7);
    const request = await prisma.absenceRequest.create({
      data: {
        employeeId,
        wardId,
        kind: "ANNUAL_LEAVE",
        startDate: new Date(`${start}T00:00:00.000Z`),
        endDate: new Date(`${addDays(start, 2)}T00:00:00.000Z`),
        returnDate: new Date(`${addDays(start, 3)}T00:00:00.000Z`),
        reason: "Synthetic leave",
        status: "SUBMITTED",
        submittedBy: "test",
      },
    });
    return request.id;
  }

  beforeAll(async () => {
    if (!MAILPIT_API_URL || !Number.isInteger(MAILPIT_SMTP_PORT) || MAILPIT_SMTP_PORT <= 0) {
      throw new Error("MAILPIT_API_URL and MAILPIT_SMTP_PORT are required for the SMTP integration tests");
    }
    prisma = new PrismaClient();
    wardId = (await prisma.ward.findUniqueOrThrow({ where: { code: "MAKINA" } })).id;
  });

  // Spec files share one database. Leave no staff or leave rows behind: other
  // specs delete employees without first deleting their absence requests.
  async function clearReminderData(): Promise<void> {
    await prisma.reminderDelivery.deleteMany();
    await prisma.documentClassification.deleteMany();
    await prisma.document.deleteMany();
    await prisma.absenceRequest.deleteMany();
    await prisma.attendance.deleteMany();
    await prisma.attendanceSession.deleteMany();
    await prisma.employeeProfile.deleteMany();
    await prisma.employee.deleteMany();
  }

  afterAll(async () => {
    if (prisma) {
      await clearReminderData();
      await resetAuthData(prisma);
      await prisma.$disconnect();
    }
  });

  beforeEach(async () => {
    await resetAuthData(prisma);
    await clearReminderData();
    await mailpit("/api/v1/messages", { method: "DELETE" });
  });

  it("delivers the reminder with the expected sender, recipient and content", async () => {
    const requestId = await plannedLeave("wanjiru.atieno+leave@makina.test", "Wanjiru Ötieno-Njoroge", "SYN-001");

    expect(await runReminders({})).toBe(1);

    const messages = await receivedMessages();
    expect(messages).toHaveLength(1);
    const [message] = messages;
    expect(message.From).toEqual({ Name: "", Address: "mazingira-ops@example.go.ke" });
    expect(message.ReturnPath).toBe("mazingira-ops@example.go.ke");
    expect(message.To).toEqual([{ Name: "", Address: "wanjiru.atieno+leave@makina.test" }]);
    expect(message.Cc ?? []).toEqual([]);
    expect(message.Bcc ?? []).toEqual([]);
    expect(message.Subject).toBe(`Leave application reminder: ${longDate(addDays(todayNairobi(), 7))}`);
    expect(message.Text.replace(/\r\n/g, "\n").trimEnd()).toBe(
      "Dear Wanjiru Ötieno-Njoroge,\n\nYour planned leave begins in 7 days. " +
        "Please submit or confirm your leave application in good time.\n\nMazingiraOps",
    );
    expect(message.Attachments).toEqual([]);

    const delivery = await prisma.reminderDelivery.findFirstOrThrow({ where: { absenceRequestId: requestId } });
    expect(delivery.status).toBe("SENT");
    expect(delivery.message).toBeNull();
    expect(delivery.sentAt).toBeInstanceOf(Date);
  });

  it("sends from the address part of a display-name sender", async () => {
    await plannedLeave("staff@makina.test", "Synthetic Staff", "SYN-002");

    await runReminders({ from: '"MazingiraOps Makina" <ops@makina.test>' });

    const [message] = await receivedMessages();
    expect(message.From).toEqual({ Name: "MazingiraOps Makina", Address: "ops@makina.test" });
    expect(message.ReturnPath).toBe("ops@makina.test");
  });

  it("addresses each reminder to exactly the stored recipient", async () => {
    // Shapes the staff email validator accepts; each must reach one mailbox only.
    const recipients = [
      "o'neill@makina.test",
      "first.last@sub.makina.test",
      "name_with-dash@makina.test",
      "digits.123@makina.test",
    ];
    for (const [index, email] of recipients.entries()) {
      expect(createEmployeeSchema.shape.email.parse(email)).toBe(email);
      await plannedLeave(email, `Synthetic Staff ${index}`, `SYN-1${index}`);
    }

    expect(await runReminders({})).toBe(recipients.length);

    const messages = await receivedMessages();
    expect(messages.map((message) => message.To.map((to) => to.Address)).sort()).toEqual(
      recipients.map((email) => [email]).sort(),
    );
    for (const message of messages) {
      expect(message.Cc ?? []).toEqual([]);
      expect(message.Bcc ?? []).toEqual([]);
    }
  });

  it("records a failed delivery on rejected credentials and delivers on the next run", async () => {
    const requestId = await plannedLeave("staff@makina.test", "Synthetic Staff", "SYN-003");

    expect(await runReminders({ password: "wrong-password" })).toBe(1);
    expect(await receivedMessages()).toHaveLength(0);
    const failed = await prisma.reminderDelivery.findFirstOrThrow({ where: { absenceRequestId: requestId } });
    expect(failed.status).toBe("FAILED");
    expect(failed.message).toBe("Delivery failed; retry pending");
    expect(failed.sentAt).toBeNull();

    expect(await runReminders({})).toBe(1);
    expect(await receivedMessages()).toHaveLength(1);
    const sent = await prisma.reminderDelivery.findFirstOrThrow({ where: { absenceRequestId: requestId } });
    expect(sent.status).toBe("SENT");
    expect(await prisma.reminderDelivery.count({ where: { absenceRequestId: requestId } })).toBe(1);
  });

  it("records a failed delivery when the server requires credentials that are not configured", async () => {
    const requestId = await plannedLeave("staff@makina.test", "Synthetic Staff", "SYN-004");

    await runReminders({ username: undefined, password: undefined });

    expect(await receivedMessages()).toHaveLength(0);
    const delivery = await prisma.reminderDelivery.findFirstOrThrow({ where: { absenceRequestId: requestId } });
    expect(delivery.status).toBe("FAILED");
    expect(delivery.message).toBe("Delivery failed; retry pending");
  });

  it("records a failed delivery when the SMTP server cannot be reached", async () => {
    const requestId = await plannedLeave("staff@makina.test", "Synthetic Staff", "SYN-005");

    await runReminders({ port: CLOSED_PORT });

    const delivery = await prisma.reminderDelivery.findFirstOrThrow({ where: { absenceRequestId: requestId } });
    expect(delivery.status).toBe("FAILED");
    expect(delivery.message).toBe("Delivery failed; retry pending");
    expect(delivery.sentAt).toBeNull();
  });
});

import { randomBytes } from "node:crypto";
import "dotenv/config";
import { AppError } from "../common/errors/app-error.js";
import { getPrisma } from "../config/database.js";
import { env } from "../config/env.js";
import { recordAuditEvent } from "../modules/audit/audit.service.js";
import { parseProvisionArgs, USAGE } from "./provision-users.args.js";

type SupabaseAuthUser = { id: string; email?: string };

function requireServiceAccess() {
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
    throw new Error(
      "SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required to provision accounts. Add them to backend/.env.",
    );
  }
  return { url: env.SUPABASE_URL.replace(/\/$/, ""), serviceKey: env.SUPABASE_SERVICE_ROLE_KEY };
}

async function authAdmin(path: string, init: RequestInit = {}) {
  const { url, serviceKey } = requireServiceAccess();
  const response = await fetch(`${url}/auth/v1${path}`, {
    ...init,
    headers: {
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`,
      "Content-Type": "application/json",
      ...(init.headers ?? {}),
    },
  });
  const text = await response.text();
  const body = text ? (JSON.parse(text) as Record<string, unknown>) : null;
  return { status: response.status, body };
}

async function findAuthUserByEmail(email: string): Promise<SupabaseAuthUser | undefined> {
  for (let page = 1; page <= 10; page += 1) {
    const { status, body } = await authAdmin(`/admin/users?page=${page}&perPage=200`);
    if (status !== 200 || !body) return undefined;
    const users = (body.users ?? []) as SupabaseAuthUser[];
    const match = users.find((user) => user.email?.toLowerCase() === email);
    if (match) return match;
    if (users.length < 200) return undefined;
  }
  return undefined;
}

/** Creates (or reuses) the Supabase Auth account and returns its user id. */
async function ensureAuthUser(email: string, password: string, displayName?: string): Promise<string> {
  const { status, body } = await authAdmin("/admin/users", {
    method: "POST",
    body: JSON.stringify({ email, password, email_confirm: true, ...(displayName ? { display_name: displayName } : {}) }),
  });

  if (status === 200 || status === 201) {
    return (body as SupabaseAuthUser).id;
  }

  if (status === 422 || status === 409) {
    const existing = await findAuthUserByEmail(email);
    if (existing) {
      console.log(`Supabase already has an account for ${email}; reusing it.`);
      return existing.id;
    }
  }

  throw new Error(`Supabase rejected the account request (${status}): ${JSON.stringify(body)}`);
}

async function provision(create: { email: string; role: "ADMIN" | "TEACHER" | "PARENT"; name?: string; password?: string; schoolCode: string }) {
  const prisma = getPrisma();
  const school = await prisma.school.findUnique({ where: { code: create.schoolCode } });
  if (!school) throw new Error(`No school found with code "${create.schoolCode}".`);

  const password = create.password ?? randomBytes(9).toString("base64url");
  const authUserId = await ensureAuthUser(create.email, password, create.name);

  const user = await prisma.user.upsert({
    where: { schoolId_email: { schoolId: school.id, email: create.email } },
    update: { authUserId, status: "ACTIVE", displayName: create.name ?? undefined },
    create: {
      schoolId: school.id,
      authUserId,
      email: create.email,
      displayName: create.name,
      status: "ACTIVE",
    },
  });

  const role = await prisma.role.upsert({
    where: { key: create.role },
    update: {},
    create: { key: create.role, name: create.role },
  });

  await prisma.userRole.upsert({
    where: { userId_roleId: { userId: user.id, roleId: role.id } },
    update: {},
    create: { userId: user.id, roleId: role.id },
  });

  await recordAuditEvent({
    schoolId: school.id,
    action: "USER_PROVISIONED",
    entityType: "USER",
    entityId: user.id,
    newValue: { email: create.email, roles: [create.role] },
  });

  console.log(`
Provisioned ${create.role} account
  email    ${create.email}
  password ${password}${create.password ? "" : "   (generated — share it once, the user should change it)"}
  user id  ${user.id}
`);
}

async function listUsers() {
  const prisma = getPrisma();
  const users = await prisma.user.findMany({
    orderBy: { createdAt: "asc" },
    include: { roles: { include: { role: true } } },
  });

  if (users.length === 0) {
    console.log("No ERP users yet. Run: npm run provision -- create --email <email> --role ADMIN");
    return;
  }

  console.log(`ERP users (${users.length}):`);
  for (const user of users) {
    const roles = user.roles.map(({ role }) => role.key).join(", ") || "no role";
    console.log(`  ${user.email.padEnd(36)} ${roles.padEnd(20)} ${user.status}  last login: ${user.lastLoginAt?.toISOString() ?? "never"}`);
  }
}

async function main() {
  const command = parseProvisionArgs(process.argv.slice(2));
  if (command.kind === "help") {
    console.log(USAGE);
    return;
  }
  if (command.kind === "list") {
    await listUsers();
    return;
  }
  await provision(command);
}

main()
  .then(() => getPrisma().$disconnect())
  .catch(async (error: unknown) => {
    const message = error instanceof AppError || error instanceof Error ? error.message : String(error);
    console.error(`Provisioning failed: ${message}`);
    try {
      await getPrisma().$disconnect();
    } catch {
      /* the database was never reached */
    }
    process.exit(1);
  });

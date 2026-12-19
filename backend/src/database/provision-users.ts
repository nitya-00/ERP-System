import "dotenv/config";
import { AppError } from "../common/errors/app-error.js";
import { getPrisma } from "../config/database.js";
import { provisionErpUser } from "../modules/users/users.provisioning.js";
import { parseProvisionArgs, USAGE } from "./provision-users.args.js";

async function provision(create: {
  email: string;
  role: "ADMIN" | "TEACHER" | "PARENT";
  name?: string;
  password?: string;
  schoolCode: string;
}) {
  const prisma = getPrisma();
  const school = await prisma.school.findUnique({ where: { code: create.schoolCode } });
  if (!school) throw new Error(`No school found with code "${create.schoolCode}".`);

  const { user, password } = await provisionErpUser({
    schoolId: school.id,
    email: create.email,
    role: create.role,
    displayName: create.name,
    password: create.password,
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

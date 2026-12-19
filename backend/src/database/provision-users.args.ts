import { ROLES, type Role } from "../common/constants/roles.js";

export const USAGE = `Provision ERP accounts (Supabase Auth user + ERP user + role).

Usage:
  npm run provision -- create --email <email> --role <ADMIN|TEACHER|PARENT> [options]
  npm run provision -- list
  npm run provision -- help

Options for create:
  --email     required, login address
  --role      required, one of ${ROLES.join(", ")}
  --name      display name shown in the portal
  --password  initial password (min 8 chars); generated and printed when omitted
  --school    school code (default NHATC)
`;

export type CreateCommand = {
  kind: "create";
  email: string;
  role: Role;
  name?: string;
  password?: string;
  schoolCode: string;
};

export type ProvisionCommand = CreateCommand | { kind: "list" } | { kind: "help" };

function readOptions(tokens: string[]): Record<string, string> {
  const options: Record<string, string> = {};
  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index];
    if (!token.startsWith("--")) throw new Error(`Unexpected argument "${token}".`);
    const key = token.slice(2);
    const value = tokens[index + 1];
    if (!value || value.startsWith("--")) throw new Error(`Missing value for --${key}.`);
    options[key] = value;
    index += 1;
  }
  return options;
}

/** Pure CLI parser so provisioning arguments can be unit tested without side effects. */
export function parseProvisionArgs(argv: string[]): ProvisionCommand {
  const [command, ...rest] = argv;

  if (!command || command === "help" || command === "--help") return { kind: "help" };
  if (command === "list") return { kind: "list" };
  if (command !== "create") throw new Error(`Unknown command "${command}".`);

  const options = readOptions(rest);
  const email = options.email?.trim().toLowerCase();
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error("A valid --email is required.");
  }

  const role = options.role?.trim().toUpperCase() as Role | undefined;
  if (!role || !(ROLES as readonly string[]).includes(role)) {
    throw new Error(`--role must be one of ${ROLES.join(", ")}.`);
  }

  const password = options.password;
  if (password && password.length < 8) throw new Error("--password must be at least 8 characters.");

  const name = options.name?.trim();
  const schoolCode = options.school?.trim() || "NHATC";

  return { kind: "create", email, role, name, password, schoolCode };
}

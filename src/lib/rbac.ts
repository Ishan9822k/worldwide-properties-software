export type Role = "admin" | "accounts" | "associate" | "customer";

export type Permission =
  | "inventory.read" | "inventory.write"
  | "customers.read" | "customers.write"
  | "bookings.read" | "bookings.write" | "bookings.cancel"
  | "payments.read" | "payments.write" | "payments.reverse"
  | "associates.manage" | "commission.manage" | "payouts.manage"
  | "reports.read" | "settings.manage" | "users.manage" | "audit.read";

const MATRIX: Record<Role, Permission[]> = {
  admin: [
    "inventory.read", "inventory.write", "customers.read", "customers.write",
    "bookings.read", "bookings.write", "bookings.cancel", "payments.read", "payments.write", "payments.reverse",
    "associates.manage", "commission.manage", "payouts.manage", "reports.read", "settings.manage", "users.manage", "audit.read",
  ],
  accounts: ["inventory.read", "customers.read", "bookings.read", "payments.read", "payments.write", "payments.reverse", "payouts.manage", "reports.read"],
  // Associates only ever reach data through owner-scoped queries (see src/data/scope.ts).
  associate: ["inventory.read", "customers.read", "bookings.read", "customers.write"],
  customer: [],
};

export const can = (role: Role, p: Permission) => MATRIX[role].includes(p);
export const isStaff = (role: Role) => role === "admin" || role === "accounts";
export const permissionMatrix = MATRIX;

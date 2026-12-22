// Server-only allowlist check. Never import this file in frontend/client code.
const DEFAULT_SUPER_ADMIN_EMAIL = 'hiddenvirus3002@gmail.com';

export function getAuthorizedSuperAdminEmail(): string {
  const fromEnv = process.env['SUPER_ADMIN_EMAIL']?.trim().toLowerCase();
  return fromEnv || DEFAULT_SUPER_ADMIN_EMAIL;
}

export function isAuthorizedSuperAdmin(
  email: string | undefined,
  emailVerified: boolean | undefined,
): boolean {
  if (!email || !emailVerified) {
    return false;
  }
  return email.trim().toLowerCase() === getAuthorizedSuperAdminEmail();
}

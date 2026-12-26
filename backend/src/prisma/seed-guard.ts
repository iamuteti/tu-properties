/**
 * The demo seed deletes every organization and creates logins whose password
 * is published. It must never run against a database that holds real data.
 */
export async function assertDemoSeedAllowed(prisma: {
  organization: { count: () => Promise<number> };
}): Promise<void> {
  if (process.env.NODE_ENV === 'production') {
    throw new Error(
      'Refusing to seed demo data with NODE_ENV=production. For a real install run db:seed:roles, then db:create-admin.',
    );
  }
  const existing = await prisma.organization.count();
  if (existing > 0 && process.env.ALLOW_DEMO_RESET !== 'true') {
    throw new Error(
      `Refusing to seed demo data: it would delete ${existing} existing organization(s). Set ALLOW_DEMO_RESET=true if that is what you want.`,
    );
  }
}

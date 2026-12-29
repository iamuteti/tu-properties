/**
 * Demo logins are public, so a demo organization must never send anything out:
 * no email and no SMS, whatever a visitor types as the destination.
 */
export async function isDemoOrganization(
  prisma: {
    organization: {
      findUnique: (args: {
        where: { id: string };
        select: { isDemo: true };
      }) => PromiseLike<{ isDemo: boolean } | null>;
    };
  },
  organizationId: string | null | undefined,
): Promise<boolean> {
  if (!organizationId) return false;
  const organization = await prisma.organization.findUnique({
    where: { id: organizationId },
    select: { isDemo: true },
  });
  return organization?.isDemo === true;
}

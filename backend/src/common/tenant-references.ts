import { BadRequestException } from '@nestjs/common';
import type { PrismaService } from '@/prisma/prisma.service';

type Model = 'agreement' | 'invoice' | 'landlord' | 'receipt';

interface Countable {
  count(args: {
    where: { id: { in: string[] }; organizationId: string };
  }): Promise<number>;
}

/**
 * A foreign id in a request body is client input: connecting it unchecked lets
 * one organization attach its records to another's. Blank ids are ignored.
 */
export async function assertOwnReferences(
  prisma: PrismaService,
  organizationId: string | undefined,
  references: Partial<Record<Model, (string | null | undefined)[]>>,
): Promise<void> {
  if (!organizationId) return; // platform Super Admin
  for (const [model, values] of Object.entries(references)) {
    const ids = [...new Set((values ?? []).filter(Boolean))] as string[];
    if (ids.length === 0) continue;
    const delegate = prisma[model as Model] as unknown as Countable;
    const owned = await delegate.count({
      where: { id: { in: ids }, organizationId },
    });
    if (owned !== ids.length) {
      throw new BadRequestException(`Unknown ${model} for this organization`);
    }
  }
}

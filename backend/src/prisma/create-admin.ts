import { PrismaClient, UserRole } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { Pool } from 'pg';
import * as bcrypt from 'bcrypt';
import * as dotenv from 'dotenv';

dotenv.config();

/**
 * Create the platform administrator of a real install, or reset its password.
 * Reads ADMIN_EMAIL and ADMIN_PASSWORD from the environment so that no
 * credential is ever written into the source or the database seed.
 */
async function main() {
  const email = process.env.ADMIN_EMAIL?.trim();
  const password = process.env.ADMIN_PASSWORD ?? '';
  if (!email || password.length < 12 || password === 'Password123!') {
    throw new Error(
      'Set ADMIN_EMAIL and ADMIN_PASSWORD (12+ characters, not the demo one).',
    );
  }

  const prisma = new PrismaClient({
    adapter: new PrismaPg(
      new Pool({ connectionString: process.env.DATABASE_URL }),
    ),
  });
  try {
    const passwordHash = await bcrypt.hash(password, 12);
    const user = await prisma.user.upsert({
      where: { email },
      update: { passwordHash, role: UserRole.SUPER_ADMIN, emailVerified: true },
      create: {
        email,
        passwordHash,
        firstName: 'Platform',
        lastName: 'Admin',
        role: UserRole.SUPER_ADMIN,
        emailVerified: true,
      },
    });
    await prisma.session.updateMany({
      where: { userId: user.id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    console.log(`Super Admin ready: ${email}`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});

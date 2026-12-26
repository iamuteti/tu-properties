import { Injectable, OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { Pool } from 'pg';

@Injectable()
export class PrismaService
  extends PrismaClient
  implements OnModuleInit, OnModuleDestroy
{
  constructor() {
    const adapter = new PrismaPg(
      new Pool({
        connectionString:
          process.env.DATABASE_URL ||
          'postgresql://username:password@localhost:5432/tuhame',
      }),
    );

    super({
      adapter,
      // Credential columns never leave the database unless a query asks for
      // them by name (`omit: { passwordHash: false }`). This also covers every
      // nested `include: { user: true }`.
      omit: {
        user: {
          passwordHash: true,
          mfaSecret: true,
          resetPasswordToken: true,
          verifyEmailToken: true,
        },
      },
    });
  }

  async onModuleInit() {
    await this.$connect();
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }
}

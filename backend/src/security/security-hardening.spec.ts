import { ExecutionContext, ValidationPipe } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { assertOwnReferences } from '@/common/tenant-references';
import { getJwtSecret } from '@/common/security/jwt-secret';
import { UpdateTenantDto } from '@/modules/tenants/dto/tenant.dto';
import { CreateUserDto, UpdateUserDto } from '@/modules/users/dto/user.dto';
import { UsersService } from '@/modules/users/users.service';
import { AuthController } from '@/modules/auth/auth.controller';
import { assertDemoSeedAllowed } from '@/prisma/seed-guard';
import { RateLimitGuard } from './guards/rate-limit.guard';

const pipe = new ValidationPipe({ whitelist: true, transform: true });
const clean = (metatype: any, body: object) =>
  pipe.transform(body, { type: 'body', metatype });
const config = (values: Record<string, string>) =>
  ({ get: (key: string) => values[key] }) as any;

describe('security hardening', () => {
  it('has no open registration route', () => {
    expect((AuthController.prototype as any).register).toBeUndefined();
  });

  it('strips server-owned fields from user and tenant bodies', async () => {
    const injected = {
      organization: { connect: { id: 'other' } },
      organizationId: 'other',
      passwordHash: 'x',
      emailVerified: true,
      code: 'T999',
    };
    expect({ ...(await clean(UpdateTenantDto, injected)) }).toEqual({});
    const user = await clean(UpdateUserDto, injected);
    expect({ ...user }).toEqual({});
    await expect(
      clean(CreateUserDto, { email: 'not-an-email' }),
    ).rejects.toThrow();
  });

  it('lets only a platform administrator grant Super Admin', () => {
    const users = new UsersService({} as never);
    expect(() => users.assertMayGrantRole('SUPER_ADMIN', 'org-1')).toThrow();
    expect(() => users.assertMayGrantRole('ADMIN', 'org-1')).not.toThrow();
    expect(() => users.assertMayGrantRole('SUPER_ADMIN')).not.toThrow();
  });

  it("rejects another organization's record ids", async () => {
    const prisma = { invoice: { count: jest.fn().mockResolvedValue(0) } };
    await expect(
      assertOwnReferences(prisma as any, 'org-1', { invoice: ['theirs'] }),
    ).rejects.toThrow('Unknown invoice');
    expect(prisma.invoice.count).toHaveBeenCalledWith({
      where: { id: { in: ['theirs'] }, organizationId: 'org-1' },
    });
  });

  it('refuses a missing or weak JWT secret', () => {
    expect(() => getJwtSecret(config({}))).toThrow();
    expect(() =>
      getJwtSecret(
        config({ JWT_SECRET: 'abcd1234wxyz', NODE_ENV: 'production' }),
      ),
    ).toThrow();
    expect(getJwtSecret(config({ JWT_SECRET: 'dev-only' }))).toBe('dev-only');
  });

  it('refuses to wipe a database that has organizations', async () => {
    const db = { organization: { count: jest.fn().mockResolvedValue(2) } };
    await expect(assertDemoSeedAllowed(db)).rejects.toThrow('Refusing');
  });

  it('ignores a forged X-Forwarded-For when rate limiting', () => {
    const reflector = {
      get: () => ({ limit: 1, ttl: 60_000 }),
    } as unknown as Reflector;
    const guard = new RateLimitGuard(reflector);
    const context = (forged: string) =>
      ({
        getHandler: () => null,
        switchToHttp: () => ({
          getRequest: () => ({
            ip: '203.0.113.9',
            url: '/auth/login',
            headers: { 'x-forwarded-for': forged },
          }),
        }),
      }) as unknown as ExecutionContext;
    expect(guard.canActivate(context('10.0.0.1'))).toBe(true);
    expect(() => guard.canActivate(context('10.0.0.2'))).toThrow();
  });
});

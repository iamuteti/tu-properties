import { ConfigService } from '@nestjs/config';

const KNOWN_PLACEHOLDERS = [
  'superSecretKey',
  'abcd1234wxyz',
  '<strong-random-value>',
];

/**
 * The signing key for every session token. There is no fallback: a key that is
 * public in the source would let anyone mint a Super Admin session, so the API
 * refuses to start instead.
 */
export function getJwtSecret(config: ConfigService): string {
  const secret = config.get<string>('JWT_SECRET')?.trim();
  if (!secret) {
    throw new Error('JWT_SECRET is not set. Generate: openssl rand -base64 48');
  }
  if (
    config.get<string>('NODE_ENV') === 'production' &&
    (secret.length < 32 || KNOWN_PLACEHOLDERS.includes(secret))
  ) {
    throw new Error(
      'JWT_SECRET is too weak for production (32+ random characters required). Generate: openssl rand -base64 48',
    );
  }
  return secret;
}

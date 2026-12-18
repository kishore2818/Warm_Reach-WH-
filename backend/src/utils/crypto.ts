import crypto from 'crypto';

export function hashToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export function generateVerificationCode(): string {
  const bytes = crypto.randomBytes(6);
  return bytes.toString('hex').toUpperCase();
}

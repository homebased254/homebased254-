import crypto from 'crypto';
import type { Request, Response, NextFunction } from 'express';
import { ADMIN_PASSWORD } from '../src/types.ts';

const TOKEN_TTL_MS = 24 * 60 * 60 * 1000;

function getAdminSigningSecret(): string {
  return (
    process.env.ADMIN_SESSION_SECRET ||
    process.env.ZETUPAY_SECRET_KEY ||
    process.env.ADMIN_PASSWORD ||
    ADMIN_PASSWORD ||
    'hbe_admin_internal_secret_2026'
  ).trim();
}

export function getExpectedAdminPassword(): string {
  return (process.env.ADMIN_PASSWORD || ADMIN_PASSWORD || 'homebased254.').trim();
}

export interface AdminTokenPayload {
  role: 'admin';
  name: string;
  iat: number;
  exp: number;
}

export function createAdminAuthToken(adminName: string = 'Super Administrator'): {
  token: string;
  expiresAt: number;
  adminName: string;
} {
  const now = Date.now();
  const expiresAt = now + TOKEN_TTL_MS;
  const cleanName = (adminName || 'Super Administrator').trim().slice(0, 80);
  const payload: AdminTokenPayload = {
    role: 'admin',
    name: cleanName,
    iat: now,
    exp: expiresAt
  };

  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sigHex = crypto
    .createHmac('sha256', getAdminSigningSecret())
    .update(payloadB64)
    .digest('hex');

  return {
    token: `${payloadB64}.${sigHex}`,
    expiresAt,
    adminName: cleanName
  };
}

export function verifyAdminAuthToken(rawToken?: string | null): AdminTokenPayload | null {
  if (!rawToken || typeof rawToken !== 'string') return null;
  const clean = rawToken.replace(/^Bearer\s+/i, '').trim();
  const parts = clean.split('.');
  if (parts.length !== 2) return null;

  const [payloadB64, providedHex] = parts;
  if (!payloadB64 || !providedHex) return null;

  const expectedHex = crypto
    .createHmac('sha256', getAdminSigningSecret())
    .update(payloadB64)
    .digest('hex');

  const expectedBuf = Buffer.from(expectedHex, 'utf8');
  const providedBuf = Buffer.from(providedHex.toLowerCase(), 'utf8');
  if (expectedBuf.length !== providedBuf.length) return null;
  if (!crypto.timingSafeEqual(expectedBuf, providedBuf)) return null;

  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as AdminTokenPayload;
    if (!parsed || parsed.role !== 'admin' || !parsed.exp || parsed.exp <= Date.now()) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function extractAdminTokenFromRequest(req: Request): string {
  const authHeader = req.headers.authorization;
  if (typeof authHeader === 'string' && authHeader.toLowerCase().startsWith('bearer ')) {
    return authHeader.slice(7).trim();
  }
  const headerToken = req.headers['x-admin-token'];
  if (typeof headerToken === 'string' && headerToken.trim()) {
    return headerToken.trim();
  }
  if (typeof req.query?.adminToken === 'string' && req.query.adminToken.trim()) {
    return req.query.adminToken.trim();
  }
  return '';
}

export function isRequestAuthorizedAdmin(req: Request): AdminTokenPayload | null {
  const token = extractAdminTokenFromRequest(req);
  return verifyAdminAuthToken(token);
}

export function requireAdmin(req: Request, res: Response, next: NextFunction) {
  const payload = isRequestAuthorizedAdmin(req);
  if (!payload) {
    return res.status(401).json({
      success: false,
      error: 'Administrator authorization required. Please log in to the Admin Control Center.'
    });
  }
  (req as any).adminUser = payload;
  next();
}

/**
 * Generates an unguessable HMAC token scoped to a specific receiptNumber
 * so customers can open & download their receipt PDF via WhatsApp/public link securely.
 */
export function createReceiptShareToken(receiptNumber: string): string {
  return crypto
    .createHmac('sha256', `${getAdminSigningSecret()}::receipt-share`)
    .update(String(receiptNumber || '').trim().toUpperCase())
    .digest('hex')
    .slice(0, 28);
}

export function verifyReceiptShareToken(receiptNumber: string, token?: string | null): boolean {
  if (!receiptNumber || !token || typeof token !== 'string') return false;
  const expected = createReceiptShareToken(receiptNumber);
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(token.trim().toLowerCase(), 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

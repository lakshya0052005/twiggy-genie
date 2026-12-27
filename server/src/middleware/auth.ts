import type { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { User, type IUser } from '../models/index.js';
import { UnauthorizedError } from '../utils/errors.js';

export interface AuthTokenPayload {
  sub: string;
  email: string;
  isEvalUser?: boolean;
  iat?: number;
  exp?: number;
}

export interface AuthenticatedRequest extends Request {
  user?: IUser;
  authPayload?: AuthTokenPayload;
}

export function signAuthToken(user: Pick<IUser, '_id' | 'email' | 'isEvalUser'>): string {
  const payload: AuthTokenPayload = {
    sub: user._id.toString(),
    email: user.email,
    isEvalUser: Boolean(user.isEvalUser)
  };
  return jwt.sign(payload, env.JWT_SECRET, { expiresIn: '7d' });
}

export async function authenticateBearerToken(token: string): Promise<{
  user: IUser;
  payload: AuthTokenPayload;
}> {
  let decoded: AuthTokenPayload;
  try {
    decoded = jwt.verify(token, env.JWT_SECRET) as AuthTokenPayload;
  } catch {
    throw new UnauthorizedError('Invalid or expired authentication token', 'INVALID_TOKEN');
  }

  if (!decoded?.sub) {
    throw new UnauthorizedError('Malformed authentication token', 'INVALID_TOKEN');
  }

  const user = await User.findById(decoded.sub);
  if (!user) {
    throw new UnauthorizedError('Authenticated user account not found', 'USER_NOT_FOUND');
  }

  return { user, payload: decoded };
}

function extractBearerHeader(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || typeof header !== 'string') return null;
  const parts = header.trim().split(/\s+/);
  if (parts.length !== 2 || parts[0].toLowerCase() !== 'bearer' || !parts[1]) {
    return null;
  }
  return parts[1];
}

export async function requireAuth(
  req: AuthenticatedRequest,
  _res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const token = extractBearerHeader(req);
    if (!token) {
      throw new UnauthorizedError('Missing Authorization: Bearer token', 'MISSING_TOKEN');
    }
    const { user, payload } = await authenticateBearerToken(token);
    req.user = user;
    req.authPayload = payload;
    next();
  } catch (err) {
    next(err);
  }
}

/**
 * Allows token via Authorization header OR ?token= query param ONLY for browser EventSource SSE endpoints.
 */
export async function requireSseAuth(
  req: AuthenticatedRequest,
  _res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const headerToken = extractBearerHeader(req);
    const queryToken = typeof req.query.token === 'string' ? req.query.token.trim() : null;
    const token = headerToken || queryToken;
    if (!token) {
      throw new UnauthorizedError('Missing authentication token for stream', 'MISSING_TOKEN');
    }
    const { user, payload } = await authenticateBearerToken(token);
    req.user = user;
    req.authPayload = payload;
    next();
  } catch (err) {
    next(err);
  }
}

/**
 * Strict Bearer auth middleware for the /mcp Streamable HTTP endpoint.
 */
export async function requireMcpAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const token = extractBearerHeader(req);
    if (!token) {
      res.setHeader('WWW-Authenticate', 'Bearer realm="twiggy-genie-mcp"');
      res.status(401).json({
        jsonrpc: '2.0',
        error: {
          code: -32001,
          message: 'Unauthorized: Bearer token is required'
        },
        id: null
      });
      return;
    }
    const { user, payload } = await authenticateBearerToken(token);
    req.user = user;
    req.authPayload = payload;
    next();
  } catch (err) {
    res.setHeader('WWW-Authenticate', 'Bearer realm="twiggy-genie-mcp", error="invalid_token"');
    res.status(401).json({
      jsonrpc: '2.0',
      error: {
        code: -32001,
        message: (err as Error).message || 'Unauthorized'
      },
      id: null
    });
  }
}

import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { CognitoJwtVerifier } from 'aws-jwt-verify';
import { User, UserRole, TABLE_NAMES } from '@warmreach/shared';
import { env } from '../config/env';
import { getItem } from '../repositories/baseRepo';
import { ForbiddenError, UnauthorizedError } from '../utils/errors';

export interface AuthUser {
  userId: string;
  email: string;
  name: string;
  role: UserRole;
  shelterId?: string;
  collectionCenterId?: string;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

const cognitoVerifier =
  env.COGNITO_USER_POOL_ID && env.COGNITO_CLIENT_ID
    ? CognitoJwtVerifier.create({
        userPoolId: env.COGNITO_USER_POOL_ID,
        tokenUse: 'id',
        clientId: env.COGNITO_CLIENT_ID,
      })
    : null;

export function signLocalToken(user: User): string {
  return jwt.sign(
    {
      sub: user.userId,
      email: user.email,
      role: user.role,
    },
    env.JWT_SECRET,
    { expiresIn: '24h' }
  );
}

export async function authenticate(
  req: Request,
  _res: Response,
  next: NextFunction
) {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new UnauthorizedError('Missing or invalid Authorization header');
    }

    const token = authHeader.slice(7).trim();
    let userId: string;

    if (cognitoVerifier) {
      const payload = await cognitoVerifier.verify(token);
      userId = payload.sub;
    } else {
      const payload = jwt.verify(token, env.JWT_SECRET) as { sub: string };
      userId = payload.sub;
    }

    const dbUser = await getItem<User>(TABLE_NAMES.Users, { userId });
    if (!dbUser) {
      throw new UnauthorizedError('User account not found');
    }
    if (dbUser.status === 'PENDING_APPROVAL') {
      throw new ForbiddenError('Account is pending administrator approval');
    }
    if (dbUser.status === 'REJECTED' || dbUser.status === 'SUSPENDED') {
      throw new ForbiddenError('Account is rejected or suspended');
    }

    req.user = {
      userId: dbUser.userId,
      email: dbUser.email,
      name: dbUser.name,
      role: dbUser.role,
      shelterId: dbUser.shelterId,
      collectionCenterId: dbUser.collectionCenterId,
    };

    next();
  } catch (err) {
    if (err instanceof UnauthorizedError || err instanceof ForbiddenError) {
      next(err);
    } else {
      next(new UnauthorizedError('Invalid or expired authentication token'));
    }
  }
}

export function requireRoles(...allowedRoles: UserRole[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) {
      return next(new UnauthorizedError('Authentication required'));
    }
    if (!allowedRoles.includes(req.user.role)) {
      return next(
        new ForbiddenError(
          `Role ${req.user.role} is not authorized to perform this action`
        )
      );
    }
    next();
  };
}

import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { v4 as uuidv4 } from 'uuid';
import {
  User,
  TABLE_NAMES,
  registerSchema,
  loginSchema,
} from '@warmreach/shared';
import { listAll, putItem, getItem, updateItem } from '../repositories/baseRepo';
import { authenticate, signLocalToken } from '../middleware/auth';
import { validateBody } from '../middleware/validate';
import { ConflictError, ForbiddenError, UnauthorizedError } from '../utils/errors';
import {
  getNotificationsForUser,
  markAllNotificationsRead,
  markNotificationRead,
} from '../services/notificationService';

const router = Router();

interface StoredUser extends User {
  passwordHash?: string;
}

router.post('/auth/register', validateBody(registerSchema), async (req, res, next) => {
  try {
    const {
      email,
      password,
      name,
      role,
      phone,
      operatingArea,
      carryingCapacity,
      shelterName,
      location,
      aadhaarNumber,
      previousWorkImages,
    } = req.body;

    // Never allow public signup to grant ADMIN privileges
    if ((role as string) === 'ADMIN') {
      throw new ForbiddenError('Administrator accounts cannot be created via public signup');
    }

    const users = await listAll<StoredUser>(TABLE_NAMES.Users);
    if (users.some((u) => u.email.toLowerCase() === email.toLowerCase())) {
      throw new ConflictError('An account with this email already exists');
    }

    const requiresApproval =
      role === 'DONOR' ||
      role === 'VOLUNTEER' ||
      role === 'SHELTER_MANAGER';
    const nowIso = new Date().toISOString();
    const passwordHash = await bcrypt.hash(password, 10);
    const user: StoredUser = {
      userId: `USR-${uuidv4()}`,
      email: email.toLowerCase(),
      name,
      role,
      status: requiresApproval ? 'PENDING_APPROVAL' : 'ACTIVE',
      phone,
      aadhaarNumber,
      previousWorkImages,
      shelterName,
      location,
      operatingArea,
      carryingCapacity,
      availability: role === 'VOLUNTEER' ? true : undefined,
      passwordHash,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    await putItem(TABLE_NAMES.Users, user);
    const { passwordHash: _, ...safeUser } = user;

    if (requiresApproval) {
      return res.status(201).json({
        user: safeUser,
        pendingApproval: true,
        message: 'Registration submitted. Your account is pending administrator approval.',
      });
    }

    const token = signLocalToken(user);
    res.status(201).json({ user: safeUser, token, pendingApproval: false });
  } catch (err) {
    next(err);
  }
});

router.post('/auth/login', validateBody(loginSchema), async (req, res, next) => {
  try {
    const { email, password } = req.body;
    const users = await listAll<StoredUser>(TABLE_NAMES.Users);
    const user = users.find((u) => u.email.toLowerCase() === email.toLowerCase());

    if (!user || !user.passwordHash) {
      throw new UnauthorizedError('Invalid email or password');
    }

    const valid = await bcrypt.compare(password, user.passwordHash);
    if (!valid) {
      throw new UnauthorizedError('Invalid email or password');
    }

    if (user.status === 'PENDING_APPROVAL') {
      throw new ForbiddenError('Your account is pending administrator approval');
    }
    if (user.status === 'REJECTED' || user.status === 'SUSPENDED') {
      throw new ForbiddenError('Your account has been rejected or suspended');
    }

    const token = signLocalToken(user);
    const { passwordHash: _, ...safeUser } = user;
    res.json({ user: safeUser, token });
  } catch (err) {
    next(err);
  }
});

router.get('/users/me', authenticate, async (req, res, next) => {
  try {
    const user = await getItem<StoredUser>(TABLE_NAMES.Users, {
      userId: req.user!.userId,
    });
    if (!user) throw new UnauthorizedError('User not found');
    const { passwordHash: _, ...safeUser } = user;
    res.json(safeUser);
  } catch (err) {
    next(err);
  }
});

router.patch('/users/me', authenticate, async (req, res, next) => {
  try {
    const { name, phone, operatingArea, carryingCapacity } = req.body;
    const nowIso = new Date().toISOString();
    const updated = await updateItem(
      TABLE_NAMES.Users,
      { userId: req.user!.userId },
      'SET #n = :name, phone = :phone, operatingArea = :area, carryingCapacity = :cap, updatedAt = :now',
      {
        ':name': name ?? req.user!.name,
        ':phone': phone ?? null,
        ':area': operatingArea ?? null,
        ':cap': carryingCapacity ?? null,
        ':now': nowIso,
      },
      { '#n': 'name' }
    );
    const { passwordHash: _, ...safeUser } = updated as StoredUser;
    res.json(safeUser);
  } catch (err) {
    next(err);
  }
});

router.patch('/users/me/availability', authenticate, async (req, res, next) => {
  try {
    const { availability } = req.body;
    const updated = await updateItem(
      TABLE_NAMES.Users,
      { userId: req.user!.userId },
      'SET availability = :avail, updatedAt = :now',
      {
        ':avail': Boolean(availability),
        ':now': new Date().toISOString(),
      }
    );
    const { passwordHash: _, ...safeUser } = updated as StoredUser;
    res.json(safeUser);
  } catch (err) {
    next(err);
  }
});

router.get('/users/me/notifications', authenticate, async (req, res, next) => {
  try {
    const notifications = await getNotificationsForUser(req.user!.userId);
    res.json({ items: notifications });
  } catch (err) {
    next(err);
  }
});

router.patch('/notifications/:id/read', authenticate, async (req, res, next) => {
  try {
    await markNotificationRead(req.params.id, req.user!.userId);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

router.post('/notifications/read-all', authenticate, async (req, res, next) => {
  try {
    const count = await markAllNotificationsRead(req.user!.userId);
    res.json({ markedRead: count });
  } catch (err) {
    next(err);
  }
});

export default router;

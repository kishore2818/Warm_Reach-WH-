import { Router } from 'express';
import {
  Delivery,
  DeliveryTask,
  Reservation,
  TABLE_NAMES,
  User,
  VerificationToken,
  claimTaskSchema,
  deliveryVerifySchema,
  pickupConfirmSchema,
} from '@warmreach/shared';
import { authenticate, requireRoles } from '../middleware/auth';
import { validateBody } from '../middleware/validate';
import { getItem, listAll, updateItem } from '../repositories/baseRepo';
import { ConflictError, ForbiddenError, NotFoundError } from '../utils/errors';
import { claimDeliveryTask } from '../transactions/claimInventory';
import { releaseReservation } from '../transactions/releaseReservation';
import { confirmPickup } from '../transactions/confirmPickup';
import { confirmDeliveryStop } from '../transactions/confirmDelivery';
import { getTimelineForResource, recordDeliveryEvent } from '../services/auditService';

const router = Router();

router.get('/tasks', authenticate, async (req, res, next) => {
  try {
    let items = await listAll<DeliveryTask>(TABLE_NAMES.DeliveryTasks);
    if (req.query.status) {
      items = items.filter((t) => t.status === req.query.status);
    }
    if (req.query.category) {
      items = items.filter((t) => t.category === req.query.category);
    }
    if (req.query.operatingArea) {
      items = items.filter((t) =>
        t.operatingArea
          .toLowerCase()
          .includes(String(req.query.operatingArea).toLowerCase())
      );
    }
    items.sort((a, b) => b.priorityScore - a.priorityScore);
    res.json({ items });
  } catch (err) {
    next(err);
  }
});

router.get('/tasks/:id', authenticate, async (req, res, next) => {
  try {
    const task = await getItem<DeliveryTask>(TABLE_NAMES.DeliveryTasks, {
      taskId: req.params.id,
    });
    if (!task) throw new NotFoundError('Delivery task not found');
    res.json(task);
  } catch (err) {
    next(err);
  }
});

router.post(
  '/tasks/:id/claim',
  authenticate,
  requireRoles('VOLUNTEER', 'ADMIN'),
  validateBody(claimTaskSchema),
  async (req, res, next) => {
    try {
      const idempotencyKey =
        req.body.idempotencyKey ||
        (req.headers['idempotency-key'] as string | undefined);

      const result = await claimDeliveryTask({
        taskId: req.params.id,
        volunteerId: req.user!.userId,
        volunteerName: req.user!.name,
        idempotencyKey,
      });

      res.status(result.idempotentReplay ? 200 : 201).json(result);
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/tasks/:id/release',
  authenticate,
  requireRoles('VOLUNTEER', 'CENTER_MANAGER', 'ADMIN'),
  async (req, res, next) => {
    try {
      const task = await getItem<DeliveryTask>(TABLE_NAMES.DeliveryTasks, {
        taskId: req.params.id,
      });
      if (!task) throw new NotFoundError('Delivery task not found');
      if (!task.reservationId) {
        throw new ConflictError('Task does not have an active reservation');
      }
      if (
        req.user!.role === 'VOLUNTEER' &&
        task.assignedVolunteerId !== req.user!.userId
      ) {
        throw new ForbiddenError('You can only release your own claimed task');
      }

      const result = await releaseReservation({
        reservationId: task.reservationId,
        reason: 'RELEASED',
        actorId: req.user!.userId,
        actorRole: req.user!.role,
      });

      res.json(result);
    } catch (err) {
      next(err);
    }
  }
);

router.get('/deliveries', authenticate, async (req, res, next) => {
  try {
    let items = await listAll<Delivery>(TABLE_NAMES.Deliveries);

    if (req.user!.role === 'VOLUNTEER') {
      items = items.filter((d) => d.volunteerId === req.user!.userId);
    } else if (req.user!.role === 'SHELTER_MANAGER' && req.user!.shelterId) {
      items = items.filter((d) =>
        d.stops.some((s) => s.shelterId === req.user!.shelterId)
      );
    } else if (
      req.user!.role === 'CENTER_MANAGER' &&
      req.user!.collectionCenterId
    ) {
      items = items.filter(
        (d) => d.collectionCenterId === req.user!.collectionCenterId
      );
    }

    if (req.query.status) {
      items = items.filter((d) => d.status === req.query.status);
    }

    items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    res.json({ items });
  } catch (err) {
    next(err);
  }
});

router.get('/deliveries/:id', authenticate, async (req, res, next) => {
  try {
    const delivery = await getItem<Delivery>(TABLE_NAMES.Deliveries, {
      deliveryId: req.params.id,
    });
    if (!delivery) throw new NotFoundError('Delivery not found');
    res.json(delivery);
  } catch (err) {
    next(err);
  }
});

router.post(
  '/deliveries/:id/pickup',
  authenticate,
  requireRoles('VOLUNTEER', 'CENTER_MANAGER', 'ADMIN'),
  validateBody(pickupConfirmSchema),
  async (req, res, next) => {
    try {
      const delivery = await getItem<Delivery>(TABLE_NAMES.Deliveries, {
        deliveryId: req.params.id,
      });
      if (!delivery) throw new NotFoundError('Delivery not found');

      const volunteerId =
        req.user!.role === 'VOLUNTEER' ? req.user!.userId : delivery.volunteerId;

      const idempotencyKey =
        req.body.idempotencyKey ||
        (req.headers['idempotency-key'] as string | undefined);

      const result = await confirmPickup({
        deliveryId: req.params.id,
        volunteerId,
        verificationCode: req.body.verificationCode,
        idempotencyKey,
      });

      res.json(result);
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/deliveries/:id/start',
  authenticate,
  requireRoles('VOLUNTEER', 'ADMIN'),
  async (req, res, next) => {
    try {
      const delivery = await getItem<Delivery>(TABLE_NAMES.Deliveries, {
        deliveryId: req.params.id,
      });
      if (!delivery) throw new NotFoundError('Delivery not found');
      if (
        req.user!.role === 'VOLUNTEER' &&
        delivery.volunteerId !== req.user!.userId
      ) {
        throw new ForbiddenError('Only the assigned volunteer can start transit');
      }
      if (delivery.status !== 'PICKED_UP') {
        throw new ConflictError('Pickup must be confirmed before starting transit');
      }

      const nowIso = new Date().toISOString();
      const updated = await updateItem(
        TABLE_NAMES.Deliveries,
        { deliveryId: delivery.deliveryId },
        'SET #st = :st, updatedAt = :now',
        { ':st': 'IN_TRANSIT', ':now': nowIso },
        { '#st': 'status' }
      );

      await recordDeliveryEvent({
        resourceId: delivery.deliveryId,
        resourceType: 'DELIVERY',
        previousStatus: 'PICKED_UP',
        newStatus: 'IN_TRANSIT',
        actorId: req.user!.userId,
        actorRole: req.user!.role,
        notes: 'Volunteer started transit to shelter',
      });

      res.json(updated);
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/deliveries/:id/verify',
  authenticate,
  requireRoles('SHELTER_MANAGER', 'VOLUNTEER', 'ADMIN'),
  validateBody(deliveryVerifySchema),
  async (req, res, next) => {
    try {
      const idempotencyKey =
        req.body.idempotencyKey ||
        (req.headers['idempotency-key'] as string | undefined);

      const result = await confirmDeliveryStop({
        deliveryId: req.params.id,
        stopId: req.body.stopId,
        actorId: req.user!.userId,
        actorRole: req.user!.role,
        verificationCode: req.body.verificationCode,
        receivedQuantity: req.body.receivedQuantity,
        damagedQuantity: req.body.damagedQuantity,
        proofImageKeys: req.body.proofImageKeys,
        notes: req.body.notes,
        idempotencyKey,
      });

      res.json(result);
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/deliveries/:id/return',
  authenticate,
  requireRoles('VOLUNTEER', 'CENTER_MANAGER', 'ADMIN'),
  async (req, res, next) => {
    try {
      const delivery = await getItem<Delivery>(TABLE_NAMES.Deliveries, {
        deliveryId: req.params.id,
      });
      if (!delivery) throw new NotFoundError('Delivery not found');
      if (delivery.inTransitQuantity <= 0) {
        throw new ConflictError('No in-transit items to return');
      }

      const returnedGood = Number(req.body.returnedGood ?? delivery.inTransitQuantity);
      const returnedDamaged = Number(req.body.returnedDamaged ?? 0);
      const nowIso = new Date().toISOString();

      await updateItem(
        TABLE_NAMES.Inventory,
        { inventoryId: delivery.inventoryId },
        'SET inTransitQuantity = inTransitQuantity - :tot, availableQuantity = availableQuantity + :good, damagedQuantity = damagedQuantity + :dmg, #ver = #ver + :one, updatedAt = :now',
        {
          ':tot': returnedGood + returnedDamaged,
          ':good': returnedGood,
          ':dmg': returnedDamaged,
          ':one': 1,
          ':now': nowIso,
        },
        { '#ver': 'version' }
      );

      const updated = await updateItem(
        TABLE_NAMES.Deliveries,
        { deliveryId: delivery.deliveryId },
        'SET #st = :ret, inTransitQuantity = :zero, updatedAt = :now',
        { ':ret': 'RETURNED', ':zero': 0, ':now': nowIso },
        { '#st': 'status' }
      );

      await recordDeliveryEvent({
        resourceId: delivery.deliveryId,
        resourceType: 'DELIVERY',
        previousStatus: delivery.status,
        newStatus: 'RETURNED',
        actorId: req.user!.userId,
        actorRole: req.user!.role,
        notes: `Returned ${returnedGood} good and ${returnedDamaged} damaged items to collection center`,
      });

      res.json(updated);
    } catch (err) {
      next(err);
    }
  }
);

router.get('/deliveries/:id/timeline', authenticate, async (req, res, next) => {
  try {
    const events = await getTimelineForResource(req.params.id);
    res.json({ items: events });
  } catch (err) {
    next(err);
  }
});

router.get('/reservations', authenticate, async (req, res, next) => {
  try {
    let items = await listAll<Reservation>(TABLE_NAMES.Reservations);
    if (req.user!.role === 'VOLUNTEER') {
      items = items.filter((r) => r.volunteerId === req.user!.userId);
    }
    res.json({ items });
  } catch (err) {
    next(err);
  }
});

// Helper endpoint for Center/Shelter managers to check token status (never exposes raw secret)
router.get('/deliveries/:id/verification-status', authenticate, async (req, res, next) => {
  try {
    const allTokens = await listAll<VerificationToken>(TABLE_NAMES.VerificationTokens);
    const tokens = allTokens
      .filter((t) => t.deliveryId === req.params.id)
      .map((t) => ({
        tokenId: t.tokenId,
        type: t.type,
        stopId: t.stopId,
        used: t.used,
        expiresAt: t.expiresAt,
      }));
    res.json({ items: tokens });
  } catch (err) {
    next(err);
  }
});

router.get(
  '/map/donors',
  authenticate,
  requireRoles('VOLUNTEER', 'ADMIN'),
  async (_req, res, next) => {
    try {
      const users = await listAll<User>(TABLE_NAMES.Users);
      const donors = users
        .filter(
          (u) => u.role === 'DONOR' && u.status === 'ACTIVE' && u.location
        )
        .map((u) => ({
          userId: u.userId,
          name: u.name,
          operatingArea: u.operatingArea,
          location: u.location!,
        }));
      res.json({ items: donors });
    } catch (err) {
      next(err);
    }
  }
);

export default router;

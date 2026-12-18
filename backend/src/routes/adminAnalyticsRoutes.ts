import { Router } from 'express';
import { v4 as uuidv4 } from 'uuid';
import {
  AuditLog,
  CollectionCenter,
  Delivery,
  DeliveryTask,
  Donation,
  EmergencyRequest,
  InventoryItem,
  Reservation,
  Shelter,
  ShelterRequirement,
  TABLE_NAMES,
  User,
  createEmergencySchema,
  presignedUrlSchema,
} from '@warmreach/shared';
import { authenticate, requireRoles } from '../middleware/auth';
import { validateBody } from '../middleware/validate';
import { getItem, listAll, putItem, updateItem } from '../repositories/baseRepo';
import { createPresignedUploadUrl } from '../services/awsIntegrations';
import { createNotification } from '../services/notificationService';
import { recordAuditLog } from '../services/auditService';
import { NotFoundError } from '../utils/errors';

const router = Router();

router.post(
  '/uploads/presigned-url',
  authenticate,
  validateBody(presignedUrlSchema),
  async (req, res, next) => {
    try {
      const result = await createPresignedUploadUrl({
        fileName: req.body.fileName,
        contentType: req.body.contentType,
        purpose: req.body.purpose,
        userId: req.user!.userId,
      });
      res.json(result);
    } catch (err) {
      next(err);
    }
  }
);

router.put('/uploads/local-mock/:key', (_req, res) => {
  res.json({ uploaded: true });
});

router.post(
  '/emergencies',
  authenticate,
  requireRoles('SHELTER_MANAGER', 'ADMIN'),
  validateBody(createEmergencySchema),
  async (req, res, next) => {
    try {
      const shelter = await getItem<Shelter>(TABLE_NAMES.Shelters, {
        shelterId: req.body.shelterId,
      });
      if (!shelter) throw new NotFoundError('Shelter not found');

      const nowIso = new Date().toISOString();
      const requirementId = `REQ-EMG-${uuidv4().slice(0, 6).toUpperCase()}`;

      const reqRecord: ShelterRequirement = {
        requirementId,
        shelterId: shelter.shelterId,
        shelterName: shelter.name,
        category: req.body.category,
        requestedQuantity: req.body.quantity,
        reservedQuantity: 0,
        fulfilledQuantity: 0,
        urgency: 'CRITICAL',
        status: 'OPEN',
        isEmergency: true,
        deadline: req.body.deadline,
        notes: `WARM_ALERT: ${req.body.reason}`,
        version: 1,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      await putItem(TABLE_NAMES.Requirements, reqRecord);

      const emergency: EmergencyRequest = {
        emergencyId: `EMG-${uuidv4().slice(0, 8).toUpperCase()}`,
        shelterId: shelter.shelterId,
        shelterName: shelter.name,
        requirementId,
        category: req.body.category,
        quantity: req.body.quantity,
        urgency: 'CRITICAL',
        reason: req.body.reason,
        deadline: req.body.deadline,
        status: 'ACTIVE',
        createdBy: req.user!.userId,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      await putItem(TABLE_NAMES.EmergencyRequests, emergency);

      // Notify active volunteers
      const users = await listAll<User>(TABLE_NAMES.Users);
      const volunteers = users.filter(
        (u) => u.role === 'VOLUNTEER' && u.status === 'ACTIVE'
      );
      for (const vol of volunteers.slice(0, 10)) {
        await createNotification({
          recipientId: vol.userId,
          title: 'WarmAlert: Critical Winter Emergency',
          message: `${shelter.name} urgently needs ${req.body.quantity} ${req.body.category}. Reason: ${req.body.reason}`,
          type: 'EMERGENCY',
          relatedResourceId: emergency.emergencyId,
          sendSns: true,
        });
      }

      res.status(201).json({ emergency, requirement: reqRecord });
    } catch (err) {
      next(err);
    }
  }
);

router.get('/emergencies', authenticate, async (_req, res, next) => {
  try {
    const items = await listAll<EmergencyRequest>(TABLE_NAMES.EmergencyRequests);
    items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    res.json({ items });
  } catch (err) {
    next(err);
  }
});

router.patch(
  '/emergencies/:id',
  authenticate,
  requireRoles('SHELTER_MANAGER', 'ADMIN'),
  async (req, res, next) => {
    try {
      const updated = await updateItem(
        TABLE_NAMES.EmergencyRequests,
        { emergencyId: req.params.id },
        'SET #st = :st, updatedAt = :now',
        { ':st': req.body.status, ':now': new Date().toISOString() },
        { '#st': 'status' }
      );
      res.json(updated);
    } catch (err) {
      next(err);
    }
  }
);

// Analytics endpoints computed from persisted DynamoDB records
router.get('/analytics/overview', authenticate, async (_req, res, next) => {
  try {
    const [
      users,
      centers,
      shelters,
      donations,
      inventory,
      requirements,
      deliveries,
      reservations,
      emergencies,
    ] = await Promise.all([
      listAll<User>(TABLE_NAMES.Users),
      listAll<CollectionCenter>(TABLE_NAMES.CollectionCenters),
      listAll<Shelter>(TABLE_NAMES.Shelters),
      listAll<Donation>(TABLE_NAMES.Donations),
      listAll<InventoryItem>(TABLE_NAMES.Inventory),
      listAll<ShelterRequirement>(TABLE_NAMES.Requirements),
      listAll<Delivery>(TABLE_NAMES.Deliveries),
      listAll<Reservation>(TABLE_NAMES.Reservations),
      listAll<EmergencyRequest>(TABLE_NAMES.EmergencyRequests),
    ]);

    const totalDonors = users.filter((u) => u.role === 'DONOR').length;
    const activeVolunteers = users.filter(
      (u) => u.role === 'VOLUNTEER' && u.status === 'ACTIVE'
    ).length;

    const totalAvailableInventory = inventory.reduce(
      (acc, i) => acc + i.availableQuantity,
      0
    );
    const totalReservedInventory = inventory.reduce(
      (acc, i) => acc + i.reservedQuantity,
      0
    );
    const totalInTransitInventory = inventory.reduce(
      (acc, i) => acc + i.inTransitQuantity,
      0
    );
    const totalDeliveredVerified = inventory.reduce(
      (acc, i) => acc + i.deliveredQuantity,
      0
    );

    const activeDeliveries = deliveries.filter((d) =>
      ['ASSIGNED', 'PICKED_UP', 'IN_TRANSIT', 'REROUTE_PENDING'].includes(
        d.status
      )
    ).length;
    const completedDeliveries = deliveries.filter(
      (d) => d.status === 'COMPLETED' || d.status === 'DELIVERED'
    ).length;

    const totalRequested = requirements.reduce(
      (acc, r) => acc + r.requestedQuantity,
      0
    );
    const totalFulfilled = requirements.reduce(
      (acc, r) => acc + r.fulfilledQuantity,
      0
    );
    const fulfillmentRate =
      totalRequested > 0 ? Math.round((totalFulfilled / totalRequested) * 100) : 0;

    const expiredReservations = reservations.filter(
      (r) => r.status === 'EXPIRED'
    ).length;
    const criticalRequirements = requirements.filter(
      (r) => r.urgency === 'CRITICAL' && r.status !== 'FULFILLED'
    ).length;

    res.json({
      totalDonors,
      activeVolunteers,
      totalCollectionCenters: centers.length,
      totalShelters: shelters.length,
      totalDonations: donations.length,
      availableInventory: totalAvailableInventory,
      reservedInventory: totalReservedInventory,
      inTransitInventory: totalInTransitInventory,
      verifiedItemsDelivered: totalDeliveredVerified,
      activeDeliveries,
      completedDeliveries,
      fulfillmentRate,
      criticalRequirements,
      expiredReservations,
      activeEmergencies: emergencies.filter((e) => e.status === 'ACTIVE').length,
    });
  } catch (err) {
    next(err);
  }
});

router.get('/analytics/inventory', authenticate, async (_req, res, next) => {
  try {
    const inventory = await listAll<InventoryItem>(TABLE_NAMES.Inventory);
    const byCategory: Record<
      string,
      { available: number; reserved: number; inTransit: number; delivered: number }
    > = {};

    for (const item of inventory) {
      if (!byCategory[item.category]) {
        byCategory[item.category] = {
          available: 0,
          reserved: 0,
          inTransit: 0,
          delivered: 0,
        };
      }
      byCategory[item.category].available += item.availableQuantity;
      byCategory[item.category].reserved += item.reservedQuantity;
      byCategory[item.category].inTransit += item.inTransitQuantity;
      byCategory[item.category].delivered += item.deliveredQuantity;
    }

    res.json({
      byCategory: Object.entries(byCategory).map(([category, counts]) => ({
        category,
        ...counts,
      })),
    });
  } catch (err) {
    next(err);
  }
});

router.get('/analytics/donations', authenticate, async (_req, res, next) => {
  try {
    const donations = await listAll<Donation>(TABLE_NAMES.Donations);
    const byDate: Record<string, { date: string; count: number; quantity: number }> =
      {};
    for (const d of donations) {
      const date = d.createdAt.slice(0, 10);
      if (!byDate[date]) byDate[date] = { date, count: 0, quantity: 0 };
      byDate[date].count += 1;
      byDate[date].quantity += d.quantity;
    }
    res.json({
      trends: Object.values(byDate).sort((a, b) => a.date.localeCompare(b.date)),
    });
  } catch (err) {
    next(err);
  }
});

router.get('/analytics/impact', authenticate, async (_req, res, next) => {
  try {
    const [requirements, deliveries, tasks] = await Promise.all([
      listAll<ShelterRequirement>(TABLE_NAMES.Requirements),
      listAll<Delivery>(TABLE_NAMES.Deliveries),
      listAll<DeliveryTask>(TABLE_NAMES.DeliveryTasks),
    ]);

    const demandVsFulfilled = requirements.map((r) => ({
      shelterName: r.shelterName || r.shelterId,
      category: r.category,
      requested: r.requestedQuantity,
      fulfilled: r.fulfilledQuantity,
      reserved: r.reservedQuantity,
    }));

    const reroutedDeliveries = deliveries.filter(
      (d) => d.rerouteRecommendation?.status === 'APPROVED'
    ).length;

    res.json({
      demandVsFulfilled,
      reroutedDeliveries,
      totalTasks: tasks.length,
    });
  } catch (err) {
    next(err);
  }
});

router.get(
  '/analytics/export',
  authenticate,
  requireRoles('ADMIN'),
  async (_req, res, next) => {
    try {
      const inventory = await listAll<InventoryItem>(TABLE_NAMES.Inventory);
      const header =
        'inventoryId,collectionCenterId,category,totalReceived,availableQuantity,reservedQuantity,inTransitQuantity,deliveredQuantity,damagedQuantity,updatedAt';
      const rows = inventory.map((i) =>
        [
          i.inventoryId,
          i.collectionCenterId,
          `"${i.category}"`,
          i.totalReceived,
          i.availableQuantity,
          i.reservedQuantity,
          i.inTransitQuantity,
          i.deliveredQuantity,
          i.damagedQuantity,
          i.updatedAt,
        ].join(',')
      );
      res.setHeader('Content-Type', 'text/csv');
      res.setHeader(
        'Content-Disposition',
        'attachment; filename="warmreach-impact-report.csv"'
      );
      res.send([header, ...rows].join('\n'));
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  '/admin/users',
  authenticate,
  requireRoles('ADMIN'),
  async (_req, res, next) => {
    try {
      const users = await listAll<any>(TABLE_NAMES.Users);
      const safeUsers = users.map(({ passwordHash, ...u }) => u);
      res.json({ items: safeUsers });
    } catch (err) {
      next(err);
    }
  }
);

router.patch(
  '/admin/users/:id/status',
  authenticate,
  requireRoles('ADMIN'),
  async (req, res, next) => {
    try {
      const targetUser = await getItem<User>(TABLE_NAMES.Users, {
        userId: req.params.id,
      });
      if (!targetUser) throw new NotFoundError('User not found');

      const newStatus = req.body.status as User['status'];
      const nowIso = new Date().toISOString();
      let shelterId = targetUser.shelterId;

      if (
        newStatus === 'ACTIVE' &&
        targetUser.role === 'SHELTER_MANAGER' &&
        !shelterId
      ) {
        shelterId = `SHL-${uuidv4().slice(0, 8).toUpperCase()}`;
        const newShelter: Shelter = {
          shelterId,
          name: targetUser.shelterName || `${targetUser.name}'s Shelter`,
          managerId: targetUser.userId,
          location: {
            lat: targetUser.location?.lat ?? 28.6139,
            lng: targetUser.location?.lng ?? 77.209,
            address:
              targetUser.location?.address ||
              targetUser.operatingArea ||
              'City Shelter Hub',
            city:
              targetUser.location?.city ||
              targetUser.operatingArea ||
              'New Delhi',
            state: 'India',
          },
          capacity: 150,
          currentOccupancy: 0,
          contactPhone: targetUser.phone,
          status: 'ACTIVE',
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        await putItem(TABLE_NAMES.Shelters, newShelter);
      }

      const updated = await updateItem(
        TABLE_NAMES.Users,
        { userId: req.params.id },
        'SET #st = :st, shelterId = :sid, updatedAt = :now',
        {
          ':st': newStatus,
          ':sid': shelterId ?? null,
          ':now': nowIso,
        },
        { '#st': 'status' }
      );

      await recordAuditLog({
        resourceId: req.params.id,
        resourceType: 'USER',
        action: 'USER_STATUS_UPDATED',
        actorId: req.user!.userId,
        actorRole: req.user!.role,
        details: { status: newStatus, shelterId },
      });

      await createNotification({
        recipientId: targetUser.userId,
        title:
          newStatus === 'ACTIVE'
            ? 'Application Approved!'
            : `Account Status: ${newStatus}`,
        message:
          newStatus === 'ACTIVE'
            ? 'Your WarmReach account has been approved by an administrator. You can now sign in.'
            : `Your account status was updated to ${newStatus}.`,
        type: 'SYSTEM',
        relatedResourceId: targetUser.userId,
      });

      const { passwordHash: _, ...safeUser } = (updated || {}) as any;
      res.json(safeUser);
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  '/admin/audit-logs',
  authenticate,
  requireRoles('ADMIN'),
  async (_req, res, next) => {
    try {
      const logs = await listAll<AuditLog>(TABLE_NAMES.AuditLogs);
      logs.sort((a, b) => b.timestamp.localeCompare(a.timestamp));
      res.json({ items: logs.slice(0, 200) });
    } catch (err) {
      next(err);
    }
  }
);

export default router;

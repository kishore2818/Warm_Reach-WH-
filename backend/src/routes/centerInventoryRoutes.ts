import { Router } from 'express';
import { v4 as uuidv4 } from 'uuid';
import {
  CollectionCenter,
  InventoryItem,
  TABLE_NAMES,
  inventoryAdjustmentSchema,
} from '@warmreach/shared';
import { authenticate, requireRoles } from '../middleware/auth';
import { validateBody } from '../middleware/validate';
import { getItem, listAll, putItem, updateItem } from '../repositories/baseRepo';
import { ConflictError, NotFoundError } from '../utils/errors';
import { getTimelineForResource, recordAuditLog, recordDeliveryEvent } from '../services/auditService';

const router = Router();

router.get('/collection-centers', async (_req, res, next) => {
  try {
    const items = await listAll<CollectionCenter>(TABLE_NAMES.CollectionCenters);
    res.json({ items });
  } catch (err) {
    next(err);
  }
});

router.post(
  '/collection-centers',
  authenticate,
  requireRoles('CENTER_MANAGER', 'ADMIN'),
  async (req, res, next) => {
    try {
      const nowIso = new Date().toISOString();
      const center: CollectionCenter = {
        collectionCenterId: `CENTER-${uuidv4().slice(0, 8).toUpperCase()}`,
        name: req.body.name,
        managerId: req.user!.userId,
        location: req.body.location,
        operatingHours: req.body.operatingHours || '9:00 AM - 7:00 PM',
        capacity: req.body.capacity || 5000,
        status: 'ACTIVE',
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      await putItem(TABLE_NAMES.CollectionCenters, center);
      res.status(201).json(center);
    } catch (err) {
      next(err);
    }
  }
);

router.get('/collection-centers/:id', async (req, res, next) => {
  try {
    const center = await getItem<CollectionCenter>(TABLE_NAMES.CollectionCenters, {
      collectionCenterId: req.params.id,
    });
    if (!center) throw new NotFoundError('Collection center not found');
    res.json(center);
  } catch (err) {
    next(err);
  }
});

router.get('/collection-centers/:id/inventory', async (req, res, next) => {
  try {
    const all = await listAll<InventoryItem>(TABLE_NAMES.Inventory);
    const items = all.filter((i) => i.collectionCenterId === req.params.id);
    res.json({ items });
  } catch (err) {
    next(err);
  }
});

router.get('/inventory', authenticate, async (req, res, next) => {
  try {
    let items = await listAll<InventoryItem>(TABLE_NAMES.Inventory);
    if (req.query.collectionCenterId) {
      items = items.filter(
        (i) => i.collectionCenterId === req.query.collectionCenterId
      );
    }
    if (req.query.category) {
      items = items.filter((i) => i.category === req.query.category);
    }
    res.json({ items });
  } catch (err) {
    next(err);
  }
});

router.get('/inventory/:id', authenticate, async (req, res, next) => {
  try {
    const item = await getItem<InventoryItem>(TABLE_NAMES.Inventory, {
      inventoryId: req.params.id,
    });
    if (!item) throw new NotFoundError('Inventory batch not found');
    res.json(item);
  } catch (err) {
    next(err);
  }
});

router.post(
  '/inventory/:id/adjustments',
  authenticate,
  requireRoles('CENTER_MANAGER', 'ADMIN'),
  validateBody(inventoryAdjustmentSchema),
  async (req, res, next) => {
    try {
      const inv = await getItem<InventoryItem>(TABLE_NAMES.Inventory, {
        inventoryId: req.params.id,
      });
      if (!inv) throw new NotFoundError('Inventory batch not found');

      const deltaAvail = req.body.deltaAvailable ?? 0;
      const deltaDmg = req.body.deltaDamaged ?? 0;
      const newAvail = inv.availableQuantity + deltaAvail;
      const newDmg = inv.damagedQuantity + deltaDmg;
      const newTotal =
        newAvail +
        inv.reservedQuantity +
        inv.inTransitQuantity +
        inv.deliveredQuantity +
        newDmg;

      if (newAvail < 0 || newDmg < 0) {
        throw new ConflictError('Adjustment would result in negative inventory');
      }

      const nowIso = new Date().toISOString();
      const updated = await updateItem(
        TABLE_NAMES.Inventory,
        { inventoryId: inv.inventoryId },
        'SET availableQuantity = :avail, damagedQuantity = :dmg, totalReceived = :tot, #ver = #ver + :one, updatedAt = :now',
        {
          ':avail': newAvail,
          ':dmg': newDmg,
          ':tot': newTotal,
          ':one': 1,
          ':now': nowIso,
          ':curver': inv.version,
        },
        { '#ver': 'version' },
        '#ver = :curver'
      );

      await recordDeliveryEvent({
        resourceId: inv.inventoryId,
        resourceType: 'INVENTORY',
        previousStatus: `avail:${inv.availableQuantity}`,
        newStatus: `avail:${newAvail}`,
        actorId: req.user!.userId,
        actorRole: req.user!.role,
        notes: req.body.reason,
      });

      await recordAuditLog({
        resourceId: inv.inventoryId,
        resourceType: 'INVENTORY',
        action: 'INVENTORY_ADJUSTED',
        actorId: req.user!.userId,
        actorRole: req.user!.role,
        details: { deltaAvail, deltaDmg, reason: req.body.reason },
      });

      res.json(updated);
    } catch (err) {
      next(err);
    }
  }
);

router.get('/inventory/:id/history', authenticate, async (req, res, next) => {
  try {
    const events = await getTimelineForResource(req.params.id);
    res.json({ items: events });
  } catch (err) {
    next(err);
  }
});

export default router;

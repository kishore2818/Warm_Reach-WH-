import { Router } from 'express';
import { v4 as uuidv4 } from 'uuid';
import {
  CollectionCenter,
  Delivery,
  DeliveryTask,
  InventoryItem,
  Shelter,
  ShelterRequirement,
  TABLE_NAMES,
} from '@warmreach/shared';
import { authenticate, requireRoles } from '../middleware/auth';
import { generateWarmMatchRecommendations } from '../algorithms/warmMatch';
import { approveRerouteProposal } from '../algorithms/rerouting';
import { getItem, putItem } from '../repositories/baseRepo';
import { haversineKm } from '../utils/geo';
import { ConflictError, NotFoundError } from '../utils/errors';

const router = Router();

router.get('/matching/recommendations', authenticate, async (req, res, next) => {
  try {
    const recommendations = await generateWarmMatchRecommendations({
      category: req.query.category as string | undefined,
      shelterId: req.query.shelterId as string | undefined,
    });
    res.json({ items: recommendations });
  } catch (err) {
    next(err);
  }
});

router.post(
  '/matching/allocate',
  authenticate,
  requireRoles('CENTER_MANAGER', 'ADMIN', 'SHELTER_MANAGER'),
  async (req, res, next) => {
    try {
      const { requirementId, inventoryId, quantity } = req.body;
      const reqItem = await getItem<ShelterRequirement>(
        TABLE_NAMES.Requirements,
        { requirementId }
      );
      if (!reqItem) throw new NotFoundError('Requirement not found');

      const inv = await getItem<InventoryItem>(TABLE_NAMES.Inventory, {
        inventoryId,
      });
      if (!inv) throw new NotFoundError('Inventory batch not found');

      if (inv.category !== reqItem.category) {
        throw new ConflictError('Inventory category does not match requirement');
      }

      const openDemand =
        reqItem.requestedQuantity -
        reqItem.fulfilledQuantity -
        reqItem.reservedQuantity;
      const allocQty = Math.min(quantity || openDemand, openDemand, inv.availableQuantity);
      if (allocQty <= 0) {
        throw new ConflictError('No allocatable quantity available');
      }

      const center = await getItem<CollectionCenter>(
        TABLE_NAMES.CollectionCenters,
        { collectionCenterId: inv.collectionCenterId }
      );
      const shelter = await getItem<Shelter>(TABLE_NAMES.Shelters, {
        shelterId: reqItem.shelterId,
      });

      const distanceKm =
        center && shelter
          ? haversineKm(
              center.location.lat,
              center.location.lng,
              shelter.location.lat,
              shelter.location.lng
            )
          : 5;

      const nowIso = new Date().toISOString();
      const task: DeliveryTask = {
        taskId: `TSK-${uuidv4().slice(0, 8).toUpperCase()}`,
        requirementId: reqItem.requirementId,
        shelterId: reqItem.shelterId,
        collectionCenterId: inv.collectionCenterId,
        inventoryId: inv.inventoryId,
        category: reqItem.category,
        quantity: allocQty,
        urgency: reqItem.urgency,
        operatingArea: shelter?.location.city || center?.location.city || 'Delhi',
        estimatedDistanceKm: distanceKm,
        priorityScore: reqItem.urgency === 'CRITICAL' ? 92 : 74,
        status: 'OPEN',
        version: 1,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      await putItem(TABLE_NAMES.DeliveryTasks, task);
      res.status(201).json(task);
    } catch (err) {
      next(err);
    }
  }
);

router.get('/deliveries/:id/reroute-options', authenticate, async (req, res, next) => {
  try {
    const delivery = await getItem<Delivery>(TABLE_NAMES.Deliveries, {
      deliveryId: req.params.id,
    });
    if (!delivery) throw new NotFoundError('Delivery not found');
    res.json({
      deliveryId: delivery.deliveryId,
      rerouteRecommendation: delivery.rerouteRecommendation || null,
    });
  } catch (err) {
    next(err);
  }
});

router.post(
  '/deliveries/:id/approve-reroute',
  authenticate,
  requireRoles('ADMIN', 'CENTER_MANAGER', 'SHELTER_MANAGER'),
  async (req, res, next) => {
    try {
      const updated = await approveRerouteProposal({
        deliveryId: req.params.id,
        actorId: req.user!.userId,
        actorRole: req.user!.role,
      });
      res.json(updated);
    } catch (err) {
      next(err);
    }
  }
);

export default router;

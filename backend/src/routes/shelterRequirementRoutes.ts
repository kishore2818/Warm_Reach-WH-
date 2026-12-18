import { Router } from 'express';
import { v4 as uuidv4 } from 'uuid';
import {
  Delivery,
  Shelter,
  ShelterRequirement,
  TABLE_NAMES,
  createRequirementSchema,
  updateRequirementSchema,
} from '@warmreach/shared';
import { authenticate, requireRoles } from '../middleware/auth';
import { validateBody } from '../middleware/validate';
import { getItem, listAll, putItem, updateItem } from '../repositories/baseRepo';
import { ConflictError, ForbiddenError, NotFoundError } from '../utils/errors';
import { detectAndProposeReroute } from '../algorithms/rerouting';
import { recordAuditLog } from '../services/auditService';

const router = Router();

router.get('/shelters', async (_req, res, next) => {
  try {
    const items = await listAll<Shelter>(TABLE_NAMES.Shelters);
    res.json({ items: items.filter((s) => s.status === 'ACTIVE') });
  } catch (err) {
    next(err);
  }
});

router.post(
  '/shelters',
  authenticate,
  requireRoles('SHELTER_MANAGER', 'ADMIN'),
  async (req, res, next) => {
    try {
      const nowIso = new Date().toISOString();
      const shelter: Shelter = {
        shelterId: `SHL-${uuidv4().slice(0, 8).toUpperCase()}`,
        name: req.body.name,
        managerId: req.user!.userId,
        location: req.body.location,
        capacity: req.body.capacity || 100,
        currentOccupancy: req.body.currentOccupancy || 0,
        contactPhone: req.body.contactPhone,
        temperatureCelsius: req.body.temperatureCelsius,
        status: 'ACTIVE',
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      await putItem(TABLE_NAMES.Shelters, shelter);
      res.status(201).json(shelter);
    } catch (err) {
      next(err);
    }
  }
);

router.get('/shelters/:id', async (req, res, next) => {
  try {
    const shelter = await getItem<Shelter>(TABLE_NAMES.Shelters, {
      shelterId: req.params.id,
    });
    if (!shelter) throw new NotFoundError('Shelter not found');
    res.json(shelter);
  } catch (err) {
    next(err);
  }
});

router.get('/requirements', async (req, res, next) => {
  try {
    let items = await listAll<ShelterRequirement>(TABLE_NAMES.Requirements);
    if (req.query.shelterId) {
      items = items.filter((r) => r.shelterId === req.query.shelterId);
    }
    if (req.query.status) {
      items = items.filter((r) => r.status === req.query.status);
    }
    if (req.query.category) {
      items = items.filter((r) => r.category === req.query.category);
    }
    items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    res.json({ items });
  } catch (err) {
    next(err);
  }
});

router.post(
  '/requirements',
  authenticate,
  requireRoles('SHELTER_MANAGER', 'ADMIN'),
  validateBody(createRequirementSchema),
  async (req, res, next) => {
    try {
      const shelter = await getItem<Shelter>(TABLE_NAMES.Shelters, {
        shelterId: req.body.shelterId,
      });
      if (!shelter) throw new NotFoundError('Shelter not found');

      if (
        req.user!.role === 'SHELTER_MANAGER' &&
        shelter.managerId !== req.user!.userId &&
        req.user!.shelterId !== shelter.shelterId
      ) {
        throw new ForbiddenError('You can only create requirements for your own shelter');
      }

      const nowIso = new Date().toISOString();
      const requirement: ShelterRequirement = {
        requirementId: `REQ-${uuidv4().slice(0, 8).toUpperCase()}`,
        shelterId: shelter.shelterId,
        shelterName: shelter.name,
        category: req.body.category,
        size: req.body.size,
        requestedQuantity: req.body.requestedQuantity,
        reservedQuantity: 0,
        fulfilledQuantity: 0,
        urgency: req.body.urgency,
        status: 'OPEN',
        deadline: req.body.deadline,
        notes: req.body.notes,
        version: 1,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      await putItem(TABLE_NAMES.Requirements, requirement);
      res.status(201).json(requirement);
    } catch (err) {
      next(err);
    }
  }
);

router.get('/requirements/:id', authenticate, async (req, res, next) => {
  try {
    const reqItem = await getItem<ShelterRequirement>(TABLE_NAMES.Requirements, {
      requirementId: req.params.id,
    });
    if (!reqItem) throw new NotFoundError('Requirement not found');
    res.json(reqItem);
  } catch (err) {
    next(err);
  }
});

router.patch(
  '/requirements/:id',
  authenticate,
  requireRoles('SHELTER_MANAGER', 'ADMIN'),
  validateBody(updateRequirementSchema),
  async (req, res, next) => {
    try {
      const existing = await getItem<ShelterRequirement>(
        TABLE_NAMES.Requirements,
        { requirementId: req.params.id }
      );
      if (!existing) throw new NotFoundError('Requirement not found');

      if (existing.version !== req.body.expectedVersion) {
        throw new ConflictError(
          `Stale requirement version: expected ${req.body.expectedVersion}, current is ${existing.version}`
        );
      }

      const newQty = req.body.requestedQuantity ?? existing.requestedQuantity;
      const newUrgency = req.body.urgency ?? existing.urgency;
      const nowIso = new Date().toISOString();

      let updated: any;
      try {
        updated = await updateItem(
          TABLE_NAMES.Requirements,
          { requirementId: existing.requirementId },
          'SET requestedQuantity = :qty, urgency = :urg, notes = :notes, #ver = #ver + :one, updatedAt = :now',
          {
            ':qty': newQty,
            ':urg': newUrgency,
            ':notes': req.body.notes ?? existing.notes ?? null,
            ':one': 1,
            ':now': nowIso,
            ':expVer': req.body.expectedVersion,
          },
          { '#ver': 'version' },
          '#ver = :expVer'
        );
      } catch (err: any) {
        if (err?.name === 'ConditionalCheckFailedException') {
          throw new ConflictError('Requirement was modified concurrently');
        }
        throw err;
      }

      await recordAuditLog({
        resourceId: existing.requirementId,
        resourceType: 'REQUIREMENT',
        action: 'REQUIREMENT_UPDATED',
        actorId: req.user!.userId,
        actorRole: req.user!.role,
        details: {
          previousQuantity: existing.requestedQuantity,
          newQuantity: newQty,
        },
      });

      // Dynamic requirement change detection & rerouting proposal
      let rerouteProposals: any[] = [];
      if (newQty < existing.requestedQuantity) {
        rerouteProposals = await detectAndProposeReroute({
          requirementId: existing.requirementId,
          newRequestedQuantity: newQty,
          actorId: req.user!.userId,
        });
      }

      res.json({ requirement: updated, rerouteProposals });
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/requirements/:id/cancel',
  authenticate,
  requireRoles('SHELTER_MANAGER', 'ADMIN'),
  async (req, res, next) => {
    try {
      const existing = await getItem<ShelterRequirement>(
        TABLE_NAMES.Requirements,
        { requirementId: req.params.id }
      );
      if (!existing) throw new NotFoundError('Requirement not found');

      const updated = await updateItem(
        TABLE_NAMES.Requirements,
        { requirementId: existing.requirementId },
        'SET #st = :cancelled, #ver = #ver + :one, updatedAt = :now',
        {
          ':cancelled': 'CANCELLED',
          ':one': 1,
          ':now': new Date().toISOString(),
        },
        { '#st': 'status', '#ver': 'version' }
      );

      res.json(updated);
    } catch (err) {
      next(err);
    }
  }
);

router.get('/requirements/:id/allocations', authenticate, async (req, res, next) => {
  try {
    const deliveries = await listAll<Delivery>(TABLE_NAMES.Deliveries);
    const matching = deliveries.filter((d) =>
      d.stops.some((s) => s.requirementId === req.params.id)
    );
    res.json({ items: matching });
  } catch (err) {
    next(err);
  }
});

export default router;

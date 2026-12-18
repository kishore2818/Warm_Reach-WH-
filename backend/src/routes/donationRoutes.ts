import { Router } from 'express';
import { v4 as uuidv4 } from 'uuid';
import {
  CollectionCenter,
  Donation,
  InventoryItem,
  TABLE_NAMES,
  createDonationSchema,
  verifyDonationSchema,
} from '@warmreach/shared';
import { authenticate, requireRoles } from '../middleware/auth';
import { validateBody } from '../middleware/validate';
import { getItem, listAll, putItem, updateItem } from '../repositories/baseRepo';
import { ForbiddenError, NotFoundError, ConflictError } from '../utils/errors';
import {
  getTimelineForResource,
  recordAuditLog,
  recordDeliveryEvent,
} from '../services/auditService';
import { createNotification } from '../services/notificationService';

const router = Router();

router.post(
  '/donations',
  authenticate,
  requireRoles('DONOR', 'ADMIN'),
  validateBody(createDonationSchema),
  async (req, res, next) => {
    try {
      const center = await getItem<CollectionCenter>(TABLE_NAMES.CollectionCenters, {
        collectionCenterId: req.body.collectionCenterId,
      });
      if (!center) throw new NotFoundError('Collection center not found');

      const nowIso = new Date().toISOString();
      const initialStatus = req.body.pickupRequested
        ? 'AWAITING_COLLECTION'
        : 'DONATION_CREATED';

      const donation: Donation = {
        donationId: `DON-${uuidv4()}`,
        donorId: req.user!.userId,
        donorName: req.user!.name,
        collectionCenterId: req.body.collectionCenterId,
        category: req.body.category,
        description: req.body.description,
        quantity: req.body.quantity,
        unit: req.body.unit || 'pieces',
        size: req.body.size,
        condition: req.body.condition,
        images: req.body.images || [],
        pickupRequested: req.body.pickupRequested,
        pickupAddress: req.body.pickupAddress,
        status: initialStatus,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      await putItem(TABLE_NAMES.Donations, donation);
      await recordDeliveryEvent({
        resourceId: donation.donationId,
        resourceType: 'DONATION',
        previousStatus: 'NEW',
        newStatus: initialStatus,
        actorId: req.user!.userId,
        actorRole: req.user!.role,
        notes: `Donor submitted ${donation.quantity} ${donation.category} to ${center.name}`,
      });

      await createNotification({
        recipientId: req.user!.userId,
        title: 'Donation Submitted',
        message: `Your donation of ${donation.quantity} ${donation.category} has been registered (${donation.donationId}).`,
        type: 'DONATION',
        relatedResourceId: donation.donationId,
      });

      if (center.managerId) {
        await createNotification({
          recipientId: center.managerId,
          title: 'New Incoming Donation',
          message: `${req.user!.name} submitted ${donation.quantity} ${donation.category}.`,
          type: 'DONATION',
          relatedResourceId: donation.donationId,
        });
      }

      res.status(201).json(donation);
    } catch (err) {
      next(err);
    }
  }
);

router.get('/donations', authenticate, async (req, res, next) => {
  try {
    let items = await listAll<Donation>(TABLE_NAMES.Donations);

    if (req.user!.role === 'DONOR') {
      items = items.filter((d) => d.donorId === req.user!.userId);
    } else if (req.user!.role === 'CENTER_MANAGER' && req.user!.collectionCenterId) {
      items = items.filter(
        (d) => d.collectionCenterId === req.user!.collectionCenterId
      );
    }

    if (req.query.status) {
      items = items.filter((d) => d.status === req.query.status);
    }
    if (req.query.category) {
      items = items.filter((d) => d.category === req.query.category);
    }

    items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    res.json({ items });
  } catch (err) {
    next(err);
  }
});

router.get('/donations/:id', authenticate, async (req, res, next) => {
  try {
    const donation = await getItem<Donation>(TABLE_NAMES.Donations, {
      donationId: req.params.id,
    });
    if (!donation) throw new NotFoundError('Donation not found');

    if (
      req.user!.role === 'DONOR' &&
      donation.donorId !== req.user!.userId
    ) {
      throw new ForbiddenError('You can only view your own donations');
    }

    res.json(donation);
  } catch (err) {
    next(err);
  }
});

router.post(
  '/donations/:id/receive',
  authenticate,
  requireRoles('CENTER_MANAGER', 'ADMIN'),
  async (req, res, next) => {
    try {
      const donation = await getItem<Donation>(TABLE_NAMES.Donations, {
        donationId: req.params.id,
      });
      if (!donation) throw new NotFoundError('Donation not found');

      if (
        !['DONATION_CREATED', 'AWAITING_COLLECTION'].includes(donation.status)
      ) {
        throw new ConflictError(`Donation is already in ${donation.status} status`);
      }

      const nowIso = new Date().toISOString();
      const updated = await updateItem(
        TABLE_NAMES.Donations,
        { donationId: donation.donationId },
        'SET #st = :st, updatedAt = :now',
        { ':st': 'RECEIVED_AT_CENTER', ':now': nowIso },
        { '#st': 'status' }
      );

      await recordDeliveryEvent({
        resourceId: donation.donationId,
        resourceType: 'DONATION',
        previousStatus: donation.status,
        newStatus: 'RECEIVED_AT_CENTER',
        actorId: req.user!.userId,
        actorRole: req.user!.role,
        notes: 'Received at collection center, pending quality inspection',
      });

      await createNotification({
        recipientId: donation.donorId,
        title: 'Donation Received at Center',
        message: `Your donation (${donation.quantity} ${donation.category}) has arrived at the collection center.`,
        type: 'DONATION',
        relatedResourceId: donation.donationId,
      });

      res.json(updated);
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/donations/:id/verify',
  authenticate,
  requireRoles('CENTER_MANAGER', 'ADMIN'),
  validateBody(verifyDonationSchema),
  async (req, res, next) => {
    try {
      const donation = await getItem<Donation>(TABLE_NAMES.Donations, {
        donationId: req.params.id,
      });
      if (!donation) throw new NotFoundError('Donation not found');

      const { acceptedQuantity, rejectedQuantity, condition, notes } = req.body;
      if (acceptedQuantity + rejectedQuantity > donation.quantity) {
        throw new ConflictError('Accepted + rejected quantity cannot exceed donated quantity');
      }

      const nowIso = new Date().toISOString();
      const newStatus =
        acceptedQuantity > 0 ? 'AVAILABLE_INVENTORY' : 'REJECTED';

      let inventoryId = donation.inventoryId;

      if (acceptedQuantity > 0) {
        // Find or create inventory batch for this center + category
        const allInv = await listAll<InventoryItem>(TABLE_NAMES.Inventory);
        const existingBatch = allInv.find(
          (i) =>
            i.collectionCenterId === donation.collectionCenterId &&
            i.category === donation.category &&
            (i.size || '') === (donation.size || '')
        );

        if (existingBatch) {
          await updateItem(
            TABLE_NAMES.Inventory,
            { inventoryId: existingBatch.inventoryId },
            'SET totalReceived = totalReceived + :acc, availableQuantity = availableQuantity + :acc, damagedQuantity = damagedQuantity + :rej, #ver = #ver + :one, updatedAt = :now',
            {
              ':acc': acceptedQuantity,
              ':rej': rejectedQuantity,
              ':one': 1,
              ':now': nowIso,
            },
            { '#ver': 'version' }
          );
          inventoryId = existingBatch.inventoryId;
        } else {
          const newInv: InventoryItem = {
            inventoryId: `INV-${uuidv4().slice(0, 8).toUpperCase()}`,
            collectionCenterId: donation.collectionCenterId,
            category: donation.category,
            size: donation.size,
            totalReceived: acceptedQuantity + rejectedQuantity,
            availableQuantity: acceptedQuantity,
            reservedQuantity: 0,
            inTransitQuantity: 0,
            deliveredQuantity: 0,
            damagedQuantity: rejectedQuantity,
            version: 1,
            createdAt: nowIso,
            updatedAt: nowIso,
          };
          await putItem(TABLE_NAMES.Inventory, newInv);
          inventoryId = newInv.inventoryId;
        }
      }

      const updated = await updateItem(
        TABLE_NAMES.Donations,
        { donationId: donation.donationId },
        'SET #st = :st, verifiedQuantity = :acc, rejectedQuantity = :rej, inventoryId = :iid, #cond = :cond, notes = :notes, updatedAt = :now',
        {
          ':st': newStatus,
          ':acc': acceptedQuantity,
          ':rej': rejectedQuantity,
          ':iid': inventoryId ?? null,
          ':cond': condition ?? donation.condition,
          ':notes': notes ?? null,
          ':now': nowIso,
        },
        { '#st': 'status', '#cond': 'condition' }
      );

      await recordDeliveryEvent({
        resourceId: donation.donationId,
        resourceType: 'DONATION',
        previousStatus: donation.status,
        newStatus,
        actorId: req.user!.userId,
        actorRole: req.user!.role,
        notes:
          notes ||
          `Quality inspection complete: ${acceptedQuantity} accepted, ${rejectedQuantity} rejected`,
      });

      await recordAuditLog({
        resourceId: donation.donationId,
        resourceType: 'DONATION',
        action: 'DONATION_VERIFIED',
        actorId: req.user!.userId,
        actorRole: req.user!.role,
        details: { acceptedQuantity, rejectedQuantity, inventoryId },
      });

      await createNotification({
        recipientId: donation.donorId,
        title:
          acceptedQuantity > 0
            ? 'Donation Verified & Added to Inventory'
            : 'Donation Inspection Completed',
        message:
          acceptedQuantity > 0
            ? `${acceptedQuantity} ${donation.category} passed inspection and are now available for shelter matching!`
            : `Your donation did not pass quality inspection.`,
        type: 'DONATION',
        relatedResourceId: donation.donationId,
      });

      res.json(updated);
    } catch (err) {
      next(err);
    }
  }
);

router.get('/donations/:id/timeline', authenticate, async (req, res, next) => {
  try {
    const donation = await getItem<Donation>(TABLE_NAMES.Donations, {
      donationId: req.params.id,
    });
    if (!donation) throw new NotFoundError('Donation not found');
    if (req.user!.role === 'DONOR' && donation.donorId !== req.user!.userId) {
      throw new ForbiddenError('Access denied');
    }
    const events = await getTimelineForResource(donation.donationId);
    res.json({ items: events });
  } catch (err) {
    next(err);
  }
});

router.get('/donations/:id/receipt', authenticate, async (req, res, next) => {
  try {
    const donation = await getItem<Donation>(TABLE_NAMES.Donations, {
      donationId: req.params.id,
    });
    if (!donation) throw new NotFoundError('Donation not found');
    if (req.user!.role === 'DONOR' && donation.donorId !== req.user!.userId) {
      throw new ForbiddenError('Access denied');
    }

    const center = await getItem<CollectionCenter>(TABLE_NAMES.CollectionCenters, {
      collectionCenterId: donation.collectionCenterId,
    });

    res.json({
      receiptNumber: `WR-REC-${donation.donationId.slice(0, 12)}`,
      issuedAt: new Date().toISOString(),
      donationId: donation.donationId,
      donorName: donation.donorName || 'WarmReach Donor',
      collectionCenter: center?.name || donation.collectionCenterId,
      category: donation.category,
      quantity: donation.quantity,
      verifiedQuantity: donation.verifiedQuantity ?? 0,
      status: donation.status,
      note: 'Thank you for supporting WarmReach. Every Donation. Every Delivery. A Warmer Tomorrow.',
    });
  } catch (err) {
    next(err);
  }
});

export default router;

import { v4 as uuidv4 } from 'uuid';
import { TransactWriteCommand } from '@aws-sdk/lib-dynamodb';
import {
  Delivery,
  ShelterRequirement,
  TABLE_NAMES,
  VerificationToken,
} from '@warmreach/shared';
import { getDocClient } from '../repositories/dynamoClient';
import { getItem } from '../repositories/baseRepo';
import { tableName } from '../config/env';
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from '../utils/errors';
import { hashToken } from '../utils/crypto';
import { createNotification } from '../services/notificationService';

export async function confirmDeliveryStop(params: {
  deliveryId: string;
  stopId: string;
  actorId: string;
  actorRole: string;
  verificationCode: string;
  receivedQuantity: number;
  damagedQuantity: number;
  proofImageKeys?: string[];
  notes?: string;
  idempotencyKey?: string;
}): Promise<{ delivery: Delivery; idempotentReplay: boolean }> {
  const {
    deliveryId,
    stopId,
    actorId,
    actorRole,
    verificationCode,
    receivedQuantity,
    damagedQuantity,
    proofImageKeys = [],
    notes,
    idempotencyKey,
  } = params;

  if (idempotencyKey) {
    const existingIdem = await getItem<{ idempotencyKey: string; result: Delivery }>(
      TABLE_NAMES.IdempotencyKeys,
      { idempotencyKey }
    );
    if (existingIdem) {
      return { delivery: existingIdem.result, idempotentReplay: true };
    }
  }

  const delivery = await getItem<Delivery>(TABLE_NAMES.Deliveries, { deliveryId });
  if (!delivery) throw new NotFoundError('Delivery not found');

  if (!['PICKED_UP', 'IN_TRANSIT', 'REROUTE_PENDING'].includes(delivery.status)) {
    throw new ConflictError(`Delivery in status ${delivery.status} cannot be verified`);
  }

  const stopIndex = delivery.stops.findIndex((s) => s.stopId === stopId);
  if (stopIndex === -1) throw new NotFoundError('Delivery stop not found');
  const stop = delivery.stops[stopIndex];

  if (stop.status === 'DELIVERED' || stop.status === 'CANCELLED') {
    throw new ConflictError('This delivery stop has already been finalized');
  }

  const accounted = receivedQuantity + damagedQuantity;
  if (accounted > stop.plannedQuantity || accounted <= 0) {
    throw new BadRequestError(
      `Received (${receivedQuantity}) + damaged (${damagedQuantity}) must be between 1 and planned (${stop.plannedQuantity})`
    );
  }

  const tokenRecord = await getItem<VerificationToken>(TABLE_NAMES.VerificationTokens, {
    tokenId: `TOK-DELIVERY-${stopId}`,
  });
  if (!tokenRecord) throw new NotFoundError('Delivery verification token not found');
  if (tokenRecord.used) throw new ConflictError('Delivery verification code has already been used');
  if (new Date(tokenRecord.expiresAt).getTime() < Date.now()) {
    throw new ConflictError('Delivery verification code has expired');
  }
  if (tokenRecord.tokenHash !== hashToken(verificationCode.trim().toUpperCase())) {
    throw new ForbiddenError('Invalid delivery verification code');
  }

  const requirement = await getItem<ShelterRequirement>(TABLE_NAMES.Requirements, {
    requirementId: stop.requirementId,
  });
  if (!requirement) throw new NotFoundError('Shelter requirement not found');

  const nowIso = new Date().toISOString();
  const updatedStops = delivery.stops.map((s, idx) =>
    idx === stopIndex
      ? {
          ...s,
          deliveredQuantity: receivedQuantity,
          damagedQuantity,
          status:
            receivedQuantity === s.plannedQuantity
              ? ('DELIVERED' as const)
              : ('PARTIAL' as const),
        }
      : s
  );

  const allStopsFinalized = updatedStops.every(
    (s) => s.status === 'DELIVERED' || s.status === 'PARTIAL' || s.status === 'CANCELLED'
  );

  const newDeliveredTotal = delivery.deliveredQuantity + receivedQuantity;
  const newDamagedTotal = delivery.damagedQuantity + damagedQuantity;
  const newInTransitTotal = Math.max(0, delivery.inTransitQuantity - accounted);
  const newDeliveryStatus = allStopsFinalized ? 'COMPLETED' : 'IN_TRANSIT';

  const newReqFulfilled = requirement.fulfilledQuantity + receivedQuantity;
  const newReqReserved = Math.max(0, requirement.reservedQuantity - accounted);
  const newReqStatus =
    newReqFulfilled >= requirement.requestedQuantity
      ? 'FULFILLED'
      : newReqFulfilled > 0
      ? 'PARTIALLY_ALLOCATED'
      : requirement.status;

  const updatedDelivery: Delivery = {
    ...delivery,
    stops: updatedStops,
    inTransitQuantity: newInTransitTotal,
    deliveredQuantity: newDeliveredTotal,
    damagedQuantity: newDamagedTotal,
    status: newDeliveryStatus,
    proofImageKeys: [...delivery.proofImageKeys, ...proofImageKeys],
    deliveredAt: allStopsFinalized ? nowIso : delivery.deliveredAt,
    updatedAt: nowIso,
  };

  const transactItems: any[] = [
    // 1. Mark delivery token used
    {
      Update: {
        TableName: tableName(TABLE_NAMES.VerificationTokens),
        Key: { tokenId: tokenRecord.tokenId },
        UpdateExpression: 'SET #u = :true',
        ConditionExpression: '#u = :false',
        ExpressionAttributeNames: { '#u': 'used' },
        ExpressionAttributeValues: { ':true': true, ':false': false },
      },
    },
    // 2. Inventory: In Transit -> Delivered / Damaged
    {
      Update: {
        TableName: tableName(TABLE_NAMES.Inventory),
        Key: { inventoryId: delivery.inventoryId },
        UpdateExpression:
          'SET inTransitQuantity = inTransitQuantity - :acct, deliveredQuantity = deliveredQuantity + :rec, damagedQuantity = damagedQuantity + :dmg, #ver = #ver + :one, updatedAt = :now',
        ConditionExpression: 'inTransitQuantity >= :acct',
        ExpressionAttributeNames: { '#ver': 'version' },
        ExpressionAttributeValues: {
          ':acct': accounted,
          ':rec': receivedQuantity,
          ':dmg': damagedQuantity,
          ':one': 1,
          ':now': nowIso,
        },
      },
    },
    // 3. Update Shelter Requirement fulfilled quantity
    {
      Update: {
        TableName: tableName(TABLE_NAMES.Requirements),
        Key: { requirementId: stop.requirementId },
        UpdateExpression:
          'SET fulfilledQuantity = :ful, reservedQuantity = :res, #st = :rst, #ver = #ver + :one, updatedAt = :now',
        ConditionExpression: '#ver = :rver',
        ExpressionAttributeNames: { '#st': 'status', '#ver': 'version' },
        ExpressionAttributeValues: {
          ':ful': newReqFulfilled,
          ':res': newReqReserved,
          ':rst': newReqStatus,
          ':rver': requirement.version,
          ':one': 1,
          ':now': nowIso,
        },
      },
    },
    // 4. Update Delivery
    {
      Update: {
        TableName: tableName(TABLE_NAMES.Deliveries),
        Key: { deliveryId },
        UpdateExpression:
          'SET stops = :stops, inTransitQuantity = :intransit, deliveredQuantity = :deliv, damagedQuantity = :dmg, #st = :dst, proofImageKeys = :imgs, deliveredAt = :dat, updatedAt = :now',
        ConditionExpression: '#st = :curst',
        ExpressionAttributeNames: { '#st': 'status' },
        ExpressionAttributeValues: {
          ':stops': updatedStops,
          ':intransit': newInTransitTotal,
          ':deliv': newDeliveredTotal,
          ':dmg': newDamagedTotal,
          ':dst': newDeliveryStatus,
          ':curst': delivery.status,
          ':imgs': updatedDelivery.proofImageKeys,
          ':dat': updatedDelivery.deliveredAt || null,
          ':now': nowIso,
        },
      },
    },
    // 5. DeliveryEvent
    {
      Put: {
        TableName: tableName(TABLE_NAMES.DeliveryEvents),
        Item: {
          eventId: `EVT-${uuidv4()}`,
          resourceId: deliveryId,
          resourceType: 'DELIVERY',
          previousStatus: delivery.status,
          newStatus: newDeliveryStatus,
          actorId,
          actorRole,
          timestamp: nowIso,
          notes:
            notes ||
            `Stop ${stop.shelterName} verified: ${receivedQuantity} received, ${damagedQuantity} damaged`,
          evidenceRef: proofImageKeys[0],
        },
      },
    },
  ];

  if (allStopsFinalized) {
    transactItems.push({
      Update: {
        TableName: tableName(TABLE_NAMES.DeliveryTasks),
        Key: { taskId: delivery.taskId },
        UpdateExpression: 'SET #st = :deliv, updatedAt = :now',
        ExpressionAttributeNames: { '#st': 'status' },
        ExpressionAttributeValues: { ':deliv': 'DELIVERED', ':now': nowIso },
      },
    });
  }

  if (idempotencyKey) {
    transactItems.push({
      Put: {
        TableName: tableName(TABLE_NAMES.IdempotencyKeys),
        Item: {
          idempotencyKey,
          result: updatedDelivery,
          createdAt: nowIso,
        },
        ConditionExpression: 'attribute_not_exists(idempotencyKey)',
      },
    });
  }

  try {
    await getDocClient().send(new TransactWriteCommand({ TransactItems: transactItems }));
  } catch (err: any) {
    if (
      err?.name === 'TransactionCanceledException' ||
      err?.name === 'ConditionalCheckFailedException'
    ) {
      throw new ConflictError('Delivery verification failed due to concurrent update');
    }
    throw err;
  }

  await createNotification({
    recipientId: delivery.volunteerId,
    title: 'Delivery Verified',
    message: `${stop.shelterName} confirmed receipt of ${receivedQuantity} ${delivery.category}.`,
    type: 'DELIVERY',
    relatedResourceId: deliveryId,
  });

  return { delivery: updatedDelivery, idempotentReplay: false };
}

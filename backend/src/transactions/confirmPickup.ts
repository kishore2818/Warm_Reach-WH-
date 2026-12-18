import { v4 as uuidv4 } from 'uuid';
import { TransactWriteCommand } from '@aws-sdk/lib-dynamodb';
import {
  Delivery,
  Reservation,
  TABLE_NAMES,
  VerificationToken,
} from '@warmreach/shared';
import { getDocClient } from '../repositories/dynamoClient';
import { getItem } from '../repositories/baseRepo';
import { tableName } from '../config/env';
import { ConflictError, ForbiddenError, NotFoundError } from '../utils/errors';
import { hashToken } from '../utils/crypto';
import { createNotification } from '../services/notificationService';

export async function confirmPickup(params: {
  deliveryId: string;
  volunteerId: string;
  verificationCode: string;
  idempotencyKey?: string;
}): Promise<{ delivery: Delivery; idempotentReplay: boolean }> {
  const { deliveryId, volunteerId, verificationCode, idempotencyKey } = params;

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
  if (delivery.volunteerId !== volunteerId) {
    throw new ForbiddenError('Only the assigned volunteer can confirm pickup');
  }
  if (delivery.status !== 'ASSIGNED') {
    throw new ConflictError(`Delivery is in ${delivery.status} state and cannot be picked up`);
  }

  const tokenRecord = await getItem<VerificationToken>(TABLE_NAMES.VerificationTokens, {
    tokenId: `TOK-PICKUP-${deliveryId}`,
  });
  if (!tokenRecord) {
    throw new NotFoundError('Pickup verification token not found');
  }
  if (tokenRecord.used) {
    throw new ConflictError('Pickup verification code has already been used');
  }
  if (new Date(tokenRecord.expiresAt).getTime() < Date.now()) {
    throw new ConflictError('Pickup verification code has expired');
  }
  if (tokenRecord.tokenHash !== hashToken(verificationCode.trim().toUpperCase())) {
    throw new ForbiddenError('Invalid pickup verification code');
  }

  const reservation = await getItem<Reservation>(TABLE_NAMES.Reservations, {
    reservationId: delivery.reservationId,
  });
  if (!reservation || reservation.status !== 'ACTIVE') {
    throw new ConflictError('Reservation is no longer active (it may have expired)');
  }

  const nowIso = new Date().toISOString();
  const updatedDelivery: Delivery = {
    ...delivery,
    status: 'PICKED_UP',
    inTransitQuantity: delivery.totalQuantity,
    pickedUpAt: nowIso,
    updatedAt: nowIso,
  };

  const transactItems: any[] = [
    // 1. Mark token used (single-use replay protection)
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
    // 2. Transition Reservation ACTIVE -> PICKED_UP (prevents race with expiration job)
    {
      Update: {
        TableName: tableName(TABLE_NAMES.Reservations),
        Key: { reservationId: delivery.reservationId },
        UpdateExpression: 'SET #st = :picked, updatedAt = :now',
        ConditionExpression: '#st = :active',
        ExpressionAttributeNames: { '#st': 'status' },
        ExpressionAttributeValues: {
          ':picked': 'PICKED_UP',
          ':active': 'ACTIVE',
          ':now': nowIso,
        },
      },
    },
    // 3. Transition Inventory Reserved -> In Transit
    {
      Update: {
        TableName: tableName(TABLE_NAMES.Inventory),
        Key: { inventoryId: delivery.inventoryId },
        UpdateExpression:
          'SET reservedQuantity = reservedQuantity - :qty, inTransitQuantity = inTransitQuantity + :qty, #ver = #ver + :one, updatedAt = :now',
        ConditionExpression: 'reservedQuantity >= :qty',
        ExpressionAttributeNames: { '#ver': 'version' },
        ExpressionAttributeValues: {
          ':qty': delivery.totalQuantity,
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
          'SET #st = :picked, inTransitQuantity = :qty, pickedUpAt = :now, updatedAt = :now',
        ConditionExpression: '#st = :assigned',
        ExpressionAttributeNames: { '#st': 'status' },
        ExpressionAttributeValues: {
          ':picked': 'PICKED_UP',
          ':assigned': 'ASSIGNED',
          ':qty': delivery.totalQuantity,
          ':now': nowIso,
        },
      },
    },
    // 5. Update DeliveryTask
    {
      Update: {
        TableName: tableName(TABLE_NAMES.DeliveryTasks),
        Key: { taskId: delivery.taskId },
        UpdateExpression: 'SET #st = :picked, updatedAt = :now',
        ConditionExpression: '#st = :claimed',
        ExpressionAttributeNames: { '#st': 'status' },
        ExpressionAttributeValues: {
          ':picked': 'PICKED_UP',
          ':claimed': 'CLAIMED',
          ':now': nowIso,
        },
      },
    },
    // 6. DeliveryEvent
    {
      Put: {
        TableName: tableName(TABLE_NAMES.DeliveryEvents),
        Item: {
          eventId: `EVT-${uuidv4()}`,
          resourceId: deliveryId,
          resourceType: 'DELIVERY',
          previousStatus: 'ASSIGNED',
          newStatus: 'PICKED_UP',
          actorId: volunteerId,
          actorRole: 'VOLUNTEER',
          timestamp: nowIso,
          notes: `Pickup verified via QR/code for ${delivery.totalQuantity} ${delivery.category}`,
        },
      },
    },
  ];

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
      throw new ConflictError('Pickup confirmation failed due to concurrent state change or expiration');
    }
    throw err;
  }

  await createNotification({
    recipientId: volunteerId,
    title: 'Pickup Confirmed',
    message: `Pickup confirmed for ${delivery.totalQuantity} ${delivery.category}. You can now start transit.`,
    type: 'DELIVERY',
    relatedResourceId: deliveryId,
  });

  return { delivery: updatedDelivery, idempotentReplay: false };
}

import { v4 as uuidv4 } from 'uuid';
import { TransactWriteCommand } from '@aws-sdk/lib-dynamodb';
import {
  Delivery,
  DeliveryTask,
  Reservation,
  TABLE_NAMES,
} from '@warmreach/shared';
import { getDocClient } from '../repositories/dynamoClient';
import { getItem } from '../repositories/baseRepo';
import { tableName } from '../config/env';
import { ConflictError, NotFoundError } from '../utils/errors';
import { createNotification } from '../services/notificationService';

export async function releaseReservation(params: {
  reservationId: string;
  reason: 'EXPIRED' | 'CANCELLED' | 'RELEASED';
  actorId: string;
  actorRole: string;
}): Promise<{ released: boolean; reservationId: string }> {
  const { reservationId, reason, actorId, actorRole } = params;

  const reservation = await getItem<Reservation>(TABLE_NAMES.Reservations, {
    reservationId,
  });
  if (!reservation) {
    throw new NotFoundError('Reservation not found');
  }

  // Idempotent: if already released or expired, return gracefully
  if (
    reservation.status === 'EXPIRED' ||
    reservation.status === 'RELEASED' ||
    reservation.status === 'CANCELLED'
  ) {
    return { released: false, reservationId };
  }

  if (reservation.status === 'PICKED_UP') {
    throw new ConflictError('Cannot release reservation after pickup has been confirmed');
  }

  const task = await getItem<DeliveryTask>(TABLE_NAMES.DeliveryTasks, {
    taskId: reservation.taskId,
  });
  const delivery = task?.deliveryId
    ? await getItem<Delivery>(TABLE_NAMES.Deliveries, { deliveryId: task.deliveryId })
    : null;

  const nowIso = new Date().toISOString();
  const targetResStatus = reason === 'EXPIRED' ? 'EXPIRED' : 'RELEASED';

  const transactItems: any[] = [
    // 1. Mark reservation as EXPIRED / RELEASED only if still ACTIVE
    {
      Update: {
        TableName: tableName(TABLE_NAMES.Reservations),
        Key: { reservationId },
        UpdateExpression: 'SET #st = :target, updatedAt = :now',
        ConditionExpression: '#st = :active',
        ExpressionAttributeNames: { '#st': 'status' },
        ExpressionAttributeValues: {
          ':target': targetResStatus,
          ':active': 'ACTIVE',
          ':now': nowIso,
        },
      },
    },
    // 2. Return Reserved -> Available in Inventory
    {
      Update: {
        TableName: tableName(TABLE_NAMES.Inventory),
        Key: { inventoryId: reservation.inventoryId },
        UpdateExpression:
          'SET reservedQuantity = reservedQuantity - :qty, availableQuantity = availableQuantity + :qty, #ver = #ver + :one, updatedAt = :now',
        ConditionExpression: 'reservedQuantity >= :qty',
        ExpressionAttributeNames: { '#ver': 'version' },
        ExpressionAttributeValues: {
          ':qty': reservation.quantity,
          ':one': 1,
          ':now': nowIso,
        },
      },
    },
    // 3. Release reservedQuantity on Shelter Requirement
    {
      Update: {
        TableName: tableName(TABLE_NAMES.Requirements),
        Key: { requirementId: reservation.requirementId },
        UpdateExpression:
          'SET reservedQuantity = reservedQuantity - :qty, #ver = #ver + :one, updatedAt = :now',
        ConditionExpression: 'reservedQuantity >= :qty',
        ExpressionAttributeNames: { '#ver': 'version' },
        ExpressionAttributeValues: {
          ':qty': reservation.quantity,
          ':one': 1,
          ':now': nowIso,
        },
      },
    },
    // 4. Re-open DeliveryTask
    {
      Update: {
        TableName: tableName(TABLE_NAMES.DeliveryTasks),
        Key: { taskId: reservation.taskId },
        UpdateExpression:
          'SET #st = :open, assignedVolunteerId = :empty, reservationId = :empty, deliveryId = :empty, #ver = #ver + :one, updatedAt = :now',
        ConditionExpression: '#st = :claimed',
        ExpressionAttributeNames: { '#st': 'status', '#ver': 'version' },
        ExpressionAttributeValues: {
          ':open': 'OPEN',
          ':claimed': 'CLAIMED',
          ':empty': null,
          ':one': 1,
          ':now': nowIso,
        },
      },
    },
    // 5. Audit log
    {
      Put: {
        TableName: tableName(TABLE_NAMES.AuditLogs),
        Item: {
          auditId: `AUD-${uuidv4()}`,
          resourceId: reservationId,
          resourceType: 'RESERVATION',
          action: `RESERVATION_${targetResStatus}`,
          actorId,
          actorRole,
          details: {
            taskId: reservation.taskId,
            inventoryId: reservation.inventoryId,
            quantity: reservation.quantity,
          },
          timestamp: nowIso,
        },
      },
    },
  ];

  if (delivery) {
    transactItems.push({
      Update: {
        TableName: tableName(TABLE_NAMES.Deliveries),
        Key: { deliveryId: delivery.deliveryId },
        UpdateExpression: 'SET #st = :cancelled, updatedAt = :now',
        ConditionExpression: '#st = :assigned',
        ExpressionAttributeNames: { '#st': 'status' },
        ExpressionAttributeValues: {
          ':cancelled': 'CANCELLED',
          ':assigned': 'ASSIGNED',
          ':now': nowIso,
        },
      },
    });
  }

  try {
    await getDocClient().send(
      new TransactWriteCommand({
        TransactItems: transactItems,
      })
    );
  } catch (err: any) {
    if (
      err?.name === 'TransactionCanceledException' ||
      err?.name === 'ConditionalCheckFailedException'
    ) {
      throw new ConflictError(
        'Reservation could not be released because its state changed concurrently'
      );
    }
    throw err;
  }

  await createNotification({
    recipientId: reservation.volunteerId,
    title:
      reason === 'EXPIRED'
        ? 'Reservation Expired'
        : 'Delivery Reservation Released',
    message: `Reservation ${reservationId} for ${reservation.quantity} items was ${targetResStatus.toLowerCase()} and stock returned to available inventory.`,
    type: 'RESERVATION',
    relatedResourceId: reservation.taskId,
  });

  return { released: true, reservationId };
}

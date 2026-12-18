import { v4 as uuidv4 } from 'uuid';
import { TransactWriteCommand } from '@aws-sdk/lib-dynamodb';
import {
  Delivery,
  DeliveryTask,
  InventoryItem,
  Reservation,
  Shelter,
  ShelterRequirement,
  TABLE_NAMES,
} from '@warmreach/shared';
import { getDocClient } from '../repositories/dynamoClient';
import { getItem } from '../repositories/baseRepo';
import { env, tableName } from '../config/env';
import { ConflictError, NotFoundError } from '../utils/errors';
import { generateVerificationCode, hashToken } from '../utils/crypto';
import { createNotification } from '../services/notificationService';

export interface ClaimTaskResult {
  reservation: Reservation;
  delivery: Delivery;
  pickupCode: string;
  idempotentReplay: boolean;
}

export async function claimDeliveryTask(params: {
  taskId: string;
  volunteerId: string;
  volunteerName: string;
  idempotencyKey?: string;
}): Promise<ClaimTaskResult> {
  const { taskId, volunteerId, volunteerName, idempotencyKey } = params;

  // 1. Idempotency check
  if (idempotencyKey) {
    const existingIdem = await getItem<{
      idempotencyKey: string;
      result: ClaimTaskResult;
    }>(TABLE_NAMES.IdempotencyKeys, { idempotencyKey });
    if (existingIdem) {
      return { ...existingIdem.result, idempotentReplay: true };
    }
  }

  // 2. Read current state for transaction preconditions
  const task = await getItem<DeliveryTask>(TABLE_NAMES.DeliveryTasks, { taskId });
  if (!task) throw new NotFoundError('Delivery task not found');
  if (task.status !== 'OPEN') {
    throw new ConflictError('This delivery task has already been claimed or closed');
  }

  const inventory = await getItem<InventoryItem>(TABLE_NAMES.Inventory, {
    inventoryId: task.inventoryId,
  });
  if (!inventory) throw new NotFoundError('Inventory batch not found');
  if (inventory.availableQuantity < task.quantity) {
    throw new ConflictError('Insufficient available inventory to claim this task');
  }

  const requirement = await getItem<ShelterRequirement>(TABLE_NAMES.Requirements, {
    requirementId: task.requirementId,
  });
  if (!requirement) throw new NotFoundError('Shelter requirement not found');

  const unallocatedDemand =
    requirement.requestedQuantity -
    requirement.fulfilledQuantity -
    requirement.reservedQuantity;
  if (unallocatedDemand < task.quantity) {
    throw new ConflictError('Shelter requirement no longer has sufficient unallocated demand');
  }

  const shelter = await getItem<Shelter>(TABLE_NAMES.Shelters, {
    shelterId: task.shelterId,
  });

  const now = new Date();
  const nowIso = now.toISOString();
  const expiresAt = new Date(
    now.getTime() + env.RESERVATION_EXPIRY_MINUTES * 60 * 1000
  );
  const expiresIso = expiresAt.toISOString();
  const ttlEpoch = Math.floor(expiresAt.getTime() / 1000) + 86400; // TTL for eventual cleanup

  const reservationId = `RES-${uuidv4()}`;
  const deliveryId = `DEL-${uuidv4()}`;
  const stopId = `STP-${uuidv4()}`;
  const pickupCode = generateVerificationCode();
  const deliveryCode = generateVerificationCode();

  const reservation: Reservation = {
    reservationId,
    taskId,
    inventoryId: task.inventoryId,
    collectionCenterId: task.collectionCenterId,
    requirementId: task.requirementId,
    shelterId: task.shelterId,
    volunteerId,
    quantity: task.quantity,
    status: 'ACTIVE',
    expiresAt: expiresIso,
    ttlEpoch,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  const delivery: Delivery = {
    deliveryId,
    taskId,
    reservationId,
    volunteerId,
    volunteerName,
    collectionCenterId: task.collectionCenterId,
    inventoryId: task.inventoryId,
    category: task.category,
    totalQuantity: task.quantity,
    inTransitQuantity: 0,
    deliveredQuantity: 0,
    damagedQuantity: 0,
    status: 'ASSIGNED',
    stops: [
      {
        stopId,
        shelterId: task.shelterId,
        shelterName: shelter?.name || requirement.shelterName || task.shelterId,
        requirementId: task.requirementId,
        plannedQuantity: task.quantity,
        status: 'PENDING',
        location: shelter?.location || {
          lat: 28.6139,
          lng: 77.209,
          address: 'Shelter Location',
          city: 'New Delhi',
          state: 'Delhi',
        },
      },
    ],
    proofImageKeys: [],
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  const resultPayload: ClaimTaskResult = {
    reservation,
    delivery,
    pickupCode,
    idempotentReplay: false,
  };

  const transactItems: any[] = [
    // 1. Atomically claim the delivery task
    {
      Update: {
        TableName: tableName(TABLE_NAMES.DeliveryTasks),
        Key: { taskId },
        UpdateExpression:
          'SET #st = :claimed, assignedVolunteerId = :vid, reservationId = :rid, deliveryId = :did, #ver = #ver + :one, updatedAt = :now',
        ConditionExpression: '#st = :open AND #ver = :tver',
        ExpressionAttributeNames: { '#st': 'status', '#ver': 'version' },
        ExpressionAttributeValues: {
          ':claimed': 'CLAIMED',
          ':open': 'OPEN',
          ':vid': volunteerId,
          ':rid': reservationId,
          ':did': deliveryId,
          ':tver': task.version,
          ':one': 1,
          ':now': nowIso,
        },
      },
    },
    // 2. Atomically reserve inventory (Available -> Reserved)
    {
      Update: {
        TableName: tableName(TABLE_NAMES.Inventory),
        Key: { inventoryId: task.inventoryId },
        UpdateExpression:
          'SET availableQuantity = availableQuantity - :qty, reservedQuantity = reservedQuantity + :qty, #ver = #ver + :one, updatedAt = :now',
        ConditionExpression: 'availableQuantity >= :qty AND #ver = :iver',
        ExpressionAttributeNames: { '#ver': 'version' },
        ExpressionAttributeValues: {
          ':qty': task.quantity,
          ':iver': inventory.version,
          ':one': 1,
          ':now': nowIso,
        },
      },
    },
    // 3. Atomically reserve shelter requirement demand with optimistic locking
    {
      Update: {
        TableName: tableName(TABLE_NAMES.Requirements),
        Key: { requirementId: task.requirementId },
        UpdateExpression:
          'SET reservedQuantity = reservedQuantity + :qty, #ver = #ver + :one, updatedAt = :now',
        ConditionExpression: '#ver = :rver AND #st <> :cancelled AND #st <> :fulfilled',
        ExpressionAttributeNames: { '#ver': 'version', '#st': 'status' },
        ExpressionAttributeValues: {
          ':qty': task.quantity,
          ':rver': requirement.version,
          ':cancelled': 'CANCELLED',
          ':fulfilled': 'FULFILLED',
          ':one': 1,
          ':now': nowIso,
        },
      },
    },
    // 4. Create reservation record
    {
      Put: {
        TableName: tableName(TABLE_NAMES.Reservations),
        Item: reservation,
        ConditionExpression: 'attribute_not_exists(reservationId)',
      },
    },
    // 5. Create delivery manifest
    {
      Put: {
        TableName: tableName(TABLE_NAMES.Deliveries),
        Item: delivery,
        ConditionExpression: 'attribute_not_exists(deliveryId)',
      },
    },
    // 6. Store hashed single-use pickup verification token
    {
      Put: {
        TableName: tableName(TABLE_NAMES.VerificationTokens),
        Item: {
          tokenId: `TOK-PICKUP-${deliveryId}`,
          tokenHash: hashToken(pickupCode),
          type: 'PICKUP',
          deliveryId,
          expectedActorId: volunteerId,
          used: false,
          expiresAt: expiresIso,
          createdAt: nowIso,
        },
      },
    },
    // 7. Store hashed single-use delivery verification token for Stop 1
    {
      Put: {
        TableName: tableName(TABLE_NAMES.VerificationTokens),
        Item: {
          tokenId: `TOK-DELIVERY-${stopId}`,
          tokenHash: hashToken(deliveryCode),
          type: 'DELIVERY',
          deliveryId,
          stopId,
          used: false,
          expiresAt: new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString(),
          createdAt: nowIso,
        },
      },
    },
    // 8. Record DeliveryEvent
    {
      Put: {
        TableName: tableName(TABLE_NAMES.DeliveryEvents),
        Item: {
          eventId: `EVT-${uuidv4()}`,
          resourceId: deliveryId,
          resourceType: 'DELIVERY',
          previousStatus: 'OPEN',
          newStatus: 'ASSIGNED',
          actorId: volunteerId,
          actorRole: 'VOLUNTEER',
          timestamp: nowIso,
          notes: `Volunteer ${volunteerName} claimed ${task.quantity} ${task.category}`,
        },
      },
    },
    // 9. Record AuditLog
    {
      Put: {
        TableName: tableName(TABLE_NAMES.AuditLogs),
        Item: {
          auditId: `AUD-${uuidv4()}`,
          resourceId: taskId,
          resourceType: 'DELIVERY_TASK',
          action: 'TASK_CLAIMED',
          actorId: volunteerId,
          actorRole: 'VOLUNTEER',
          details: {
            reservationId,
            deliveryId,
            quantity: task.quantity,
            inventoryId: task.inventoryId,
          },
          timestamp: nowIso,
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
          result: resultPayload,
          createdAt: nowIso,
          ttlEpoch,
        },
        ConditionExpression: 'attribute_not_exists(idempotencyKey)',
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
        'Task is no longer available or inventory/requirement was modified concurrently. Please refresh.'
      );
    }
    throw err;
  }

  // Non-blocking notification
  await createNotification({
    recipientId: volunteerId,
    title: 'Delivery Task Claimed',
    message: `You claimed ${task.quantity} ${task.category}. Pickup code: ${pickupCode}. Expires in ${env.RESERVATION_EXPIRY_MINUTES} minutes.`,
    type: 'RESERVATION',
    relatedResourceId: deliveryId,
  });

  return resultPayload;
}

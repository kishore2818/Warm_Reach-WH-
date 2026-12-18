import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app';
import { resetInMemoryDb } from '../src/repositories/dynamoClient';
import { seedDatabase } from '../src/config/seedData';
import { getItem, putItem, updateItem } from '../src/repositories/baseRepo';
import {
  DeliveryTask,
  InventoryItem,
  Reservation,
  ShelterRequirement,
  TABLE_NAMES,
} from '@warmreach/shared';
import { runReservationExpiryJob } from '../src/jobs/expireReservations';

const app = createApp();

async function loginAs(email: string) {
  const res = await request(app)
    .post('/api/v1/auth/login')
    .send({ email, password: 'WarmReach@2026' });
  expect(res.status).toBe(200);
  return res.body.token as string;
}

describe('WarmReach Transactional Inventory & Concurrency Tests', () => {
  beforeEach(async () => {
    resetInMemoryDb();
    await seedDatabase(true);
  });

  it('handles 20 simultaneous claim requests for the same task: 1 succeeds, 19 get 409 Conflict', async () => {
    const volTokens = await Promise.all([
      loginAs('volunteer@warmreach.org'),
      loginAs('volunteer2@warmreach.org'),
      loginAs('volunteer3@warmreach.org'),
      loginAs('volunteer4@warmreach.org'),
      loginAs('volunteer5@warmreach.org'),
    ]);

    const invBefore = await getItem<InventoryItem>(TABLE_NAMES.Inventory, {
      inventoryId: 'INV-1001',
    });
    expect(invBefore).toBeTruthy();

    // Fire 20 simultaneous claim requests for TSK-0001 (30 blankets)
    const requests = Array.from({ length: 20 }, (_, idx) =>
      request(app)
        .post('/api/v1/tasks/TSK-0001/claim')
        .set('Authorization', `Bearer ${volTokens[idx % volTokens.length]}`)
        .send({})
    );

    const responses = await Promise.all(requests);
    const successes = responses.filter((r) => r.status === 201);
    const conflicts = responses.filter((r) => r.status === 409);

    expect(successes.length).toBe(1);
    expect(conflicts.length).toBe(19);

    // Verify inventory invariant holds and no negative inventory
    const invAfter = await getItem<InventoryItem>(TABLE_NAMES.Inventory, {
      inventoryId: 'INV-1001',
    });
    expect(invAfter!.availableQuantity).toBe(invBefore!.availableQuantity - 30);
    expect(invAfter!.reservedQuantity).toBe(invBefore!.reservedQuantity + 30);
    const total =
      invAfter!.availableQuantity +
      invAfter!.reservedQuantity +
      invAfter!.inTransitQuantity +
      invAfter!.deliveredQuantity +
      invAfter!.damagedQuantity;
    expect(total).toBe(invAfter!.totalReceived);
  });

  it('prevents over-allocation when two different tasks compete for the same limited stock', async () => {
    const vol1 = await loginAs('volunteer@warmreach.org');
    const vol2 = await loginAs('volunteer2@warmreach.org');

    // Set INV-1001 availableQuantity to 50
    await updateItem(
      TABLE_NAMES.Inventory,
      { inventoryId: 'INV-1001' },
      'SET availableQuantity = :avail',
      { ':avail': 50 }
    );

    // Create two tasks each requesting 30 blankets from INV-1001
    const nowIso = new Date().toISOString();
    const tA: DeliveryTask = {
      taskId: 'TSK-COMP-A',
      requirementId: 'REQ-0001',
      shelterId: 'SHL-001',
      collectionCenterId: 'CENTER-001',
      inventoryId: 'INV-1001',
      category: 'Blankets',
      quantity: 30,
      urgency: 'CRITICAL',
      operatingArea: 'New Delhi',
      estimatedDistanceKm: 3,
      priorityScore: 95,
      status: 'OPEN',
      version: 1,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    const tB: DeliveryTask = {
      ...tA,
      taskId: 'TSK-COMP-B',
      requirementId: 'REQ-0002',
      shelterId: 'SHL-002',
    };
    await putItem(TABLE_NAMES.DeliveryTasks, tA);
    await putItem(TABLE_NAMES.DeliveryTasks, tB);

    const [resA, resB] = await Promise.all([
      request(app)
        .post('/api/v1/tasks/TSK-COMP-A/claim')
        .set('Authorization', `Bearer ${vol1}`)
        .send({}),
      request(app)
        .post('/api/v1/tasks/TSK-COMP-B/claim')
        .set('Authorization', `Bearer ${vol2}`)
        .send({}),
    ]);

    const statuses = [resA.status, resB.status].sort();
    expect(statuses).toEqual([201, 409]);

    const invAfter = await getItem<InventoryItem>(TABLE_NAMES.Inventory, {
      inventoryId: 'INV-1001',
    });
    expect(invAfter!.availableQuantity).toBe(20);
  });

  it('prevents duplicate execution when retrying with the same idempotencyKey', async () => {
    const vol1 = await loginAs('volunteer@warmreach.org');
    const idemKey = 'idem-claim-key-12345';

    const first = await request(app)
      .post('/api/v1/tasks/TSK-0001/claim')
      .set('Authorization', `Bearer ${vol1}`)
      .send({ idempotencyKey: idemKey });
    expect(first.status).toBe(201);
    expect(first.body.idempotentReplay).toBe(false);

    const second = await request(app)
      .post('/api/v1/tasks/TSK-0001/claim')
      .set('Authorization', `Bearer ${vol1}`)
      .send({ idempotencyKey: idemKey });
    expect(second.status).toBe(200);
    expect(second.body.idempotentReplay).toBe(true);
    expect(second.body.reservation.reservationId).toBe(
      first.body.reservation.reservationId
    );
  });

  it('releases expired reservations atomically and blocks pickup after expiration', async () => {
    const vol1 = await loginAs('volunteer@warmreach.org');
    const invBefore = await getItem<InventoryItem>(TABLE_NAMES.Inventory, {
      inventoryId: 'INV-1001',
    });

    const claimRes = await request(app)
      .post('/api/v1/tasks/TSK-0001/claim')
      .set('Authorization', `Bearer ${vol1}`)
      .send({});
    expect(claimRes.status).toBe(201);

    const { reservation, delivery, pickupCode } = claimRes.body;

    // Force reservation expiry in the past
    await updateItem(
      TABLE_NAMES.Reservations,
      { reservationId: reservation.reservationId },
      'SET expiresAt = :past',
      { ':past': new Date(Date.now() - 60_000).toISOString() }
    );

    const jobResult = await runReservationExpiryJob();
    expect(jobResult.expiredCount).toBe(1);

    // Inventory should be restored
    const invAfter = await getItem<InventoryItem>(TABLE_NAMES.Inventory, {
      inventoryId: 'INV-1001',
    });
    expect(invAfter!.availableQuantity).toBe(invBefore!.availableQuantity);

    // Task should be OPEN again
    const taskAfter = await getItem<DeliveryTask>(TABLE_NAMES.DeliveryTasks, {
      taskId: 'TSK-0001',
    });
    expect(taskAfter!.status).toBe('OPEN');

    // Pickup attempt after expiration must fail
    const pickupRes = await request(app)
      .post(`/api/v1/deliveries/${delivery.deliveryId}/pickup`)
      .set('Authorization', `Bearer ${vol1}`)
      .send({ verificationCode: pickupCode });
    expect(pickupRes.status).toBe(409);
  });

  it('completes end-to-end donation lifecycle and blocks QR token replay', async () => {
    const donorToken = await loginAs('donor@warmreach.org');
    const centerToken = await loginAs('center@warmreach.org');
    const shelterToken = await loginAs('shelter@warmreach.org');
    const volToken = await loginAs('volunteer@warmreach.org');

    // 1. Donor submits 50 blankets
    const donRes = await request(app)
      .post('/api/v1/donations')
      .set('Authorization', `Bearer ${donorToken}`)
      .send({
        collectionCenterId: 'CENTER-001',
        category: 'Blankets',
        description: '50 warm woollen blankets',
        quantity: 50,
        unit: 'pieces',
        condition: 'New',
      });
    expect(donRes.status).toBe(201);
    const donationId = donRes.body.donationId;

    // 2. Center receives & verifies 50 blankets
    const recRes = await request(app)
      .post(`/api/v1/donations/${donationId}/receive`)
      .set('Authorization', `Bearer ${centerToken}`);
    expect(recRes.status).toBe(200);

    const verRes = await request(app)
      .post(`/api/v1/donations/${donationId}/verify`)
      .set('Authorization', `Bearer ${centerToken}`)
      .send({ acceptedQuantity: 50, rejectedQuantity: 0 });
    expect(verRes.status).toBe(200);
    expect(verRes.body.status).toBe('AVAILABLE_INVENTORY');

    // 3. Volunteer claims TSK-0001, picks up with QR code, and blocks replay
    const claimRes = await request(app)
      .post('/api/v1/tasks/TSK-0001/claim')
      .set('Authorization', `Bearer ${volToken}`)
      .send({});
    expect(claimRes.status).toBe(201);
    const { delivery, pickupCode } = claimRes.body;

    const pickupRes = await request(app)
      .post(`/api/v1/deliveries/${delivery.deliveryId}/pickup`)
      .set('Authorization', `Bearer ${volToken}`)
      .send({ verificationCode: pickupCode });
    expect(pickupRes.status).toBe(200);
    expect(pickupRes.body.delivery.status).toBe('PICKED_UP');

    // Replay same pickup code -> 409 Conflict
    const replayRes = await request(app)
      .post(`/api/v1/deliveries/${delivery.deliveryId}/pickup`)
      .set('Authorization', `Bearer ${volToken}`)
      .send({ verificationCode: pickupCode });
    expect(replayRes.status).toBe(409);

    // 4. Start transit
    const startRes = await request(app)
      .post(`/api/v1/deliveries/${delivery.deliveryId}/start`)
      .set('Authorization', `Bearer ${volToken}`);
    expect(startRes.status).toBe(200);
    expect(startRes.body.status).toBe('IN_TRANSIT');
  });
});

import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app';
import { resetInMemoryDb } from '../src/repositories/dynamoClient';
import { seedDatabase } from '../src/config/seedData';
import { calculatePriorityScore } from '../src/algorithms/priorityScore';
import { getItem } from '../src/repositories/baseRepo';
import { Delivery, ShelterRequirement, TABLE_NAMES } from '@warmreach/shared';

const app = createApp();

async function loginAs(email: string) {
  const res = await request(app)
    .post('/api/v1/auth/login')
    .send({ email, password: 'WarmReach@2026' });
  expect(res.status).toBe(200);
  return res.body.token as string;
}

describe('WarmReach RBAC, WarmMatch & Dynamic Rerouting Tests', () => {
  beforeEach(async () => {
    resetInMemoryDb();
    await seedDatabase(true);
  });

  it('enforces RBAC: donor cannot modify inventory or access another donor donation (HTTP 403)', async () => {
    const donorToken = await loginAs('donor@warmreach.org');

    // Donor tries to adjust inventory -> 403
    const invRes = await request(app)
      .post('/api/v1/inventory/INV-1001/adjustments')
      .set('Authorization', `Bearer ${donorToken}`)
      .send({ deltaAvailable: 100, reason: 'Unauthorized attempt' });
    expect(invRes.status).toBe(403);

    // Donor tries to view donor2's donation DON-0002 -> 403
    const donRes = await request(app)
      .get('/api/v1/donations/DON-0002')
      .set('Authorization', `Bearer ${donorToken}`);
    expect(donRes.status).toBe(403);

    // Public signup cannot grant ADMIN role -> 400/403
    const adminSignup = await request(app)
      .post('/api/v1/auth/register')
      .send({
        email: 'hacker@warmreach.org',
        password: 'Password123!',
        name: 'Fake Admin',
        role: 'ADMIN',
      });
    expect([400, 403]).toContain(adminSignup.status);
  });

  it('detects shelter requirement reduction in transit and proposes + approves multi-stop reroute', async () => {
    const volToken = await loginAs('volunteer@warmreach.org');
    const shelterToken = await loginAs('shelter@warmreach.org');
    const adminToken = await loginAs('admin@warmreach.org');

    // Volunteer claims TSK-0001 (30 blankets for SHL-001 / REQ-0001) and picks up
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

    // Shelter 1 reduces REQ-0001 from 60 to 15 (less than planned 30 on this delivery)
    const reqBefore = await getItem<ShelterRequirement>(TABLE_NAMES.Requirements, {
      requirementId: 'REQ-0001',
    });

    const patchRes = await request(app)
      .patch('/api/v1/requirements/REQ-0001')
      .set('Authorization', `Bearer ${shelterToken}`)
      .send({
        requestedQuantity: 15,
        expectedVersion: reqBefore!.version,
      });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.rerouteProposals.length).toBe(1);

    const proposal = patchRes.body.rerouteProposals[0];
    expect(proposal.surplusQuantity).toBe(15);
    expect(proposal.alternativeStops.length).toBeGreaterThan(0);

    // Coordinator approves reroute
    const approveRes = await request(app)
      .post(`/api/v1/deliveries/${delivery.deliveryId}/approve-reroute`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({});
    expect(approveRes.status).toBe(200);
    expect(approveRes.body.stops.length).toBeGreaterThan(1);
    expect(approveRes.body.rerouteRecommendation.status).toBe('APPROVED');
  });

  it('computes deterministic WarmMatch priority score with weather fallback', () => {
    const withWeather = calculatePriorityScore({
      urgency: 'CRITICAL',
      unfulfilledDemand: 40,
      requestedQuantity: 40,
      temperatureCelsius: 5,
      distanceKm: 3,
      hoursWaiting: 12,
    });
    expect(withWeather.weatherDataAvailable).toBe(true);
    expect(withWeather.classification).toBe('Critical');
    expect(withWeather.totalScore).toBeGreaterThanOrEqual(85);

    const withoutWeather = calculatePriorityScore({
      urgency: 'LOW',
      unfulfilledDemand: 5,
      requestedQuantity: 50,
      distanceKm: 40,
      hoursWaiting: 1,
    });
    expect(withoutWeather.weatherDataAvailable).toBe(false);
    expect(withoutWeather.coldWeatherRiskScore).toBe(50);
    expect(withoutWeather.classification).toBe('Low');
  });

  it('requires Aadhaar & previous work images for new volunteer/shelter and blocks login until Admin approves', async () => {
    const adminToken = await loginAs('admin@warmreach.org');

    // Missing Aadhaar / images -> 400
    const missingDocs = await request(app)
      .post('/api/v1/auth/register')
      .send({
        email: 'newvol@warmreach.org',
        password: 'Password123!',
        name: 'New Volunteer',
        role: 'VOLUNTEER',
      });
    expect(missingDocs.status).toBe(400);

    // Register with Aadhaar & previous work image -> 201 PENDING_APPROVAL
    const regRes = await request(app)
      .post('/api/v1/auth/register')
      .send({
        email: 'newvol@warmreach.org',
        password: 'Password123!',
        name: 'New Volunteer',
        role: 'VOLUNTEER',
        operatingArea: 'New Delhi',
        aadhaarNumber: '123456789012',
        previousWorkImages: ['data:image/jpeg;base64,/9j/4AAQSkZJRg=='],
      });
    expect(regRes.status).toBe(201);
    expect(regRes.body.pendingApproval).toBe(true);
    expect(regRes.body.user.status).toBe('PENDING_APPROVAL');
    const newUserId = regRes.body.user.userId;

    // Login before approval -> 403 Forbidden
    const earlyLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'newvol@warmreach.org', password: 'Password123!' });
    expect(earlyLogin.status).toBe(403);

    // Admin approves
    const approveRes = await request(app)
      .patch(`/api/v1/admin/users/${newUserId}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'ACTIVE' });
    expect(approveRes.status).toBe(200);
    expect(approveRes.body.status).toBe('ACTIVE');

    // Login after approval -> 200 OK
    const activeLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'newvol@warmreach.org', password: 'Password123!' });
    expect(activeLogin.status).toBe(200);
    expect(activeLogin.body.token).toBeTruthy();
  });
});

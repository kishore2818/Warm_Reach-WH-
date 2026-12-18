import { v4 as uuidv4 } from 'uuid';
import {
  CollectionCenter,
  Delivery,
  RerouteAlternativeStop,
  RerouteProposal,
  Shelter,
  ShelterRequirement,
  TABLE_NAMES,
} from '@warmreach/shared';
import { getItem, listAll, updateItem } from '../repositories/baseRepo';
import { haversineKm } from '../utils/geo';
import { createNotification } from '../services/notificationService';
import { recordAuditLog, recordDeliveryEvent } from '../services/auditService';
import { generateVerificationCode, hashToken } from '../utils/crypto';
import { putItem } from '../repositories/baseRepo';
import { BadRequestError, ConflictError, NotFoundError } from '../utils/errors';

export async function detectAndProposeReroute(params: {
  requirementId: string;
  newRequestedQuantity: number;
  actorId: string;
}): Promise<RerouteProposal[]> {
  const { requirementId, newRequestedQuantity, actorId } = params;

  const [deliveries, requirements, shelters, centers] = await Promise.all([
    listAll<Delivery>(TABLE_NAMES.Deliveries),
    listAll<ShelterRequirement>(TABLE_NAMES.Requirements),
    listAll<Shelter>(TABLE_NAMES.Shelters),
    listAll<CollectionCenter>(TABLE_NAMES.CollectionCenters),
  ]);

  const shelterMap = new Map(shelters.map((s) => [s.shelterId, s]));
  const proposals: RerouteProposal[] = [];

  // Find active deliveries targeting this requirement
  const affectedDeliveries = deliveries.filter(
    (d) =>
      ['ASSIGNED', 'PICKED_UP', 'IN_TRANSIT'].includes(d.status) &&
      d.stops.some(
        (s) => s.requirementId === requirementId && s.status === 'PENDING'
      )
  );

  for (const delivery of affectedDeliveries) {
    const targetStop = delivery.stops.find(
      (s) => s.requirementId === requirementId
    );
    if (!targetStop) continue;

    if (targetStop.plannedQuantity <= newRequestedQuantity) continue;

    const surplusQuantity = targetStop.plannedQuantity - newRequestedQuantity;
    const currentShelter = shelterMap.get(targetStop.shelterId);

    // Search for nearby compatible shelters needing the same category
    const compatibleReqs = requirements
      .filter((r) => {
        if (r.requirementId === requirementId) return false;
        if (r.category !== delivery.category) return false;
        if (r.status === 'FULFILLED' || r.status === 'CANCELLED') return false;
        const openDemand =
          r.requestedQuantity - r.fulfilledQuantity - r.reservedQuantity;
        return openDemand > 0;
      })
      .map((r) => {
        const s = shelterMap.get(r.shelterId);
        const dist =
          currentShelter && s
            ? haversineKm(
                currentShelter.location.lat,
                currentShelter.location.lng,
                s.location.lat,
                s.location.lng
              )
            : 10;
        return { req: r, shelter: s, dist };
      })
      .sort((a, b) => {
        const urgOrder: Record<string, number> = {
          CRITICAL: 0,
          HIGH: 1,
          MEDIUM: 2,
          LOW: 3,
        };
        const uDiff =
          (urgOrder[a.req.urgency] ?? 3) - (urgOrder[b.req.urgency] ?? 3);
        return uDiff !== 0 ? uDiff : a.dist - b.dist;
      });

    let remainingSurplus = surplusQuantity;
    const alternativeStops: RerouteAlternativeStop[] = [];

    for (const candidate of compatibleReqs) {
      if (remainingSurplus <= 0) break;
      if (!candidate.shelter) continue;
      const openDemand =
        candidate.req.requestedQuantity -
        candidate.req.fulfilledQuantity -
        candidate.req.reservedQuantity;
      const alloc = Math.min(remainingSurplus, openDemand);
      if (alloc <= 0) continue;

      alternativeStops.push({
        shelterId: candidate.shelter.shelterId,
        shelterName: candidate.shelter.name,
        requirementId: candidate.req.requirementId,
        allocatedQuantity: alloc,
        distanceFromCurrentShelterKm: candidate.dist,
        urgency: candidate.req.urgency,
        location: candidate.shelter.location,
      });
      remainingSurplus -= alloc;
    }

    const proposal: RerouteProposal = {
      proposalId: `RRT-${uuidv4()}`,
      deliveryId: delivery.deliveryId,
      originalRequirementId: requirementId,
      revisedOriginalQuantity: newRequestedQuantity,
      surplusQuantity,
      alternativeStops,
      returnToCenterRecommended: remainingSurplus > 0,
      returnCenterId:
        remainingSurplus > 0
          ? delivery.collectionCenterId || centers[0]?.collectionCenterId
          : undefined,
      status: 'PENDING_APPROVAL',
      createdAt: new Date().toISOString(),
    };

    await updateItem(
      TABLE_NAMES.Deliveries,
      { deliveryId: delivery.deliveryId },
      'SET #st = :rrp, rerouteRecommendation = :prop, updatedAt = :now',
      {
        ':rrp': 'REROUTE_PENDING',
        ':prop': proposal,
        ':now': new Date().toISOString(),
      },
      { '#st': 'status' }
    );

    await createNotification({
      recipientId: delivery.volunteerId,
      title: 'Shelter Requirement Changed — Reroute Proposed',
      message: `Stop 1 reduced to ${newRequestedQuantity} ${delivery.category}. ${surplusQuantity} surplus detected. ${
        alternativeStops.length > 0
          ? `Recommended Stop 2: ${alternativeStops[0].shelterName} (${alternativeStops[0].allocatedQuantity}).`
          : 'Return to collection center recommended.'
      }`,
      type: 'REROUTE',
      relatedResourceId: delivery.deliveryId,
    });

    await recordAuditLog({
      resourceId: delivery.deliveryId,
      resourceType: 'DELIVERY',
      action: 'REROUTE_PROPOSED',
      actorId,
      actorRole: 'SYSTEM',
      details: {
        proposalId: proposal.proposalId,
        surplusQuantity,
        alternativeStopsCount: alternativeStops.length,
      },
    });

    proposals.push(proposal);
  }

  return proposals;
}

export async function approveRerouteProposal(params: {
  deliveryId: string;
  actorId: string;
  actorRole: string;
}): Promise<Delivery> {
  const { deliveryId, actorId, actorRole } = params;
  const delivery = await getItem<Delivery>(TABLE_NAMES.Deliveries, { deliveryId });
  if (!delivery) throw new NotFoundError('Delivery not found');
  if (!delivery.rerouteRecommendation) {
    throw new BadRequestError('No reroute proposal exists for this delivery');
  }
  if (delivery.rerouteRecommendation.status !== 'PENDING_APPROVAL') {
    throw new ConflictError('Reroute proposal has already been processed');
  }

  const prop = delivery.rerouteRecommendation;
  const nowIso = new Date().toISOString();

  // Update stop 1 planned quantity and append alternative stops
  const updatedStops = delivery.stops.map((s) =>
    s.requirementId === prop.originalRequirementId
      ? { ...s, plannedQuantity: prop.revisedOriginalQuantity }
      : s
  );

  for (const alt of prop.alternativeStops) {
    const newStopId = `STP-${uuidv4()}`;
    const deliveryCode = generateVerificationCode();

    updatedStops.push({
      stopId: newStopId,
      shelterId: alt.shelterId,
      shelterName: alt.shelterName,
      requirementId: alt.requirementId,
      plannedQuantity: alt.allocatedQuantity,
      status: 'PENDING',
      location: alt.location,
    });

    // Create verification token for new stop
    await putItem(TABLE_NAMES.VerificationTokens, {
      tokenId: `TOK-DELIVERY-${newStopId}`,
      tokenHash: hashToken(deliveryCode),
      type: 'DELIVERY',
      deliveryId,
      stopId: newStopId,
      used: false,
      expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
      createdAt: nowIso,
    });

    // Reserve demand on alternative shelter requirement
    const altReq = await getItem<ShelterRequirement>(TABLE_NAMES.Requirements, {
      requirementId: alt.requirementId,
    });
    if (altReq) {
      await updateItem(
        TABLE_NAMES.Requirements,
        { requirementId: alt.requirementId },
        'SET reservedQuantity = reservedQuantity + :qty, #ver = #ver + :one, updatedAt = :now',
        { ':qty': alt.allocatedQuantity, ':one': 1, ':now': nowIso },
        { '#ver': 'version' }
      );
    }
  }

  const approvedProp: RerouteProposal = {
    ...prop,
    status: 'APPROVED',
    approvedBy: actorId,
    approvedAt: nowIso,
  };

  const newStatus = delivery.pickedUpAt ? 'IN_TRANSIT' : 'ASSIGNED';

  await updateItem(
    TABLE_NAMES.Deliveries,
    { deliveryId },
    'SET stops = :stops, #st = :st, rerouteRecommendation = :prop, updatedAt = :now',
    {
      ':stops': updatedStops,
      ':st': newStatus,
      ':prop': approvedProp,
      ':now': nowIso,
    },
    { '#st': 'status' }
  );

  await recordDeliveryEvent({
    resourceId: deliveryId,
    resourceType: 'DELIVERY',
    previousStatus: delivery.status,
    newStatus,
    actorId,
    actorRole: actorRole as any,
    notes: `Reroute approved: Stop 1 -> ${prop.revisedOriginalQuantity}, ${prop.alternativeStops.length} alternative stop(s) added`,
  });

  await createNotification({
    recipientId: delivery.volunteerId,
    title: 'Updated Delivery Manifest Approved',
    message: `Your delivery route has been updated with ${updatedStops.length} stop(s). Please check your active delivery instructions.`,
    type: 'REROUTE',
    relatedResourceId: deliveryId,
  });

  return (await getItem<Delivery>(TABLE_NAMES.Deliveries, { deliveryId }))!;
}

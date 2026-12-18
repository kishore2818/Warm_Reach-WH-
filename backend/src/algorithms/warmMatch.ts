import { v4 as uuidv4 } from 'uuid';
import {
  CollectionCenter,
  InventoryItem,
  Shelter,
  ShelterRequirement,
  User,
  WarmMatchRecommendation,
  TABLE_NAMES,
} from '@warmreach/shared';
import { listAll } from '../repositories/baseRepo';
import { haversineKm } from '../utils/geo';
import { calculatePriorityScore } from './priorityScore';

export async function generateWarmMatchRecommendations(filters?: {
  category?: string;
  shelterId?: string;
}): Promise<WarmMatchRecommendation[]> {
  const [requirements, inventoryList, centers, shelters, users] =
    await Promise.all([
      listAll<ShelterRequirement>(TABLE_NAMES.Requirements),
      listAll<InventoryItem>(TABLE_NAMES.Inventory),
      listAll<CollectionCenter>(TABLE_NAMES.CollectionCenters),
      listAll<Shelter>(TABLE_NAMES.Shelters),
      listAll<User>(TABLE_NAMES.Users),
    ]);

  const centerMap = new Map(centers.map((c) => [c.collectionCenterId, c]));
  const shelterMap = new Map(shelters.map((s) => [s.shelterId, s]));
  const availableVolunteers = users.filter(
    (u) => u.role === 'VOLUNTEER' && u.status === 'ACTIVE' && u.availability !== false
  );

  const recommendations: WarmMatchRecommendation[] = [];

  for (const req of requirements) {
    if (req.status === 'FULFILLED' || req.status === 'CANCELLED') continue;
    if (filters?.category && req.category !== filters.category) continue;
    if (filters?.shelterId && req.shelterId !== filters.shelterId) continue;

    const remainingDemand =
      req.requestedQuantity - req.fulfilledQuantity - req.reservedQuantity;
    if (remainingDemand <= 0) continue;

    const shelter = shelterMap.get(req.shelterId);
    if (!shelter || shelter.status !== 'ACTIVE') continue;

    // Hard eligibility filters: matching category, optional size, availableQuantity > 0
    const matchingBatches = inventoryList.filter((inv) => {
      if (inv.category !== req.category) return false;
      if (inv.availableQuantity <= 0) return false;
      if (req.size && inv.size && req.size !== inv.size) return false;
      return true;
    });

    const hoursWaiting = Math.max(
      0,
      (Date.now() - new Date(req.createdAt).getTime()) / (1000 * 60 * 60)
    );

    for (const inv of matchingBatches) {
      const center = centerMap.get(inv.collectionCenterId);
      if (!center || center.status !== 'ACTIVE') continue;

      const distanceKm = haversineKm(
        center.location.lat,
        center.location.lng,
        shelter.location.lat,
        shelter.location.lng
      );

      const suggestedQuantity = Math.min(remainingDemand, inv.availableQuantity);
      if (suggestedQuantity <= 0) continue;

      const scoreBreakdown = calculatePriorityScore({
        urgency: req.urgency,
        isEmergency: req.isEmergency,
        unfulfilledDemand: remainingDemand,
        requestedQuantity: req.requestedQuantity,
        temperatureCelsius: shelter.temperatureCelsius,
        distanceKm,
        hoursWaiting,
      });

      const weatherNote = scoreBreakdown.weatherDataAvailable
        ? `Local temp ${shelter.temperatureCelsius}°C`
        : 'Weather data unavailable (neutral score applied)';

      const reason = `${req.isEmergency ? 'EMERGENCY: ' : ''}${req.urgency} urgency for ${remainingDemand} ${req.category}; ${center.name} has ${inv.availableQuantity} available (${distanceKm} km straight-line estimate). ${weatherNote}.`;

      recommendations.push({
        recommendationId: `REC-${uuidv4()}`,
        collectionCenterId: center.collectionCenterId,
        collectionCenterName: center.name,
        shelterId: shelter.shelterId,
        shelterName: shelter.name,
        requirementId: req.requirementId,
        inventoryId: inv.inventoryId,
        category: req.category,
        suggestedQuantity,
        remainingDemand,
        availableStock: inv.availableQuantity,
        estimatedDistanceKm: distanceKm,
        isStraightLineEstimate: true,
        priorityScore: scoreBreakdown.totalScore,
        classification: scoreBreakdown.classification,
        scoreBreakdown,
        reason,
        availableVolunteersCount: availableVolunteers.length,
      });
    }
  }

  return recommendations.sort((a, b) => b.priorityScore - a.priorityScore);
}

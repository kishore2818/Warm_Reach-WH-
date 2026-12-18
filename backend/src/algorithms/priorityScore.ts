import {
  PRIORITY_BANDS,
  ScoreBreakdown,
  UrgencyLevel,
  WARMMATCH_WEIGHTS,
} from '@warmreach/shared';

const URGENCY_SCORE_MAP: Record<UrgencyLevel, number> = {
  CRITICAL: 100,
  HIGH: 75,
  MEDIUM: 50,
  LOW: 25,
};

export function calculatePriorityScore(params: {
  urgency: UrgencyLevel;
  isEmergency?: boolean;
  unfulfilledDemand: number;
  requestedQuantity: number;
  temperatureCelsius?: number;
  distanceKm: number;
  hoursWaiting: number;
}): ScoreBreakdown {
  const urgencyScore = params.isEmergency
    ? 100
    : URGENCY_SCORE_MAP[params.urgency] ?? 25;

  const shortageRatio =
    params.requestedQuantity > 0
      ? params.unfulfilledDemand / params.requestedQuantity
      : 0;
  const demandShortageScore = Math.min(100, Math.round(shortageRatio * 100));

  const weatherDataAvailable = typeof params.temperatureCelsius === 'number';
  let coldWeatherRiskScore = 50; // neutral fallback when weather data is unavailable
  if (weatherDataAvailable) {
    const temp = params.temperatureCelsius!;
    // <= 0°C -> 100, >= 25°C -> 0
    coldWeatherRiskScore = Math.max(
      0,
      Math.min(100, Math.round(((25 - temp) / 25) * 100))
    );
  }

  // Distance efficiency: 0 km -> 100, >= 50 km -> 0
  const distanceEfficiencyScore = Math.max(
    0,
    Math.min(100, Math.round(((50 - params.distanceKm) / 50) * 100))
  );

  // Waiting time: 0 hrs -> 0, >= 48 hrs -> 100
  const waitingTimeScore = Math.max(
    0,
    Math.min(100, Math.round((params.hoursWaiting / 48) * 100))
  );

  const totalScore = Math.round(
    urgencyScore * WARMMATCH_WEIGHTS.urgency +
      demandShortageScore * WARMMATCH_WEIGHTS.demandShortage +
      coldWeatherRiskScore * WARMMATCH_WEIGHTS.coldWeatherRisk +
      distanceEfficiencyScore * WARMMATCH_WEIGHTS.distanceEfficiency +
      waitingTimeScore * WARMMATCH_WEIGHTS.waitingTime
  );

  let classification: ScoreBreakdown['classification'] = 'Low';
  if (totalScore >= PRIORITY_BANDS.CRITICAL.min) classification = 'Critical';
  else if (totalScore >= PRIORITY_BANDS.HIGH.min) classification = 'High';
  else if (totalScore >= PRIORITY_BANDS.MEDIUM.min) classification = 'Medium';

  return {
    urgencyScore,
    demandShortageScore,
    coldWeatherRiskScore,
    distanceEfficiencyScore,
    waitingTimeScore,
    weatherDataAvailable,
    totalScore,
    classification,
  };
}

import { Reservation, TABLE_NAMES } from '@warmreach/shared';
import { listAll } from '../repositories/baseRepo';
import { releaseReservation } from '../transactions/releaseReservation';
import { logger } from '../utils/logger';

export async function runReservationExpiryJob(nowMs = Date.now()): Promise<{
  checked: number;
  expiredCount: number;
}> {
  const reservations = await listAll<Reservation>(TABLE_NAMES.Reservations);
  const expiredActive = reservations.filter(
    (r) => r.status === 'ACTIVE' && new Date(r.expiresAt).getTime() <= nowMs
  );

  let expiredCount = 0;
  for (const res of expiredActive) {
    try {
      const outcome = await releaseReservation({
        reservationId: res.reservationId,
        reason: 'EXPIRED',
        actorId: 'SYSTEM_EXPIRY_JOB',
        actorRole: 'SYSTEM',
      });
      if (outcome.released) expiredCount++;
    } catch (err) {
      logger.warn('Failed to expire reservation (may have been picked up concurrently)', {
        reservationId: res.reservationId,
        error: (err as Error).message,
      });
    }
  }

  return { checked: expiredActive.length, expiredCount };
}

import { v4 as uuidv4 } from 'uuid';
import { AuditLog, DeliveryEvent, UserRole, TABLE_NAMES } from '@warmreach/shared';
import { putItem, listAll } from '../repositories/baseRepo';

export async function recordAuditLog(params: {
  resourceId: string;
  resourceType: string;
  action: string;
  actorId: string;
  actorRole: string;
  details?: Record<string, unknown>;
}): Promise<AuditLog> {
  const entry: AuditLog = {
    auditId: `AUD-${uuidv4()}`,
    resourceId: params.resourceId,
    resourceType: params.resourceType,
    action: params.action,
    actorId: params.actorId,
    actorRole: params.actorRole,
    details: params.details || {},
    timestamp: new Date().toISOString(),
  };
  await putItem(TABLE_NAMES.AuditLogs, entry);
  return entry;
}

export async function recordDeliveryEvent(params: {
  resourceId: string;
  resourceType: 'DONATION' | 'INVENTORY' | 'DELIVERY' | 'REQUIREMENT';
  previousStatus: string;
  newStatus: string;
  actorId: string;
  actorRole: UserRole | 'SYSTEM';
  notes?: string;
  location?: { lat: number; lng: number; label?: string };
  evidenceRef?: string;
}): Promise<DeliveryEvent> {
  const event: DeliveryEvent = {
    eventId: `EVT-${uuidv4()}`,
    resourceId: params.resourceId,
    resourceType: params.resourceType,
    previousStatus: params.previousStatus,
    newStatus: params.newStatus,
    actorId: params.actorId,
    actorRole: params.actorRole,
    timestamp: new Date().toISOString(),
    notes: params.notes,
    location: params.location,
    evidenceRef: params.evidenceRef,
  };
  await putItem(TABLE_NAMES.DeliveryEvents, event);
  return event;
}

export async function getTimelineForResource(resourceId: string): Promise<DeliveryEvent[]> {
  const all = await listAll<DeliveryEvent>(TABLE_NAMES.DeliveryEvents);
  return all
    .filter((e) => e.resourceId === resourceId)
    .sort((a, b) => a.timestamp.localeCompare(b.timestamp));
}

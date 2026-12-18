export const USER_ROLES = [
  'DONOR',
  'VOLUNTEER',
  'SHELTER_MANAGER',
  'CENTER_MANAGER',
  'ADMIN',
] as const;

export type UserRole = (typeof USER_ROLES)[number];

export const PUBLIC_SIGNUP_ROLES = [
  'DONOR',
  'VOLUNTEER',
  'SHELTER_MANAGER',
  'CENTER_MANAGER',
] as const;

export const DONATION_CATEGORIES = [
  'Blankets',
  'Jackets',
  'Sweaters',
  'Shawls',
  'Winter clothes',
  'Socks',
  'Gloves',
  'Winter caps',
  'Sleeping bags',
  'Thermal wear',
  'Other winter essentials',
] as const;

export type DonationCategory = (typeof DONATION_CATEGORIES)[number];

export const ITEM_CONDITIONS = [
  'New',
  'Like New',
  'Good',
  'Requires Inspection',
  'Rejected',
] as const;

export type ItemCondition = (typeof ITEM_CONDITIONS)[number];

export const DONATION_STATUSES = [
  'DONATION_CREATED',
  'AWAITING_COLLECTION',
  'RECEIVED_AT_CENTER',
  'QUALITY_INSPECTION',
  'ACCEPTED',
  'REJECTED',
  'AVAILABLE_INVENTORY',
  'ALLOCATED',
  'VOLUNTEER_CLAIMED',
  'RESERVED',
  'PICKED_UP',
  'IN_TRANSIT',
  'DELIVERED',
  'SHELTER_VERIFIED',
  'COMPLETED',
] as const;

export type DonationStatus = (typeof DONATION_STATUSES)[number];

export const URGENCY_LEVELS = ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW'] as const;
export type UrgencyLevel = (typeof URGENCY_LEVELS)[number];

export const REQUIREMENT_STATUSES = [
  'OPEN',
  'PARTIALLY_ALLOCATED',
  'ALLOCATED',
  'IN_TRANSIT',
  'FULFILLED',
  'CANCELLED',
] as const;
export type RequirementStatus = (typeof REQUIREMENT_STATUSES)[number];

export const TASK_STATUSES = [
  'OPEN',
  'CLAIMED',
  'PICKED_UP',
  'IN_TRANSIT',
  'DELIVERED',
  'CANCELLED',
  'EXPIRED',
] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

export const RESERVATION_STATUSES = [
  'ACTIVE',
  'PICKED_UP',
  'RELEASED',
  'EXPIRED',
  'CANCELLED',
] as const;
export type ReservationStatus = (typeof RESERVATION_STATUSES)[number];

export const DELIVERY_STATUSES = [
  'ASSIGNED',
  'PICKED_UP',
  'IN_TRANSIT',
  'REROUTE_PENDING',
  'DELIVERED',
  'COMPLETED',
  'RETURNED',
  'CANCELLED',
] as const;
export type DeliveryStatus = (typeof DELIVERY_STATUSES)[number];

export const WARMMATCH_WEIGHTS = {
  urgency: 0.30,
  demandShortage: 0.25,
  coldWeatherRisk: 0.20,
  distanceEfficiency: 0.15,
  waitingTime: 0.10,
} as const;

export const PRIORITY_BANDS = {
  CRITICAL: { min: 85, max: 100, label: 'Critical' },
  HIGH: { min: 65, max: 84, label: 'High' },
  MEDIUM: { min: 40, max: 64, label: 'Medium' },
  LOW: { min: 0, max: 39, label: 'Low' },
} as const;

export const TABLE_NAMES = {
  Users: 'Users',
  Organizations: 'Organizations',
  CollectionCenters: 'CollectionCenters',
  Shelters: 'Shelters',
  Donations: 'Donations',
  Inventory: 'Inventory',
  Requirements: 'Requirements',
  DeliveryTasks: 'DeliveryTasks',
  Reservations: 'Reservations',
  Deliveries: 'Deliveries',
  DeliveryEvents: 'DeliveryEvents',
  Notifications: 'Notifications',
  EmergencyRequests: 'EmergencyRequests',
  VerificationTokens: 'VerificationTokens',
  AuditLogs: 'AuditLogs',
  IdempotencyKeys: 'IdempotencyKeys',
} as const;

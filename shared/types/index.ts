import {
  UserRole,
  DonationCategory,
  ItemCondition,
  DonationStatus,
  UrgencyLevel,
  RequirementStatus,
  TaskStatus,
  ReservationStatus,
  DeliveryStatus,
} from '../constants';

export interface GeoLocation {
  lat: number;
  lng: number;
  address: string;
  city: string;
  state: string;
  pincode?: string;
}

export interface User {
  userId: string;
  email: string;
  name: string;
  role: UserRole;
  status: 'ACTIVE' | 'PENDING_APPROVAL' | 'REJECTED' | 'SUSPENDED';
  phone?: string;
  aadhaarNumber?: string;
  previousWorkImages?: string[];
  shelterName?: string;
  location?: { lat: number; lng: number; address?: string; city?: string };
  organizationId?: string;
  shelterId?: string;
  collectionCenterId?: string;
  availability?: boolean;
  operatingArea?: string;
  carryingCapacity?: number;
  currentLocation?: { lat: number; lng: number; updatedAt: string };
  createdAt: string;
  updatedAt: string;
}

export interface Organization {
  organizationId: string;
  name: string;
  type: 'NGO' | 'COMMUNITY' | 'GOVERNMENT';
  registrationNumber?: string;
  contactEmail: string;
  verified: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CollectionCenter {
  collectionCenterId: string;
  name: string;
  managerId: string;
  organizationId?: string;
  location: GeoLocation;
  operatingHours: string;
  capacity: number;
  status: 'ACTIVE' | 'INACTIVE';
  createdAt: string;
  updatedAt: string;
}

export interface Shelter {
  shelterId: string;
  name: string;
  managerId: string;
  organizationId?: string;
  location: GeoLocation;
  capacity: number;
  currentOccupancy: number;
  contactPhone?: string;
  temperatureCelsius?: number;
  status: 'ACTIVE' | 'INACTIVE';
  createdAt: string;
  updatedAt: string;
}

export interface Donation {
  donationId: string;
  donorId: string;
  donorName?: string;
  collectionCenterId: string;
  category: DonationCategory;
  description: string;
  quantity: number;
  unit: string;
  size?: string;
  condition: ItemCondition;
  images: string[];
  pickupRequested: boolean;
  pickupAddress?: string;
  status: DonationStatus;
  verifiedQuantity?: number;
  rejectedQuantity?: number;
  inventoryId?: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface InventoryItem {
  inventoryId: string;
  collectionCenterId: string;
  category: DonationCategory;
  size?: string;
  totalReceived: number;
  availableQuantity: number;
  reservedQuantity: number;
  inTransitQuantity: number;
  deliveredQuantity: number;
  damagedQuantity: number;
  version: number;
  updatedAt: string;
  createdAt: string;
}

export interface ShelterRequirement {
  requirementId: string;
  shelterId: string;
  shelterName?: string;
  category: DonationCategory;
  size?: string;
  requestedQuantity: number;
  reservedQuantity: number;
  fulfilledQuantity: number;
  urgency: UrgencyLevel;
  status: RequirementStatus;
  isEmergency?: boolean;
  deadline?: string;
  notes?: string;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface DeliveryTask {
  taskId: string;
  requirementId: string;
  shelterId: string;
  collectionCenterId: string;
  inventoryId: string;
  category: DonationCategory;
  quantity: number;
  urgency: UrgencyLevel;
  operatingArea: string;
  estimatedDistanceKm: number;
  priorityScore: number;
  status: TaskStatus;
  assignedVolunteerId?: string;
  reservationId?: string;
  deliveryId?: string;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface Reservation {
  reservationId: string;
  taskId: string;
  inventoryId: string;
  collectionCenterId: string;
  requirementId: string;
  shelterId: string;
  volunteerId: string;
  quantity: number;
  status: ReservationStatus;
  expiresAt: string;
  ttlEpoch?: number;
  createdAt: string;
  updatedAt: string;
}

export interface DeliveryStop {
  stopId: string;
  shelterId: string;
  shelterName: string;
  requirementId: string;
  plannedQuantity: number;
  deliveredQuantity?: number;
  damagedQuantity?: number;
  status: 'PENDING' | 'DELIVERED' | 'PARTIAL' | 'CANCELLED';
  location: GeoLocation;
}

export interface Delivery {
  deliveryId: string;
  taskId: string;
  reservationId: string;
  volunteerId: string;
  volunteerName?: string;
  collectionCenterId: string;
  inventoryId: string;
  category: DonationCategory;
  totalQuantity: number;
  inTransitQuantity: number;
  deliveredQuantity: number;
  damagedQuantity: number;
  status: DeliveryStatus;
  stops: DeliveryStop[];
  proofImageKeys: string[];
  rerouteRecommendation?: RerouteProposal;
  pickedUpAt?: string;
  deliveredAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface DeliveryEvent {
  eventId: string;
  resourceId: string;
  resourceType: 'DONATION' | 'INVENTORY' | 'DELIVERY' | 'REQUIREMENT';
  previousStatus: string;
  newStatus: string;
  actorId: string;
  actorRole: UserRole | 'SYSTEM';
  timestamp: string;
  notes?: string;
  location?: { lat: number; lng: number; label?: string };
  evidenceRef?: string;
}

export interface NotificationRecord {
  notificationId: string;
  recipientId: string;
  title: string;
  message: string;
  type:
    | 'DONATION'
    | 'RESERVATION'
    | 'DELIVERY'
    | 'REROUTE'
    | 'EMERGENCY'
    | 'SYSTEM';
  read: boolean;
  relatedResourceId?: string;
  timestamp: string;
}

export interface EmergencyRequest {
  emergencyId: string;
  shelterId: string;
  shelterName?: string;
  requirementId: string;
  category: DonationCategory;
  quantity: number;
  urgency: 'CRITICAL';
  reason: string;
  deadline: string;
  status: 'ACTIVE' | 'IN_PROGRESS' | 'FULFILLED' | 'CANCELLED';
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface VerificationToken {
  tokenId: string;
  tokenHash: string;
  type: 'PICKUP' | 'DELIVERY';
  deliveryId: string;
  stopId?: string;
  expectedActorId?: string;
  used: boolean;
  expiresAt: string;
  createdAt: string;
}

export interface AuditLog {
  auditId: string;
  resourceId: string;
  resourceType: string;
  action: string;
  actorId: string;
  actorRole: string;
  details: Record<string, unknown>;
  timestamp: string;
}

export interface ScoreBreakdown {
  urgencyScore: number;
  demandShortageScore: number;
  coldWeatherRiskScore: number;
  distanceEfficiencyScore: number;
  waitingTimeScore: number;
  weatherDataAvailable: boolean;
  totalScore: number;
  classification: 'Critical' | 'High' | 'Medium' | 'Low';
}

export interface WarmMatchRecommendation {
  recommendationId: string;
  collectionCenterId: string;
  collectionCenterName: string;
  shelterId: string;
  shelterName: string;
  requirementId: string;
  inventoryId: string;
  category: DonationCategory;
  suggestedQuantity: number;
  remainingDemand: number;
  availableStock: number;
  estimatedDistanceKm: number;
  isStraightLineEstimate: boolean;
  priorityScore: number;
  classification: 'Critical' | 'High' | 'Medium' | 'Low';
  scoreBreakdown: ScoreBreakdown;
  reason: string;
  availableVolunteersCount: number;
}

export interface RerouteAlternativeStop {
  shelterId: string;
  shelterName: string;
  requirementId: string;
  allocatedQuantity: number;
  distanceFromCurrentShelterKm: number;
  urgency: UrgencyLevel;
  location: GeoLocation;
}

export interface RerouteProposal {
  proposalId: string;
  deliveryId: string;
  originalRequirementId: string;
  revisedOriginalQuantity: number;
  surplusQuantity: number;
  alternativeStops: RerouteAlternativeStop[];
  returnToCenterRecommended: boolean;
  returnCenterId?: string;
  status: 'PENDING_APPROVAL' | 'APPROVED' | 'REJECTED';
  createdAt: string;
  approvedBy?: string;
  approvedAt?: string;
}

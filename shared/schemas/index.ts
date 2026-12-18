import { z } from 'zod';
import {
  DONATION_CATEGORIES,
  ITEM_CONDITIONS,
  PUBLIC_SIGNUP_ROLES,
  URGENCY_LEVELS,
} from '../constants';

export const registerSchema = z
  .object({
    email: z.string().email(),
    password: z.string().min(8, 'Password must be at least 8 characters'),
    name: z.string().min(2).max(100),
    role: z.enum(PUBLIC_SIGNUP_ROLES),
    phone: z.string().min(8).max(20).optional(),
    operatingArea: z.string().max(100).optional(),
    carryingCapacity: z.number().int().min(1).max(1000).optional(),
    shelterName: z.string().max(150).optional(),
    location: z
      .object({
        lat: z.number().min(-90).max(90),
        lng: z.number().min(-180).max(180),
        address: z.string().max(200).optional(),
        city: z.string().max(100).optional(),
      })
      .optional(),
    aadhaarNumber: z
      .string()
      .regex(/^\d{12}$/, 'Aadhaar number must be exactly 12 digits')
      .optional(),
    previousWorkImages: z.array(z.string()).max(5).optional(),
  })
  .superRefine((data, ctx) => {
    if (
      data.role === 'DONOR' ||
      data.role === 'VOLUNTEER' ||
      data.role === 'SHELTER_MANAGER'
    ) {
      if (!data.aadhaarNumber) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['aadhaarNumber'],
          message:
            '12-digit Aadhaar number is required for donors, volunteers, and shelters',
        });
      }
      if (!data.previousWorkImages || data.previousWorkImages.length === 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['previousWorkImages'],
          message: 'At least one previous work image is required for verification',
        });
      }
    }
  });

export const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

export const createDonationSchema = z.object({
  collectionCenterId: z.string().min(1),
  category: z.enum(DONATION_CATEGORIES),
  description: z.string().min(3).max(500),
  quantity: z.number().int().min(1).max(10000),
  unit: z.string().min(1).max(30).default('pieces'),
  size: z.string().max(30).optional(),
  condition: z.enum(ITEM_CONDITIONS),
  images: z.array(z.string()).max(5).default([]),
  pickupRequested: z.boolean().default(false),
  pickupAddress: z.string().max(300).optional(),
});

export const verifyDonationSchema = z.object({
  acceptedQuantity: z.number().int().min(0),
  rejectedQuantity: z.number().int().min(0).default(0),
  condition: z.enum(ITEM_CONDITIONS).optional(),
  notes: z.string().max(500).optional(),
});

export const inventoryAdjustmentSchema = z.object({
  deltaAvailable: z.number().int().optional(),
  deltaDamaged: z.number().int().optional(),
  reason: z.string().min(3).max(300),
});

export const createRequirementSchema = z.object({
  shelterId: z.string().min(1),
  category: z.enum(DONATION_CATEGORIES),
  size: z.string().max(30).optional(),
  requestedQuantity: z.number().int().min(1).max(10000),
  urgency: z.enum(URGENCY_LEVELS),
  deadline: z.string().optional(),
  notes: z.string().max(500).optional(),
});

export const updateRequirementSchema = z.object({
  requestedQuantity: z.number().int().min(0).max(10000).optional(),
  urgency: z.enum(URGENCY_LEVELS).optional(),
  notes: z.string().max(500).optional(),
  expectedVersion: z.number().int().min(1),
});

export const claimTaskSchema = z.object({
  idempotencyKey: z.string().min(8).max(128).optional(),
});

export const pickupConfirmSchema = z.object({
  verificationCode: z.string().min(4).max(128),
  idempotencyKey: z.string().min(8).max(128).optional(),
});

export const deliveryVerifySchema = z.object({
  verificationCode: z.string().min(4).max(128),
  stopId: z.string().min(1),
  receivedQuantity: z.number().int().min(0),
  damagedQuantity: z.number().int().min(0).default(0),
  proofImageKeys: z.array(z.string()).max(5).default([]),
  notes: z.string().max(500).optional(),
  idempotencyKey: z.string().min(8).max(128).optional(),
});

export const createEmergencySchema = z.object({
  shelterId: z.string().min(1),
  category: z.enum(DONATION_CATEGORIES),
  quantity: z.number().int().min(1).max(10000),
  reason: z.string().min(5).max(500),
  deadline: z.string().min(1),
});

export const presignedUrlSchema = z.object({
  fileName: z.string().min(1).max(200),
  contentType: z.enum(['image/jpeg', 'image/png', 'image/webp']),
  sizeBytes: z.number().int().min(1).max(5 * 1024 * 1024),
  purpose: z.enum(['DONATION', 'DELIVERY_PROOF']),
});

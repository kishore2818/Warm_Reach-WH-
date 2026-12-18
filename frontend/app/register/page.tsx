'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { CheckCircle2, ImagePlus, MapPin, Trash2 } from 'lucide-react';
import { PUBLIC_SIGNUP_ROLES } from '@warmreach/shared';
import { useAuth, useToast } from '@/providers/AppProviders';
import { WarmReachLogo } from '@/components/ui/WarmReachLogo';
import { LocationPickerMap } from '@/components/maps/LocationPickerMap';

const CITY_PRESETS = [
  { name: 'New Delhi', lat: 28.6139, lng: 77.209 },
  { name: 'Bengaluru', lat: 12.9716, lng: 77.5946 },
  { name: 'Chennai', lat: 13.0827, lng: 80.2707 },
  { name: 'Mumbai', lat: 19.076, lng: 72.8777 },
];

const ROLE_REDIRECT: Record<string, string> = {
  DONOR: '/donor/dashboard',
  VOLUNTEER: '/volunteer/dashboard',
  SHELTER_MANAGER: '/shelter/dashboard',
  CENTER_MANAGER: '/center/dashboard',
};

function readImageAsCompressedDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read image file'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file'));
      img.onload = () => {
        const maxDim = 600;
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d');
        ctx?.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.72));
      };
      img.src = reader.result as string;
    };
    reader.readAsDataURL(file);
  });
}

export default function RegisterPage() {
  const { register } = useAuth();
  const { toast } = useToast();
  const router = useRouter();

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<string>('DONOR');
  const [operatingArea, setOperatingArea] = useState('New Delhi');
  const [placeAddress, setPlaceAddress] = useState('');
  const [coords, setCoords] = useState({ lat: 28.6139, lng: 77.209 });
  const [shelterName, setShelterName] = useState('');
  const [aadhaarNumber, setAadhaarNumber] = useState('');
  const [previousWorkImages, setPreviousWorkImages] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [pendingSuccess, setPendingSuccess] = useState(false);

  const needsVerification =
    role === 'DONOR' ||
    role === 'VOLUNTEER' ||
    role === 'SHELTER_MANAGER';

  const handleImageSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;
    try {
      const compressed = await Promise.all(
        files.slice(0, 5 - previousWorkImages.length).map(readImageAsCompressedDataUrl)
      );
      setPreviousWorkImages((prev) => [...prev, ...compressed].slice(0, 5));
    } catch (err: any) {
      toast({ title: 'Image Error', message: err.message, variant: 'error' });
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (needsVerification) {
      if (!/^\d{12}$/.test(aadhaarNumber)) {
        toast({
          title: 'Invalid Aadhaar Number',
          message: 'Please enter a valid 12-digit Aadhaar number.',
          variant: 'error',
        });
        return;
      }
      if (previousWorkImages.length === 0) {
        toast({
          title: 'Previous Work Images Required',
          message: 'Please upload at least 1 image of your previous work.',
          variant: 'error',
        });
        return;
      }
    }

    setSubmitting(true);
    try {
      const result = await register({
        name,
        email,
        password,
        role,
        operatingArea: needsVerification ? operatingArea : undefined,
        shelterName: role === 'SHELTER_MANAGER' ? shelterName : undefined,
        location: needsVerification
          ? {
              lat: coords.lat,
              lng: coords.lng,
              address: placeAddress || operatingArea,
              city: operatingArea,
            }
          : undefined,
        aadhaarNumber: needsVerification ? aadhaarNumber : undefined,
        previousWorkImages: needsVerification ? previousWorkImages : undefined,
      });

      if (result.pendingApproval) {
        setPendingSuccess(true);
        toast({
          title: 'Application Submitted',
          message: 'Your request has been sent to the Admin for approval.',
          variant: 'info',
        });
        return;
      }

      toast({
        title: 'Account created',
        message: `Welcome to WarmReach, ${result.user.name}!`,
        variant: 'success',
      });
      router.push(ROLE_REDIRECT[result.user.role] || '/');
    } catch (err: any) {
      toast({
        title: 'Registration failed',
        message: err.message || 'Please check your details',
        variant: 'error',
      });
    } finally {
      setSubmitting(false);
    }
  };

  if (pendingSuccess) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F8FAFC] p-4">
        <div className="w-full max-w-md bg-white rounded-3xl border border-slate-200 shadow-lg p-8 text-center">
          <CheckCircle2 className="mx-auto text-[#15803D]" size={48} />
          <h1 className="mt-4 text-2xl font-bold text-[#0F2942]">
            Approval Request Sent
          </h1>
          <p className="mt-2 text-sm text-slate-600">
            Your {role.replace('_', ' ')} application with your Aadhaar number
            and previous work photos has been submitted. You can sign in once
            an Administrator approves your request.
          </p>
          <Link
            href="/login"
            className="mt-6 inline-block px-6 py-2.5 rounded-xl bg-[#0F2942] text-white text-sm font-semibold"
          >
            Go to Sign In
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#F8FAFC] p-4">
      <div className="w-full max-w-md bg-white rounded-3xl border border-slate-200 shadow-lg p-8">
        <div className="flex justify-center mb-6">
          <Link href="/">
            <WarmReachLogo />
          </Link>
        </div>

        <h1 className="text-2xl font-bold text-center text-[#0F2942]">
          Join WarmReach
        </h1>
        <p className="text-sm text-center text-slate-500 mt-1">
          Create your donor, volunteer, or shelter account
        </p>

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div>
            <label className="block text-sm font-medium mb-1">Full Name</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-sm"
            />
          </div>
          <div>
            <label className="block text-sm font-medium mb-1">Email</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-sm"
            />
          </div>
          <div>
            <label className="block text-sm font-medium mb-1">
              Password (min 8 chars)
            </label>
            <input
              type="password"
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-sm"
            />
          </div>
          <div>
            <label className="block text-sm font-medium mb-1">Role</label>
            <select
              value={role}
              onChange={(e) => setRole(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-sm"
            >
              {PUBLIC_SIGNUP_ROLES.filter((r) => r !== 'CENTER_MANAGER').map((r) => (
                <option key={r} value={r}>
                  {r.replace('_', ' ')}
                </option>
              ))}
            </select>
          </div>

          {needsVerification && (
            <div className="p-4 rounded-2xl bg-[#F0FDFA] border border-teal-200 space-y-3">
              <div className="text-xs font-bold text-[#134E4A] uppercase tracking-wider">
                Admin Verification Details Required
              </div>

              {role === 'SHELTER_MANAGER' && (
                <div>
                  <label className="block text-xs font-medium mb-1">
                    Shelter / NGO Name
                  </label>
                  <input
                    type="text"
                    required
                    value={shelterName}
                    onChange={(e) => setShelterName(e.target.value)}
                    placeholder="e.g., Yamuna Night Shelter"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-medium mb-1">
                  Operating City / Area
                </label>
                <input
                  type="text"
                  required
                  value={operatingArea}
                  onChange={(e) => setOperatingArea(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium mb-1">
                  Place / Street Address
                </label>
                <input
                  type="text"
                  required
                  value={placeAddress}
                  onChange={(e) => setPlaceAddress(e.target.value)}
                  placeholder="e.g., Kashmere Gate Ring Road"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-medium flex items-center gap-1">
                    <MapPin size={13} className="text-[#0D9488]" /> Pin Location
                    on Map
                  </label>
                  <span className="text-[11px] font-mono text-slate-500">
                    {coords.lat.toFixed(4)}, {coords.lng.toFixed(4)}
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5 mb-2">
                  {CITY_PRESETS.map((city) => (
                    <button
                      key={city.name}
                      type="button"
                      onClick={() => {
                        setOperatingArea(city.name);
                        setCoords({ lat: city.lat, lng: city.lng });
                      }}
                      className="px-2 py-0.5 rounded-md bg-white border border-teal-200 text-[11px] text-[#0F766E] hover:bg-teal-50"
                    >
                      {city.name}
                    </button>
                  ))}
                </div>
                <LocationPickerMap
                  lat={coords.lat}
                  lng={coords.lng}
                  onChange={setCoords}
                  height="170px"
                />
              </div>

              <div>
                <label className="block text-xs font-medium mb-1">
                  Aadhaar Number (12 digits)
                </label>
                <input
                  type="text"
                  required
                  maxLength={12}
                  pattern="\d{12}"
                  value={aadhaarNumber}
                  onChange={(e) =>
                    setAadhaarNumber(e.target.value.replace(/\D/g, ''))
                  }
                  placeholder="123456789012"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm font-mono"
                />
              </div>

              <div>
                <label className="block text-xs font-medium mb-1">
                  Previous Work Images (1–5 photos)
                </label>
                <label className="flex items-center justify-center gap-2 w-full py-2.5 px-3 rounded-xl border border-dashed border-teal-400 bg-white text-xs font-medium text-[#0D9488] cursor-pointer hover:bg-teal-50">
                  <ImagePlus size={16} />
                  Upload Previous Work Photos
                  <input
                    type="file"
                    accept="image/*"
                    multiple
                    onChange={handleImageSelect}
                    className="hidden"
                  />
                </label>

                {previousWorkImages.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-2">
                    {previousWorkImages.map((src, idx) => (
                      <div
                        key={idx}
                        className="relative w-16 h-16 rounded-lg overflow-hidden border border-slate-300"
                      >
                        <img
                          src={src}
                          alt={`Work ${idx + 1}`}
                          className="w-full h-full object-cover"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setPreviousWorkImages((prev) =>
                              prev.filter((_, i) => i !== idx)
                            )
                          }
                          className="absolute top-0.5 right-0.5 p-0.5 rounded bg-red-600 text-white"
                        >
                          <Trash2 size={10} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-2.5 rounded-xl bg-[#0D9488] hover:bg-[#0F766E] text-white font-semibold text-sm disabled:opacity-50"
          >
            {submitting
              ? 'Submitting...'
              : needsVerification
              ? 'Submit Approval Request'
              : 'Create Account'}
          </button>
        </form>

        <p className="mt-6 text-center text-sm text-slate-500">
          Already have an account?{' '}
          <Link href="/login" className="text-[#0D9488] font-medium hover:underline">
            Sign In
          </Link>
        </p>
      </div>
    </div>
  );
}

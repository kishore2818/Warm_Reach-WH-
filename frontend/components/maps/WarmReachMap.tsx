'use client';

import React, { useEffect, useRef } from 'react';
import {
  CollectionCenter,
  Shelter,
  ShelterRequirement,
} from '@warmreach/shared';

export interface MapDonorMarker {
  userId: string;
  name: string;
  operatingArea?: string;
  location: {
    lat: number;
    lng: number;
    address?: string;
    city?: string;
  };
}

export function WarmReachMap({
  centers = [],
  shelters = [],
  donors = [],
  requirements = [],
  height = '380px',
}: {
  centers?: CollectionCenter[];
  shelters: Shelter[];
  donors?: MapDonorMarker[];
  requirements?: ShelterRequirement[];
  height?: string;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<any>(null);
  const layerGroupRef = useRef<any>(null);
  const leafletRef = useRef<any>(null);
  const hasFittedRef = useRef(false);
  const dataRef = useRef({ centers, shelters, donors, requirements });
  dataRef.current = { centers, shelters, donors, requirements };

  const renderMarkers = () => {
    const L = leafletRef.current;
    const map = mapRef.current;
    const group = layerGroupRef.current;
    if (!L || !map || !group) return;

    const {
      centers: cList,
      shelters: sList,
      donors: dList,
      requirements: rList,
    } = dataRef.current;

    group.clearLayers();
    const bounds: [number, number][] = [];

    cList.forEach((c) => {
      bounds.push([c.location.lat, c.location.lng]);
      L.circleMarker([c.location.lat, c.location.lng], {
        radius: 8,
        color: '#1D4ED8',
        fillColor: '#1D4ED8',
        fillOpacity: 0.85,
      })
        .bindPopup(
          `<strong>Collection Center</strong><br/>${c.name}<br/>${c.location.city}`
        )
        .addTo(group);
    });

    dList.forEach((d) => {
      bounds.push([d.location.lat, d.location.lng]);
      L.circleMarker([d.location.lat, d.location.lng], {
        radius: 8,
        color: '#0D9488',
        fillColor: '#0D9488',
        fillOpacity: 0.9,
        weight: 2,
      })
        .bindPopup(
          `<div style="min-width:150px;"><strong>Donor</strong><br/>${d.name}<br/><span style="color:#475569;font-size:12px;">${d.location.address || ''}${d.location.city ? `, ${d.location.city}` : ''}</span></div>`
        )
        .addTo(group);
    });

    sList.forEach((s) => {
      bounds.push([s.location.lat, s.location.lng]);

      const openReqs = rList.filter(
        (r) =>
          r.shelterId === s.shelterId &&
          r.status !== 'FULFILLED' &&
          r.status !== 'CANCELLED' &&
          r.requestedQuantity - r.fulfilledQuantity > 0
      );

      const hasCritical = openReqs.some((r) => r.urgency === 'CRITICAL');
      const hasHigh = openReqs.some((r) => r.urgency === 'HIGH');
      const markerColor = hasCritical
        ? '#DC2626'
        : hasHigh
        ? '#EA580C'
        : '#7C3AED';

      const needsHtml =
        openReqs.length > 0
          ? `<div style="margin-top:6px;"><strong>Needs:</strong><ul style="margin:2px 0 0 14px;padding:0;">${openReqs
              .map((r) => {
                const rem = Math.max(0, r.requestedQuantity - r.fulfilledQuantity);
                return `<li>${r.category}: <b>${rem}</b> (${r.urgency})</li>`;
              })
              .join('')}</ul></div>`
          : `<div style="margin-top:4px;color:#15803D;">No pending shortages</div>`;

      L.circleMarker([s.location.lat, s.location.lng], {
        radius: hasCritical ? 11 : 9,
        color: markerColor,
        fillColor: markerColor,
        fillOpacity: 0.9,
        weight: 2,
      })
        .bindPopup(
          `<div style="min-width:180px;"><strong>${s.name}</strong><br/><span style="color:#475569;font-size:12px;">${s.location.address}, ${s.location.city}</span><br/><span style="font-size:12px;">Occupancy: ${s.currentOccupancy}/${s.capacity}</span>${needsHtml}</div>`
        )
        .addTo(group);
    });

    if (bounds.length > 1 && !hasFittedRef.current) {
      hasFittedRef.current = true;
      map.fitBounds(bounds, { padding: [30, 30], maxZoom: 11, animate: false });
    }
  };

  // 1. Initialize Leaflet map ONCE on mount
  useEffect(() => {
    let mounted = true;
    async function initMap() {
      if (!containerRef.current || mapRef.current) return;
      const L = (await import('leaflet')).default;
      if (!mounted || !containerRef.current) return;

      leafletRef.current = L;
      const map = L.map(containerRef.current, {
        zoomAnimation: false,
      }).setView([22.5937, 78.9629], 5);

      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; OpenStreetMap contributors',
      }).addTo(map);

      const group = L.layerGroup().addTo(map);
      mapRef.current = map;
      layerGroupRef.current = group;
      renderMarkers();
    }

    initMap();
    return () => {
      mounted = false;
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
        layerGroupRef.current = null;
        hasFittedRef.current = false;
      }
    };
  }, []);

  // 2. Update markers cleanly without destroying the map instance
  useEffect(() => {
    renderMarkers();
  }, [centers, shelters, donors, requirements]);

  return (
    <div
      ref={containerRef}
      style={{ height, width: '100%' }}
      className="rounded-2xl overflow-hidden border border-slate-200 z-10"
    />
  );
}

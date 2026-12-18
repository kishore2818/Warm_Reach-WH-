'use client';

import React, { useEffect, useRef } from 'react';

export function LocationPickerMap({
  lat,
  lng,
  onChange,
  readOnly = false,
  height = '200px',
  label,
}: {
  lat: number;
  lng: number;
  onChange?: (coords: { lat: number; lng: number }) => void;
  readOnly?: boolean;
  height?: string;
  label?: string;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<any>(null);
  const markerRef = useRef<any>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  useEffect(() => {
    let mounted = true;
    async function init() {
      if (!containerRef.current || mapRef.current) return;
      const L = (await import('leaflet')).default;
      if (!mounted || !containerRef.current) return;

      const map = L.map(containerRef.current, {
        zoomAnimation: false,
      }).setView([lat, lng], 12);
      mapRef.current = map;

      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; OpenStreetMap contributors',
      }).addTo(map);

      const marker = L.circleMarker([lat, lng], {
        radius: 9,
        color: '#0D9488',
        fillColor: '#0D9488',
        fillOpacity: 0.9,
        weight: 2,
      }).addTo(map);

      if (label) {
        marker.bindPopup(`<strong>${label}</strong>`).openPopup();
      }
      markerRef.current = marker;

      if (!readOnly) {
        map.on('click', (e: any) => {
          const nextLat = Math.round(e.latlng.lat * 10000) / 10000;
          const nextLng = Math.round(e.latlng.lng * 10000) / 10000;
          marker.setLatLng([nextLat, nextLng]);
          onChangeRef.current?.({ lat: nextLat, lng: nextLng });
        });
      }
    }
    init();
    return () => {
      mounted = false;
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
        markerRef.current = null;
      }
    };
  }, [readOnly, label]);

  useEffect(() => {
    if (markerRef.current && mapRef.current) {
      markerRef.current.setLatLng([lat, lng]);
      mapRef.current.setView([lat, lng], mapRef.current.getZoom(), {
        animate: false,
      });
    }
  }, [lat, lng]);

  return (
    <div
      ref={containerRef}
      style={{ height, width: '100%' }}
      className="rounded-xl overflow-hidden border border-slate-300 z-10"
    />
  );
}

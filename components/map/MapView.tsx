"use client";

import { useEffect, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { MapContainer, Marker, TileLayer, useMap, useMapEvents } from "react-leaflet";

export type LatLng = { lat: number; lng: number };

const pinIcon = L.divIcon({
  className: "",
  iconSize: [38, 48],
  iconAnchor: [19, 46],
  html: `<div style="position:relative;width:38px;height:48px;display:flex;flex-direction:column;align-items:center">
    <div style="width:36px;height:36px;border-radius:50% 50% 50% 0;background:linear-gradient(135deg,#f97316,#ea580c);transform:rotate(-45deg);box-shadow:0 10px 20px rgba(234,88,12,.38);border:3px solid #fff;display:flex;align-items:center;justify-content:center">
      <div style="width:11px;height:11px;border-radius:50%;background:#fff;transform:rotate(45deg)"></div>
    </div>
    <div style="margin-top:2px;width:12px;height:5px;border-radius:9999px;background:rgba(15,23,42,.22);filter:blur(1px)"></div>
  </div>`,
});

function ClickToPick({ onPick }: { onPick: (position: LatLng) => void }) {
  useMapEvents({
    click(event) {
      onPick({ lat: event.latlng.lat, lng: event.latlng.lng });
    },
  });
  return null;
}

function FlyTo({ position }: { position: LatLng }) {
  const map = useMap();
  useEffect(() => {
    map.flyTo([position.lat, position.lng], Math.max(map.getZoom(), 16), { duration: 0.75 });
  }, [map, position.lat, position.lng]);
  return null;
}

export default function MapView({
  position,
  onPick,
  height = 320,
}: {
  position: LatLng;
  onPick: (position: LatLng) => void;
  height?: number;
}) {
  const [useFallbackTiles, setUseFallbackTiles] = useState(false);

 const tileUrl = useFallbackTiles
  ? "https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}"
  : "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png";

const attribution = useFallbackTiles
  ? "Tiles &copy; Esri"
  : '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';
  return (
    <div className="relative overflow-hidden rounded-2xl border border-slate-200 shadow-sm">
      <MapContainer
        center={[position.lat, position.lng]}
        zoom={15}
        scrollWheelZoom
        style={{ height, width: "100%" }}
        className="isolate z-0"
      >
        <TileLayer
          attribution={attribution}
          url={tileUrl}
          eventHandlers={{
            tileerror: () => {
              if (!useFallbackTiles) setUseFallbackTiles(true);
            },
          }}
        />
        <ClickToPick onPick={onPick} />
        <FlyTo position={position} />
        <Marker
          position={[position.lat, position.lng]}
          icon={pinIcon}
          draggable
          eventHandlers={{
            dragend(event) {
              const { lat, lng } = (event.target as L.Marker).getLatLng();
              onPick({ lat, lng });
            },
          }}
        />
      </MapContainer>
    </div>
  );
}
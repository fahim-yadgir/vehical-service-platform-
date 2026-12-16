"use client";

import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { Loader2, LocateFixed, MapPin, Search, X } from "lucide-react";
import type { LatLng } from "./MapView";

const MapView = dynamic(() => import("./MapView"), {
  ssr: false,
  loading: () => (
    <div className="grid h-[320px] place-items-center rounded-2xl border border-slate-200 bg-slate-50 text-sm text-slate-400">
      Loading map...
    </div>
  ),
});

export type PickedLocation = LatLng & {
  address: string;
  city?: string;
  state?: string;
  pincode?: string;
};

type NominatimAddress = {
  city?: string;
  town?: string;
  village?: string;
  suburb?: string;
  state?: string;
  postcode?: string;
};

type SearchResult = {
  place_id: number;
  display_name: string;
  lat: string;
  lon: string;
  address?: NominatimAddress;
};

type ReverseGeocodeResponse = {
  display_name?: string;
  address?: NominatimAddress;
};

type PhotonFeature = {
  properties?: {
    name?: string;
    street?: string;
    district?: string;
    city?: string;
    state?: string;
    postcode?: string;
  };
};

const DEFAULT_CENTER: LatLng = { lat: 18.5204, lng: 73.8567 }; // Pune

function extractCity(addr?: NominatimAddress): string {
  if (!addr) return "";
  return addr.city || addr.town || addr.village || addr.suburb || "";
}

async function reverseGeocode({ lat, lng }: LatLng): Promise<PickedLocation> {
  try {
    const res = await fetch(
      `https://nominatim.openstreetmap.org/reverse?format=jsonv2&accept-language=en&lat=${lat}&lon=${lng}&addressdetails=1`
    );
    if (res.ok) {
      const data = (await res.json()) as ReverseGeocodeResponse;
      if (data.display_name) {
        const addressDetails = data.address || {};
        return {
          lat,
          lng,
          address: data.display_name,
          city: extractCity(addressDetails),
          state: addressDetails.state || "",
          pincode: addressDetails.postcode || "",
        };
      }
    }
  } catch {
    // Fallback below
  }

  try {
    const res = await fetch(`https://photon.komoot.io/reverse?lat=${lat}&lon=${lng}`);
    if (res.ok) {
      const data = (await res.json()) as { features?: PhotonFeature[] };
      const props = data.features?.[0]?.properties;
      if (props) {
        const parts = [props.name, props.street, props.district, props.city, props.state, props.postcode].filter(Boolean);
        return {
          lat,
          lng,
          address: parts.join(", ") || `${lat.toFixed(5)}, ${lng.toFixed(5)}`,
          city: props.city || props.district || "",
          state: props.state || "",
          pincode: props.postcode || "",
        };
      }
    }
  } catch {
    // Final coordinate fallback
  }

  return { lat, lng, address: `${lat.toFixed(5)}, ${lng.toFixed(5)}` };
}

export default function LocationPicker({
  value,
  onChange,
  height = 320,
}: {
  value: PickedLocation | null;
  onChange: (location: PickedLocation) => void;
  height?: number;
}) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [resolving, setResolving] = useState(false);
  const [locating, setLocating] = useState(false);
  const [message, setMessage] = useState("");
  const requestId = useRef(0);

  const onChangeRef = useRef(onChange);
  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  const position: LatLng = value ?? DEFAULT_CENTER;

  async function pick(next: LatLng, knownResult?: SearchResult) {
    const id = ++requestId.current;
    setMessage("");

    if (knownResult) {
      const addr = knownResult.address || {};
      setResolving(false);
      onChangeRef.current({
        ...next,
        address: knownResult.display_name,
        city: extractCity(addr),
        state: addr.state || "",
        pincode: addr.postcode || "",
      });
      return;
    }

    setResolving(true);
    onChangeRef.current({
      ...next,
      address: value?.address && value.address !== "Finding address..." ? value.address : "Finding address...",
    });

    const locationData = await reverseGeocode(next);
    if (id === requestId.current) {
      setResolving(false);
      onChangeRef.current(locationData);
    }
  }

  useEffect(() => {
    const text = query.trim();
    if (text.length < 3) {
      setResults([]);
      return;
    }
    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const res = await fetch(
          `https://nominatim.openstreetmap.org/search?format=jsonv2&accept-language=en&limit=5&countrycodes=in&addressdetails=1&q=${encodeURIComponent(text)}`
        );
        setResults(res.ok ? ((await res.json()) as SearchResult[]) : []);
      } catch {
        setResults([]);
      } finally {
        setSearching(false);
      }
    }, 450);
    return () => clearTimeout(timer);
  }, [query]);

  function useCurrentLocation() {
    if (!navigator.geolocation) {
      setMessage("Location is not supported on this device.");
      return;
    }
    setLocating(true);
    setMessage("");
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setLocating(false);
        pick({ lat: coords.latitude, lng: coords.longitude });
      },
      () => {
        setLocating(false);
        setMessage("Could not get your location. Allow location access or search below.");
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  }

  return (
    <div className="space-y-3">
      <div className="relative">
        <Search size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search area, street or landmark"
          className="input pl-10 pr-10"
        />
        {searching ? (
          <Loader2 size={16} className="absolute right-3.5 top-1/2 -translate-y-1/2 animate-spin text-slate-400" />
        ) : query ? (
          <button
            type="button"
            onClick={() => {
              setQuery("");
              setResults([]);
            }}
            aria-label="Clear search"
            className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            <X size={15} />
          </button>
        ) : null}

        {results.length > 0 && (
          <ul className="absolute inset-x-0 top-full z-20 mt-2 max-h-64 overflow-auto rounded-2xl border border-slate-200 bg-white p-1.5 shadow-xl">
            {results.map((result) => (
              <li key={result.place_id}>
                <button
                  type="button"
                  onClick={() => {
                    pick({ lat: Number(result.lat), lng: Number(result.lon) }, result);
                    setQuery("");
                    setResults([]);
                  }}
                  className="flex w-full items-start gap-2.5 rounded-xl px-3 py-2.5 text-left text-sm text-slate-700 transition hover:bg-orange-50"
                >
                  <MapPin size={16} className="mt-0.5 shrink-0 text-orange-500" />
                  <span>{result.display_name}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={useCurrentLocation}
          disabled={locating}
          className="inline-flex items-center gap-2 rounded-xl border border-orange-200 bg-orange-50/70 px-3 py-1.5 text-xs font-bold text-orange-700 transition hover:bg-orange-100 disabled:opacity-60"
        >
          {locating ? <Loader2 size={14} className="animate-spin" /> : <LocateFixed size={14} />}
          Use my current location
        </button>
        <span className="text-xs text-slate-400">Tap map or drag pin to adjust</span>
      </div>

      {message && <p className="text-xs font-medium text-rose-600">{message}</p>}

      <MapView position={position} onPick={(next) => pick(next)} height={height} />

      <div className="flex items-start justify-between gap-3 rounded-2xl border border-slate-200/80 bg-slate-50 p-3 text-sm">
        <div className="flex items-start gap-2.5">
          <MapPin size={18} className="mt-0.5 shrink-0 text-orange-500" />
          <p className={value ? "text-slate-700" : "text-slate-400"}>
            {value ? value.address : "Tap on the map or drag the pin to set your location"}
          </p>
        </div>
        {resolving && <Loader2 size={16} className="mt-0.5 shrink-0 animate-spin text-orange-500" />}
      </div>
    </div>
  );
}
'use client';

import React, { useState, useId } from 'react';
import {
  Coordinates,
  CampusLandmark,
  LocationDetails,
} from '../../lib/location/types';
import {
  searchLandmarks,
  getNearestLandmark,
  detectCampusZone,
} from '../../lib/location/abu-landmarks';
import { requestCurrentLocation } from '../../lib/location/geolocation';
import { InteractiveCampusMap } from './interactive-campus-map';
import { SavedPlace } from '../../lib/buyer/types';
import {
  MapPin,
  Crosshair,
  Search,
  Check,
  ChevronDown,
  ChevronUp,
  Bookmark,
  Loader2,
  Navigation,
} from 'lucide-react';

export interface LocationPickerProps {
  label: string;
  value: LocationDetails;
  onChange: (details: LocationDetails) => void;
  savedPlaces?: SavedPlace[];
  placeholder?: string;
  pinType?: 'pickup' | 'dropoff' | 'point';
  required?: boolean;
  className?: string;
  allowSavePlace?: boolean;
  onSavePlace?: (place: Omit<SavedPlace, 'id'>) => void;
}

export function LocationPicker({
  label,
  value,
  onChange,
  savedPlaces = [],
  placeholder = 'Select landmark or search campus location...',
  pinType = 'point',
  required = false,
  className = '',
}: LocationPickerProps) {
  const componentId = useId();
  const [searchQuery, setSearchQuery] = useState(value.landmark || '');
  const [isOpenDropdown, setIsOpenDropdown] = useState(false);
  const [showMap, setShowMap] = useState(false);
  const [geoLoading, setGeoLoading] = useState(false);
  const [geoFeedback, setGeoFeedback] = useState<string | null>(null);

  // Sync search input when value.landmark changes (adjust state during render, not in an effect).
  const [syncedLandmark, setSyncedLandmark] = useState(value.landmark);
  if (value.landmark !== syncedLandmark) {
    setSyncedLandmark(value.landmark);
    if (value.landmark) setSearchQuery(value.landmark);
  }

  const searchResults = searchLandmarks(searchQuery, value.zone);

  const handleSelectLandmark = (landmark: CampusLandmark) => {
    setSearchQuery(landmark.name);
    setIsOpenDropdown(false);
    onChange({
      ...value,
      landmark: landmark.name,
      zone: landmark.zone,
      coordinates: landmark.coordinates,
      address: value.address || `${landmark.name}, ${landmark.zone} Campus`,
    });
  };

  const handleMapCoordSelect = (coords: Coordinates, nearest: CampusLandmark) => {
    const zone = detectCampusZone(coords);
    onChange({
      ...value,
      coordinates: coords,
      zone,
      landmark: nearest.name,
      address: value.address || `${nearest.name}, ${zone} Campus`,
    });
  };

  const handleUseCurrentLocation = async () => {
    setGeoLoading(true);
    setGeoFeedback(null);

    try {
      const res = await requestCurrentLocation({ fallbackZone: value.zone || 'Samaru' });
      const nearest = getNearestLandmark(res.coordinates);

      onChange({
        ...value,
        coordinates: res.coordinates,
        zone: res.zone,
        landmark: nearest.name,
        address: value.address || `${nearest.name}, ${res.zone} Campus`,
      });

      if (res.isSimulatedFallback) {
        setGeoFeedback(
          'Location access was unavailable or denied. Using campus center as standard starting point.'
        );
      } else {
        setGeoFeedback(`Located near ${nearest.name} (±${res.accuracyMeters || 10}m)`);
      }
    } catch {
      setGeoFeedback('Could not read GPS location. You can pick directly on the campus map below.');
    } finally {
      setGeoLoading(false);
    }
  };

  const handleSelectSavedPlace = (place: SavedPlace) => {
    const matchedLandmark = place.landmark ? searchLandmarks(place.landmark)[0] : undefined;
    onChange({
      ...value,
      address: place.address,
      landmark: place.landmark || matchedLandmark?.name,
      zone: matchedLandmark?.zone || value.zone || 'Samaru',
      coordinates: matchedLandmark?.coordinates || value.coordinates,
      instructions: place.instructions || value.instructions,
    });
  };

  return (
    <div className={`space-y-3 ${className}`} data-testid={`location-picker-${pinType}`}>
      {/* Field Label and Map Toggle */}
      <div className="flex items-center justify-between">
        <label
          htmlFor={`${componentId}-search`}
          className="text-xs font-semibold uppercase tracking-wider text-slate-700 flex items-center gap-1.5"
        >
          <span
            className={`w-2 h-2 rounded-full ${
              pinType === 'pickup'
                ? 'bg-emerald-500'
                : pinType === 'dropoff'
                ? 'bg-blue-500'
                : 'bg-primary-600'
            }`}
          />
          {label} {required && <span className="text-red-500">*</span>}
        </label>

        <button
          type="button"
          onClick={() => setShowMap(!showMap)}
          className="text-xs font-medium text-emerald-700 hover:text-emerald-800 flex items-center gap-1 px-2 py-0.5 rounded-md hover:bg-emerald-50 transition-colors"
        >
          <MapPin className="w-3.5 h-3.5 text-emerald-600" />
          <span>{showMap ? 'Hide Map' : 'Select on Campus Map'}</span>
          {showMap ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
        </button>
      </div>

      {/* Quick Saved Places Chips if available */}
      {savedPlaces.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-medium text-slate-500 flex items-center gap-1 mr-1">
            <Bookmark className="w-3 h-3 text-slate-400" /> Saved:
          </span>
          {savedPlaces.map((place) => {
            const isSelected = value.address === place.address;
            return (
              <button
                key={place.id}
                type="button"
                onClick={() => handleSelectSavedPlace(place)}
                className={`text-xs px-2.5 py-1 rounded-full border transition-all ${
                  isSelected
                    ? 'border-emerald-600 bg-emerald-50 text-emerald-800 font-medium'
                    : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50'
                }`}
              >
                {place.label}
              </button>
            );
          })}
        </div>
      )}

      {/* Landmark Autocomplete Search Input */}
      <div className="relative">
        <div className="relative flex items-center">
          <Search className="w-4 h-4 absolute left-3 text-slate-400 pointer-events-none" />
          <input
            id={`${componentId}-search`}
            type="text"
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setIsOpenDropdown(true);
            }}
            onFocus={() => setIsOpenDropdown(true)}
            placeholder={placeholder}
            className="w-full pl-9 pr-24 py-2 text-sm bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 transition-all text-slate-900 placeholder:text-slate-400 shadow-sm"
          />

          {/* Current Location Trigger inside Input */}
          <button
            type="button"
            title="Use current device location"
            onClick={handleUseCurrentLocation}
            disabled={geoLoading}
            className="absolute right-2 px-2.5 py-1 rounded-lg text-xs font-medium text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200/60 flex items-center gap-1 transition-colors disabled:opacity-50"
          >
            {geoLoading ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-600" />
            ) : (
              <Crosshair className="w-3.5 h-3.5 text-emerald-600" />
            )}
            <span>GPS</span>
          </button>
        </div>

        {/* Autocomplete Dropdown */}
        {isOpenDropdown && (
          <>
            <div
              className="fixed inset-0 z-20"
              onClick={() => setIsOpenDropdown(false)}
            />
            <div className="absolute top-full left-0 right-0 mt-1 z-30 max-h-56 overflow-y-auto bg-white rounded-xl border border-slate-200 shadow-xl divide-y divide-slate-100">
              {searchResults.length > 0 ? (
                searchResults.map((lm) => {
                  const isMatch = value.landmark === lm.name;
                  return (
                    <button
                      key={lm.id}
                      type="button"
                      onClick={() => handleSelectLandmark(lm)}
                      className="w-full text-left px-3.5 py-2.5 hover:bg-slate-50 flex items-center justify-between text-xs transition-colors"
                    >
                      <div className="flex flex-col">
                        <span className="font-semibold text-slate-800">{lm.name}</span>
                        <span className="text-[11px] text-slate-500">
                          {lm.area} • {lm.zone} Campus
                        </span>
                      </div>
                      {isMatch && <Check className="w-4 h-4 text-emerald-600" />}
                    </button>
                  );
                })
              ) : (
                <div className="p-3 text-xs text-slate-500 text-center">
                  No registered campus landmarks found for “{searchQuery}”. You can select your location on the map or enter details below.
                </div>
              )}
            </div>
          </>
        )}
      </div>

      {/* Geolocation Feedback Message */}
      {geoFeedback && (
        <div className="flex items-start gap-1.5 p-2 rounded-lg bg-emerald-50/70 border border-emerald-200 text-xs text-emerald-800">
          <Navigation className="w-3.5 h-3.5 text-emerald-600 mt-0.5 shrink-0" />
          <span>{geoFeedback}</span>
        </div>
      )}

      {/* Interactive Map View */}
      {showMap && (
        <div className="rounded-2xl border border-slate-200 overflow-hidden bg-slate-900 p-1 shadow-md">
          <InteractiveCampusMap
            zone={value.zone || 'Samaru'}
            interactiveMode={pinType}
            pickupCoords={pinType === 'pickup' ? value.coordinates : undefined}
            dropoffCoords={pinType === 'dropoff' ? value.coordinates : undefined}
            activeRunnerCoords={pinType === 'point' ? value.coordinates : undefined}
            onSelectCoordinates={handleMapCoordSelect}
            heightClass="h-[280px] sm:h-[320px]"
          />
          <div className="p-2 bg-slate-800/90 text-[11px] text-slate-300 flex items-center justify-between">
            <span>
              {value.coordinates
                ? `Pin: ${value.coordinates.lat.toFixed(4)}, ${value.coordinates.lng.toFixed(4)}`
                : 'Click or tap any point to drop pin'}
            </span>
            {value.landmark && (
              <span className="font-medium text-emerald-400">Near {value.landmark}</span>
            )}
          </div>
        </div>
      )}

      {/* Specific Room / Block / Building Address Input */}
      <div>
        <label
          htmlFor={`${componentId}-address`}
          className="block text-[11px] font-medium text-slate-600 mb-1"
        >
          Room, Hostel Block or Building Details
        </label>
        <input
          id={`${componentId}-address`}
          type="text"
          value={value.address}
          onChange={(e) => onChange({ ...value, address: e.target.value })}
          placeholder="e.g. Block C, Room 14, Suleiman Hall"
          className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 transition-all text-slate-900 placeholder:text-slate-400 shadow-sm"
        />
      </div>

      {/* Optional Delivery Instructions */}
      <div>
        <label
          htmlFor={`${componentId}-instructions`}
          className="block text-[11px] font-medium text-slate-600 mb-1"
        >
          Delivery Instructions for Runner (Optional)
        </label>
        <input
          id={`${componentId}-instructions`}
          type="text"
          value={value.instructions || ''}
          onChange={(e) => onChange({ ...value, instructions: e.target.value })}
          placeholder="e.g. Call my phone when you arrive at the security gate"
          className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 transition-all text-slate-900 placeholder:text-slate-400 shadow-sm"
        />
      </div>
    </div>
  );
}

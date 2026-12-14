import { useMemo, useState } from 'react';
import {
  Compass,
  MapPin,
  Minus,
  Navigation,
  Plus,
  RotateCcw,
  Route,
  Search,
} from 'lucide-react';
import { CAMPUS_PLACES } from '../../data/campusPlacesData';
import type { CampusPlace, PlaceCategoryId } from '../../types/navigation';
import { CampusPhotoFrame } from '../ui/CampusPhotoFrame';
import { Container } from '../ui/Container';
import { SectionHeader } from '../ui/SectionHeader';

interface CampusMapSectionProps {
  activeCategory: PlaceCategoryId;
  onCategoryChange: (category: PlaceCategoryId) => void;
  selectedPlaceId: string;
  onSelectPlace: (placeId: string) => void;
  searchQuery: string;
  onSearchQueryChange: (query: string) => void;
}

const CATEGORY_TABS: ReadonlyArray<{ id: PlaceCategoryId; label: string }> = [
  { id: 'all', label: 'All Places' },
  { id: 'academic', label: 'Faculties & Study' },
  { id: 'administrative', label: 'Administration' },
  { id: 'services', label: 'Services' },
  { id: 'student-life', label: 'Student Life' },
];

function getCategoryPinColor(category: CampusPlace['category']): string {
  switch (category) {
    case 'academic':
      return '#205A3E';
    case 'administrative':
      return '#39865F';
    case 'services':
      return '#2E6F4E';
    case 'student-life':
      return '#43554D';
  }
}

export function CampusMapSection({
  activeCategory,
  onCategoryChange,
  selectedPlaceId,
  onSelectPlace,
  searchQuery,
  onSearchQueryChange,
}: CampusMapSectionProps) {
  const [showWalkingRoute, setShowWalkingRoute] = useState(true);
  const [zoomLevel, setZoomLevel] = useState<number>(1);

  const filteredPlaces = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return CAMPUS_PLACES.filter((place) => {
      const matchesCategory = activeCategory === 'all' || place.category === activeCategory;
      if (!matchesCategory) {
        return false;
      }
      if (!query) {
        return true;
      }
      return (
        place.name.toLowerCase().includes(query) ||
        place.shortLabel.toLowerCase().includes(query) ||
        place.campusArea.toLowerCase().includes(query) ||
        place.categoryLabel.toLowerCase().includes(query)
      );
    });
  }, [activeCategory, searchQuery]);

  const selectedPlace = useMemo(() => {
    const found = CAMPUS_PLACES.find((item) => item.id === selectedPlaceId);
    return found ?? CAMPUS_PLACES[1];
  }, [selectedPlaceId]);

  const routePointsString = useMemo(() => {
    if (!selectedPlace.routeFromGate.length) {
      return '';
    }
    return selectedPlace.routeFromGate.map(([x, y]) => `${x},${y}`).join(' ');
  }, [selectedPlace]);

  const handleZoomIn = () => {
    setZoomLevel((prev) => Math.min(1.35, Number((prev + 0.15).toFixed(2))));
  };

  const handleZoomOut = () => {
    setZoomLevel((prev) => Math.max(0.85, Number((prev - 0.15).toFixed(2))));
  };

  const handleResetView = () => {
    setZoomLevel(1);
    onSearchQueryChange('');
    onCategoryChange('all');
    onSelectPlace('senate-admin');
    setShowWalkingRoute(true);
  };

  return (
    <section
      id="campus-map"
      className="border-t border-[#DCE5DF] bg-[#F3F7F4] py-14 sm:py-18 lg:py-20"
    >
      <Container>
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <SectionHeader
            kicker="Interactive Campus Map"
            title="Explore Toru-Orua Landmarks and Walking Routes"
            description="Select any building pin or filter by category to view entrance guidance, approximate walking distance from the Main Gate, and campus area context."
          />

          <p className="text-xs text-[#61736B] lg:text-right">
            Interactive campus layout · Tap any marker to inspect
          </p>
        </div>

        {/* Search & Category Filter Bar */}
        <div className="mt-7 flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="relative w-full lg:max-w-sm">
            <label htmlFor="map-place-search" className="sr-only">
              Search campus locations
            </label>
            <Search
              className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#61736B]"
              aria-hidden="true"
            />
            <input
              id="map-place-search"
              type="search"
              value={searchQuery}
              onChange={(event) => onSearchQueryChange(event.target.value)}
              placeholder="Search buildings, faculties, or areas..."
              className="min-h-[44px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] bg-white pl-10 pr-4 text-sm text-[#17231E] placeholder:text-[#61736B] focus:border-[#205A3E] focus:outline-none"
            />
          </div>

          <div
            role="tablist"
            aria-label="Filter campus places by category"
            className="flex flex-wrap items-center gap-1.5 rounded-[var(--radius-control)] border border-[#DCE5DF] bg-white p-1"
          >
            {CATEGORY_TABS.map((tab) => {
              const isActive = activeCategory === tab.id;
              return (
                <button
                  key={tab.id}
                  role="tab"
                  type="button"
                  aria-selected={isActive}
                  onClick={() => onCategoryChange(tab.id)}
                  className={`min-h-[38px] rounded-md px-3.5 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors duration-150 cursor-pointer ${
                    isActive
                      ? 'bg-[#205A3E] text-white'
                      : 'text-[#43554D] hover:bg-[#F3F7F4] hover:text-[#17231E]'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Map Canvas + Place Details Grid */}
        <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-stretch">
          {/* Interactive Map Viewport */}
          <div className="lg:col-span-8 flex flex-col overflow-hidden rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white shadow-[var(--shadow-card)]">
            {/* Map Controls Header */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#DCE5DF] bg-white px-4 py-3">
              <div className="flex items-center gap-2 text-xs text-[#43554D]">
                <Compass className="h-4 w-4 text-[#39865F]" aria-hidden="true" />
                <span className="font-semibold text-[#17231E]">Campus Map Overview</span>
                <span aria-hidden="true" className="text-[#C3D2C8]">
                  ·
                </span>
                <span className="truncate font-medium text-[#205A3E]">
                  {selectedPlace.shortLabel}
                </span>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowWalkingRoute((prev) => !prev)}
                  aria-pressed={showWalkingRoute}
                  className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors duration-150 cursor-pointer ${
                    showWalkingRoute
                      ? 'border-[#ED2637]/30 bg-[#FDECEE] text-[#ED2637]'
                      : 'border-[#DCE5DF] bg-white text-[#43554D] hover:bg-[#F3F7F4]'
                  }`}
                >
                  <Route className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{showWalkingRoute ? 'Walking Route On' : 'Show Route'}</span>
                </button>

                <div className="inline-flex items-center overflow-hidden rounded-md border border-[#DCE5DF] bg-white">
                  <button
                    type="button"
                    onClick={handleZoomOut}
                    aria-label="Zoom out campus map"
                    className="inline-flex h-9 w-9 items-center justify-center text-[#17231E] hover:bg-[#F3F7F4] border-r border-[#DCE5DF] cursor-pointer"
                  >
                    <Minus className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={handleZoomIn}
                    aria-label="Zoom in campus map"
                    className="inline-flex h-9 w-9 items-center justify-center text-[#17231E] hover:bg-[#F3F7F4] border-r border-[#DCE5DF] cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={handleResetView}
                    aria-label="Reset campus map view"
                    className="inline-flex h-9 w-9 items-center justify-center text-[#17231E] hover:bg-[#F3F7F4] cursor-pointer"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>

            {/* SVG Campus Cartography */}
            <div className="relative flex-1 overflow-hidden bg-[#F3F7F4] min-h-[340px] sm:min-h-[450px]">
              <svg
                viewBox="0 0 800 500"
                role="img"
                aria-label="Interactive campus overview map of the University of Africa, Toru-Orua"
                className="h-full w-full select-none"
                style={{
                  transform: `scale(${zoomLevel})`,
                  transformOrigin: 'center center',
                  transition: 'transform 180ms cubic-bezier(0.16, 1, 0.3, 1)',
                }}
              >
                <defs>
                  <pattern
                    id="campus-subtle-grid"
                    width="48"
                    height="48"
                    patternUnits="userSpaceOnUse"
                  >
                    <path
                      d="M 48 0 L 0 0 0 48"
                      fill="none"
                      stroke="#DCE5DF"
                      strokeWidth="0.7"
                    />
                  </pattern>
                </defs>

                {/* Base Campus Grounds */}
                <rect width="800" height="500" fill="#F3F7F4" />
                <rect width="800" height="500" fill="url(#campus-subtle-grid)" />

                {/* Natural Green Belt */}
                <path
                  d="M 0 68 Q 200 32 420 56 T 800 40 L 800 0 L 0 0 Z"
                  fill="#E3EFE7"
                />
                <path
                  d="M 520 500 Q 650 430 800 410 L 800 500 Z"
                  fill="#E8F2EC"
                />

                {/* Campus Zone Watermark-Free Quiet Labels */}
                <text
                  x="175"
                  y="112"
                  fill="#61736B"
                  fontSize="10.5"
                  fontFamily="Inter, sans-serif"
                  fontWeight="500"
                >
                  North-West Academic Area
                </text>
                <text
                  x="430"
                  y="98"
                  fill="#61736B"
                  fontSize="10.5"
                  fontFamily="Inter, sans-serif"
                  fontWeight="500"
                >
                  Central-East Campus
                </text>
                <text
                  x="68"
                  y="210"
                  fill="#61736B"
                  fontSize="10.5"
                  fontFamily="Inter, sans-serif"
                  fontWeight="500"
                >
                  West Campus Road
                </text>

                {/* Campus Roads and Pedestrian Walkways */}
                <g fill="none" strokeLinecap="round" strokeLinejoin="round">
                  <path
                    d="M 65 452 L 132 396 L 212 342 L 295 298 L 410 238 L 470 204 L 554 138"
                    stroke="#FFFFFF"
                    strokeWidth="15"
                  />
                  <path
                    d="M 65 452 L 132 396 L 212 342 L 295 298 L 410 238 L 470 204 L 554 138"
                    stroke="#C3D2C8"
                    strokeWidth="1.25"
                  />

                  <path
                    d="M 132 396 L 148 315 L 162 244 L 256 158"
                    stroke="#FFFFFF"
                    strokeWidth="11"
                  />
                  <path
                    d="M 212 342 L 230 250 L 256 158 L 470 204"
                    stroke="#FFFFFF"
                    strokeWidth="10"
                  />
                  <path
                    d="M 295 298 L 470 290 L 598 274 L 668 172"
                    stroke="#FFFFFF"
                    strokeWidth="11"
                  />
                  <path
                    d="M 132 396 L 148 315 L 162 244 L 256 158 M 212 342 L 230 250 L 256 158 L 470 204 M 295 298 L 470 290 L 598 274 L 668 172"
                    stroke="#C3D2C8"
                    strokeWidth="1"
                  />
                </g>

                {/* Building Footprints */}
                {CAMPUS_PLACES.map((place) => {
                  const isFilteredIn = filteredPlaces.some((f) => f.id === place.id);
                  const isSelected = selectedPlace.id === place.id;
                  return (
                    <g key={`footprint-${place.id}`} opacity={isFilteredIn ? 1 : 0.3}>
                      <rect
                        x={place.mapPoint.x - 24}
                        y={place.mapPoint.y - 16}
                        width="48"
                        height="32"
                        rx="6"
                        fill={isSelected ? '#FFFFFF' : '#FAFDFB'}
                        stroke={isSelected ? '#205A3E' : '#C3D2C8'}
                        strokeWidth={isSelected ? '2' : '1.2'}
                      />
                    </g>
                  );
                })}

                {/* Highlighted Pedestrian Route */}
                {showWalkingRoute &&
                selectedPlace.id !== 'main-gate' &&
                routePointsString ? (
                  <g>
                    <polyline
                      points={routePointsString}
                      fill="none"
                      stroke="#39865F"
                      strokeWidth="4.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeDasharray="8 6"
                    />
                  </g>
                ) : null}

                {/* Interactive Place Pins */}
                {CAMPUS_PLACES.map((place) => {
                  const isFilteredIn = filteredPlaces.some((f) => f.id === place.id);
                  const isSelected = selectedPlace.id === place.id;
                  const pinColor = getCategoryPinColor(place.category);

                  return (
                    <g
                      key={place.id}
                      transform={`translate(${place.mapPoint.x}, ${place.mapPoint.y})`}
                      onClick={() => onSelectPlace(place.id)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault();
                          onSelectPlace(place.id);
                        }
                      }}
                      role="button"
                      tabIndex={0}
                      aria-label={`Select ${place.name}`}
                      className="cursor-pointer focus:outline-none"
                      opacity={isFilteredIn ? 1 : 0.32}
                    >
                      {isSelected ? (
                        <circle
                          r="17"
                          fill="#ED2637"
                          fillOpacity="0.18"
                          stroke="#ED2637"
                          strokeWidth="1.5"
                        />
                      ) : null}
                      <circle
                        r={isSelected ? 9 : 7.5}
                        fill={isSelected ? '#ED2637' : pinColor}
                        stroke="#FFFFFF"
                        strokeWidth="2.5"
                      />

                      {/* Clean Label Tag */}
                      <g transform="translate(0, 22)">
                        <rect
                          x="-48"
                          y="0"
                          width="96"
                          height="19"
                          rx="4"
                          fill={isSelected ? '#205A3E' : '#FFFFFF'}
                          stroke={isSelected ? '#205A3E' : '#DCE5DF'}
                          strokeWidth="1"
                        />
                        <text
                          x="0"
                          y="12.5"
                          textAnchor="middle"
                          fontSize="9.5"
                          fontWeight="600"
                          fontFamily="Inter, sans-serif"
                          fill={isSelected ? '#FFFFFF' : '#17231E'}
                        >
                          {place.shortLabel}
                        </text>
                      </g>
                    </g>
                  );
                })}

                {/* Map Scale */}
                <g transform="translate(716, 444)">
                  <rect
                    x="-28"
                    y="-18"
                    width="88"
                    height="36"
                    rx="6"
                    fill="#FFFFFF"
                    fillOpacity="0.94"
                    stroke="#DCE5DF"
                  />
                  <line x1="-16" y1="6" x2="44" y2="6" stroke="#17231E" strokeWidth="1.5" />
                  <line x1="-16" y1="2" x2="-16" y2="10" stroke="#17231E" strokeWidth="1.5" />
                  <line x1="14" y1="3" x2="14" y2="9" stroke="#17231E" strokeWidth="1" />
                  <line x1="44" y1="2" x2="44" y2="10" stroke="#17231E" strokeWidth="1.5" />
                  <text
                    x="14"
                    y="-4"
                    textAnchor="middle"
                    fontSize="9"
                    fontFamily="Inter, sans-serif"
                    fill="#43554D"
                  >
                    0 — 200 m
                  </text>
                </g>

                {/* North Compass Rose (Deep Green + Selective Red Pointer) */}
                <g transform="translate(46, 456)">
                  <circle r="15" fill="#FFFFFF" stroke="#C3D2C8" strokeWidth="1" />
                  <polygon points="0,-10 3.5,2 0,0 -3.5,2" fill="#ED2637" />
                  <polygon points="0,10 3.5,-2 0,0 -3.5,-2" fill="#205A3E" />
                  <text
                    x="0"
                    y="-19"
                    textAnchor="middle"
                    fontSize="9"
                    fontWeight="600"
                    fontFamily="Inter, sans-serif"
                    fill="#17231E"
                  >
                    N
                  </text>
                </g>
              </svg>
            </div>

            {/* Quiet Map Footer */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#DCE5DF] bg-white px-4 py-2.5 text-xs text-[#61736B]">
              <span>
                Approximate layout preview for Toru-Orua campus orientation.
              </span>
              <span className="tabular-nums text-[#43554D]">
                Showing {filteredPlaces.length} of {CAMPUS_PLACES.length} places
              </span>
            </div>
          </div>

          {/* Right Place Inspector & Quick List */}
          <div className="lg:col-span-4 flex flex-col gap-4">
            <div className="rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white p-5 shadow-[var(--shadow-card)]">
              <CampusPhotoFrame
                photoKey={selectedPlace.photoKey}
                aspectClassName="aspect-[16/9]"
              />

              <div className="mt-4 flex items-center gap-2 text-xs font-medium text-[#39865F]">
                <span>{selectedPlace.categoryLabel}</span>
                <span aria-hidden="true" className="text-[#C3D2C8]">
                  ·
                </span>
                <span className="text-[#61736B]">{selectedPlace.campusArea}</span>
              </div>

              <h3 className="mt-1.5 text-xl font-bold text-[#17231E]">
                {selectedPlace.name}
              </h3>

              <p className="mt-2 text-sm text-[#43554D] leading-relaxed">
                {selectedPlace.description}
              </p>

              <dl className="mt-4 space-y-3 border-t border-[#DCE5DF] pt-4 text-sm">
                <div>
                  <dt className="text-xs font-medium text-[#61736B]">Where to enter</dt>
                  <dd className="mt-0.5 text-sm text-[#17231E]">
                    {selectedPlace.entranceNote}
                  </dd>
                </div>

                <div>
                  <dt className="text-xs font-medium text-[#61736B]">
                    Walking estimate from Main Gate
                  </dt>
                  <dd className="mt-0.5 flex items-center gap-1.5 text-sm font-semibold tabular-nums text-[#205A3E]">
                    <Navigation className="h-3.5 w-3.5 text-[#ED2637]" aria-hidden="true" />
                    {selectedPlace.walkDistanceMeters === 0
                      ? 'Starting landmark'
                      : `About ${selectedPlace.walkMinutes} min walk · ${selectedPlace.walkDistanceMeters} m`}
                  </dd>
                </div>
              </dl>
            </div>

            {/* Compact Place Switcher */}
            <div className="flex-1 rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white p-4 shadow-[var(--shadow-card)]">
              <p className="px-2 pb-2 text-xs font-semibold text-[#61736B]">
                Campus Places
              </p>

              {filteredPlaces.length === 0 ? (
                <div className="px-2 py-6 text-center text-sm text-[#61736B]">
                  No campus places match &ldquo;{searchQuery}&rdquo;.
                  <button
                    type="button"
                    onClick={handleResetView}
                    className="mt-2 block mx-auto text-xs font-semibold text-[#205A3E] underline underline-offset-4 cursor-pointer"
                  >
                    Show all places
                  </button>
                </div>
              ) : (
                <ul className="max-h-[210px] space-y-1 overflow-y-auto pr-1">
                  {filteredPlaces.map((place) => {
                    const isSelected = place.id === selectedPlace.id;
                    return (
                      <li key={place.id}>
                        <button
                          type="button"
                          onClick={() => onSelectPlace(place.id)}
                          className={`flex w-full min-h-[44px] items-center justify-between gap-3 rounded-[var(--radius-control)] px-3 py-2 text-left text-sm transition-colors duration-150 cursor-pointer ${
                            isSelected
                              ? 'bg-[#205A3E] text-white'
                              : 'text-[#17231E] hover:bg-[#F3F7F4]'
                          }`}
                        >
                          <span className="inline-flex items-center gap-2 min-w-0">
                            <MapPin
                              className={`h-3.5 w-3.5 shrink-0 ${
                                isSelected ? 'text-[#ED2637]' : 'text-[#39865F]'
                              }`}
                              aria-hidden="true"
                            />
                            <span className="truncate font-medium">{place.shortLabel}</span>
                          </span>
                          <span
                            className={`text-xs tabular-nums shrink-0 ${
                              isSelected ? 'text-[#E6EFE9]' : 'text-[#61736B]'
                            }`}
                          >
                            {place.walkMinutes === 0 ? 'Gate' : `${place.walkMinutes} min`}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </div>
        </div>
      </Container>
    </section>
  );
}

import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowRight, Compass, MapPin, Search } from 'lucide-react';
import { Footer } from '../../components/layout/Footer';
import { Header } from '../../components/layout/Header';
import { CampusMapProviderCanvas } from '../../components/map/CampusMapProviderCanvas';
import type { MapMarkerItem } from '../../components/map/LeafletMapCanvas';
import { Container } from '../../components/ui/Container';
import {
  fetchPublicDirectory,
  type PublicDirectoryBundle,
  type PublicLocationRecord,
} from '../../lib/services/campusDataService';

export function PublicMapPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialSlug = searchParams.get('location') ?? '';

  const [bundle, setBundle] = useState<PublicDirectoryBundle | null>(null);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [selectedId, setSelectedId] = useState<string>('');

  useEffect(() => {
    let active = true;
    void fetchPublicDirectory().then((res) => {
      if (!active) return;
      setBundle(res);
      setLoading(false);

      if (initialSlug) {
        const matched = res.locations.find((l) => l.slug === initialSlug);
        if (matched) {
          setSelectedId(matched.id);
          return;
        }
      }
      if (res.locations.length > 0) {
        setSelectedId(res.locations[0].id);
      }
    });
    return () => {
      active = false;
    };
  }, [initialSlug]);

  const filteredLocations = useMemo(() => {
    if (!bundle) return [];
    const q = query.trim().toLowerCase();
    return bundle.locations.filter((loc) => {
      const matchesCat = categoryFilter === 'all' || loc.category_id === categoryFilter;
      if (!matchesCat) return false;
      if (!q) return true;
      return (
        loc.name.toLowerCase().includes(q) ||
        loc.category_name.toLowerCase().includes(q) ||
        (loc.faculty_name?.toLowerCase().includes(q) ?? false) ||
        loc.alt_names.some((alt) => alt.toLowerCase().includes(q))
      );
    });
  }, [bundle, query, categoryFilter]);

  const selectedLocation: PublicLocationRecord | null = useMemo(() => {
    if (!bundle) return null;
    return (
      bundle.locations.find((l) => l.id === selectedId) ??
      filteredLocations[0] ??
      null
    );
  }, [bundle, selectedId, filteredLocations]);

  const markers: MapMarkerItem[] = useMemo(() => {
    return filteredLocations
      .filter((loc) => loc.latitude !== null && loc.longitude !== null)
      .map((loc) => ({
        id: loc.id,
        name: loc.name,
        subtitle: loc.category_name,
        latitude: loc.latitude as number,
        longitude: loc.longitude as number,
        isSelected: selectedLocation?.id === loc.id,
      }));
  }, [filteredLocations, selectedLocation]);

  const verifiedCenter = useMemo(() => {
    if (
      bundle?.campus?.center_lat !== null &&
      bundle?.campus?.center_lat !== undefined &&
      bundle?.campus?.center_lng !== null &&
      bundle?.campus?.center_lng !== undefined
    ) {
      return {
        lat: bundle.campus.center_lat,
        lng: bundle.campus.center_lng,
      };
    }
    if (
      bundle?.settings?.verified_map_center_lat !== null &&
      bundle?.settings?.verified_map_center_lat !== undefined &&
      bundle?.settings?.verified_map_center_lng !== null &&
      bundle?.settings?.verified_map_center_lng !== undefined
    ) {
      return {
        lat: bundle.settings.verified_map_center_lat,
        lng: bundle.settings.verified_map_center_lng,
      };
    }
    return null;
  }, [bundle]);

  const handleSelectLocation = (locId: string) => {
    setSelectedId(locId);
    const loc = bundle?.locations.find((l) => l.id === locId);
    if (loc) {
      setSearchParams({ location: loc.slug }, { replace: true });
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F3F7F4] text-[#17231E]">
      <Header />

      <main className="flex-1 py-8 sm:py-10">
        <Container>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="text-sm font-semibold text-[#39865F]">
                University of Africa, Toru-Orua
              </p>
              <h1 className="mt-1 text-2xl sm:text-3xl font-bold text-[#17231E]">
                Interactive Campus Map
              </h1>
            </div>

            <Link
              to="/explore"
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#205A3E] hover:underline underline-offset-4"
            >
              <span>Open Directory View</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>

          {!loading && bundle && !bundle.configured ? (
            <div className="mt-6 rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white p-6">
              <div className="flex items-start gap-3">
                <Compass className="mt-0.5 h-5 w-5 text-[#39865F] shrink-0" aria-hidden="true" />
                <div>
                  <h2 className="text-base font-bold text-[#17231E]">
                    Live campus database connection pending
                  </h2>
                  <p className="mt-1 text-sm text-[#43554D] leading-relaxed">
                    Configure <code className="text-xs bg-[#F3F7F4] px-1.5 py-0.5 rounded">VITE_SUPABASE_URL</code> and{' '}
                    <code className="text-xs bg-[#F3F7F4] px-1.5 py-0.5 rounded">VITE_SUPABASE_PUBLISHABLE_KEY</code>{' '}
                    to display verified campus locations from Supabase. Meanwhile, the regional
                    OpenStreetMap canvas below remains available.
                  </p>
                </div>
              </div>
            </div>
          ) : null}

          {bundle?.error ? (
            <div className="mt-6 rounded-[var(--radius-card)] border border-[#ED2637]/30 bg-[#FDECEE] p-4 text-sm text-[#ED2637]">
              Could not load campus locations: {bundle.error}
            </div>
          ) : null}

          {/* Search & Category Filter */}
          <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center">
            <div className="relative flex-1">
              <label htmlFor="public-map-search" className="sr-only">
                Search published campus places
              </label>
              <Search
                className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#61736B]"
                aria-hidden="true"
              />
              <input
                id="public-map-search"
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search verified buildings, faculties, or offices..."
                className="min-h-[44px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] bg-white pl-10 pr-4 text-sm text-[#17231E] focus:border-[#205A3E] focus:outline-none"
              />
            </div>

            <div className="sm:w-64">
              <label htmlFor="public-map-category" className="sr-only">
                Filter by category
              </label>
              <select
                id="public-map-category"
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="min-h-[44px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] bg-white px-3 text-sm text-[#17231E] focus:border-[#205A3E] focus:outline-none"
              >
                <option value="all">All Categories</option>
                {(bundle?.categories ?? []).map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Map + Sidebar */}
          <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="lg:col-span-8">
              <CampusMapProviderCanvas
                verifiedCenter={verifiedCenter}
                defaultZoom={bundle?.settings?.default_zoom ?? 16}
                markers={markers}
                onSelectMarker={handleSelectLocation}
                enabledProviders={bundle?.settings?.enabled_map_providers ?? ['leaflet_osm']}
                heightClassName="h-[420px] sm:h-[520px]"
              />
            </div>

            <div className="lg:col-span-4 flex flex-col gap-4">
              {/* Selected Location Card */}
              <div className="rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white p-5 shadow-[var(--shadow-card)]">
                {loading ? (
                  <p className="text-sm text-[#61736B]">Loading campus places...</p>
                ) : selectedLocation ? (
                  <div>
                    {selectedLocation.primary_photo_url ? (
                      <img
                        src={selectedLocation.primary_photo_url}
                        alt={selectedLocation.primary_photo_alt ?? selectedLocation.name}
                        className="mb-4 aspect-[16/9] w-full rounded-lg object-cover"
                      />
                    ) : null}

                    <p className="text-xs font-semibold text-[#39865F]">
                      {selectedLocation.category_name}
                    </p>
                    <h2 className="mt-1 text-xl font-bold text-[#17231E]">
                      {selectedLocation.name}
                    </h2>
                    {selectedLocation.parent_location_name ? (
                      <p className="mt-1 text-xs text-[#43554D]">
                        Located inside {selectedLocation.parent_location_name}
                        {selectedLocation.floor_info ? ` · ${selectedLocation.floor_info}` : ''}
                        {selectedLocation.room_number
                          ? ` · Room ${selectedLocation.room_number}`
                          : ''}
                      </p>
                    ) : null}

                    {selectedLocation.description ? (
                      <p className="mt-3 text-sm text-[#43554D] leading-relaxed">
                        {selectedLocation.description}
                      </p>
                    ) : null}

                    {selectedLocation.entrance_instructions ? (
                      <div className="mt-4 border-t border-[#DCE5DF] pt-3">
                        <p className="text-xs font-medium text-[#61736B]">Where to enter</p>
                        <p className="mt-0.5 text-sm text-[#17231E]">
                          {selectedLocation.entrance_instructions}
                        </p>
                      </div>
                    ) : null}

                    <div className="mt-5">
                      <Link
                        to={`/location/${selectedLocation.slug}`}
                        className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-[var(--radius-control)] bg-[#205A3E] px-4 py-2 text-sm font-medium text-white hover:bg-[#184730]"
                      >
                        <span>View Full Place Details</span>
                        <ArrowRight className="h-4 w-4" aria-hidden="true" />
                      </Link>
                    </div>
                  </div>
                ) : (
                  <div>
                    <h2 className="text-base font-bold text-[#17231E]">
                      No published locations yet
                    </h2>
                    <p className="mt-1.5 text-sm text-[#43554D] leading-relaxed">
                      Once campus administrators verify and publish locations in the portal,
                      they will appear as interactive markers here.
                    </p>
                  </div>
                )}
              </div>

              {/* Published Locations List */}
              <div className="flex-1 rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white p-4 shadow-[var(--shadow-card)]">
                <p className="px-2 pb-2 text-xs font-semibold text-[#61736B]">
                  Published Locations ({filteredLocations.length})
                </p>

                {filteredLocations.length === 0 ? (
                  <p className="px-2 py-4 text-sm text-[#61736B]">
                    No verified campus locations match your current filter.
                  </p>
                ) : (
                  <ul className="max-h-[240px] space-y-1 overflow-y-auto pr-1">
                    {filteredLocations.map((loc) => {
                      const active = selectedLocation?.id === loc.id;
                      return (
                        <li key={loc.id}>
                          <button
                            type="button"
                            onClick={() => handleSelectLocation(loc.id)}
                            className={`flex w-full min-h-[44px] items-center justify-between gap-2 rounded-[var(--radius-control)] px-3 py-2 text-left text-sm cursor-pointer ${
                              active
                                ? 'bg-[#205A3E] text-white'
                                : 'text-[#17231E] hover:bg-[#F3F7F4]'
                            }`}
                          >
                            <span className="inline-flex items-center gap-2 min-w-0">
                              <MapPin
                                className={`h-3.5 w-3.5 shrink-0 ${
                                  active ? 'text-[#ED2637]' : 'text-[#39865F]'
                                }`}
                                aria-hidden="true"
                              />
                              <span className="truncate font-medium">{loc.name}</span>
                            </span>
                            <span
                              className={`text-xs shrink-0 ${
                                active ? 'text-[#E6EFE9]' : 'text-[#61736B]'
                              }`}
                            >
                              {loc.latitude !== null ? 'Mapped' : 'Indoor'}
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
      </main>

      <Footer />
    </div>
  );
}

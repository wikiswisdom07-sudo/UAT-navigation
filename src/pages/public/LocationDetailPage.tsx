import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  Accessibility,
  ArrowLeft,
  Check,
  Clock,
  Copy,
  DoorOpen,
  MapPin,
  Navigation,
  Phone,
  Share2,
} from 'lucide-react';
import { Footer } from '../../components/layout/Footer';
import { Header } from '../../components/layout/Header';
import { CampusMapProviderCanvas } from '../../components/map/CampusMapProviderCanvas';
import { Container } from '../../components/ui/Container';
import { isNearbyExternalLocation } from '../../lib/map/markerStyles';
import {
  fetchPublicLocationBySlug,
  type PublicLocationDetailBundle,
} from '../../lib/services/campusDataService';

export function LocationDetailPage() {
  const { slug = '' } = useParams<{ slug: string }>();
  const [bundle, setBundle] = useState<PublicLocationDetailBundle | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedPhotoIndex, setSelectedPhotoIndex] = useState(0);
  const [copyFeedback, setCopyFeedback] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setSelectedPhotoIndex(0);
    void fetchPublicLocationBySlug(slug).then((res) => {
      if (!active) return;
      setBundle(res);
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [slug]);

  const loc = bundle?.location ?? null;
  const photos = bundle?.photos ?? [];
  const activePhoto = photos[selectedPhotoIndex] ?? photos[0] ?? null;

  const isNearby = loc
    ? isNearbyExternalLocation({
        categoryName: loc.category_name,
        categorySlug: loc.category_slug,
        description: loc.description,
      })
    : false;

  const handleCopyLink = async () => {
    if (!loc) return;
    const shareUrl = `${window.location.origin}/location/${loc.slug}`;
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(shareUrl);
      }
      setCopyFeedback(true);
      window.setTimeout(() => setCopyFeedback(false), 2400);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleShare = async () => {
    if (!loc) return;
    const shareUrl = `${window.location.origin}/location/${loc.slug}`;
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: `${loc.name} — UAT Navigate`,
          text: `Find ${loc.name} on the University of Africa, Toru-Orua campus map.`,
          url: shareUrl,
        });
        return;
      } catch {
        // Fallback to copy
      }
    }
    await handleCopyLink();
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F3F7F4] text-[#17231E]">
      <Header />

      <main className="flex-1 py-8 sm:py-12">
        <Container>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Link
              to="/explore"
              className="inline-flex items-center gap-1.5 text-sm font-medium text-[#205A3E] hover:underline underline-offset-4"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              <span>Back to Campus Directory</span>
            </Link>

            {loc ? (
              <Link
                to={`/map?location=${loc.slug}`}
                className="text-sm font-medium text-[#205A3E] hover:underline underline-offset-4"
              >
                View on Campus Map
              </Link>
            ) : null}
          </div>

          {loading ? (
            <div className="mt-6 rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white p-8 text-sm text-[#61736B]">
              Loading location details...
            </div>
          ) : !bundle?.configured ? (
            <div className="mt-6 rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white p-8">
              <h1 className="text-xl font-bold text-[#17231E]">
                Location details require a Supabase connection
              </h1>
              <p className="mt-2 text-sm text-[#43554D]">
                Configure Supabase environment variables to load published campus places.
              </p>
            </div>
          ) : !loc ? (
            <div className="mt-6 rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white p-8">
              <h1 className="text-xl font-bold text-[#17231E]">Place not found</h1>
              <p className="mt-2 text-sm text-[#43554D]">
                This campus location may still be under review or is not yet published.
              </p>
            </div>
          ) : (
            <div className="mt-6 grid grid-cols-1 gap-8 lg:grid-cols-12">
              <div className="lg:col-span-7 space-y-6">
                <div className="rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white p-6 sm:p-8 shadow-[var(--shadow-card)]">
                  <p className="text-xs font-semibold text-[#205A3E]">
                    {loc.coverage_scope === 'community'
                      ? 'UAT Navigate — Verified Community Location'
                      : 'UAT Navigate — Verified Campus Location'}
                  </p>
                  <p className="mt-1 text-sm font-semibold text-[#39865F]">
                    {loc.category_name}
                    {' · '}
                    {loc.coverage_scope === 'community' || isNearby
                      ? 'Toru-Orua Community Area'
                      : 'On UAT Campus'}
                    {loc.faculty_name ? ` · ${loc.faculty_name}` : ''}
                    {loc.department_name ? ` · ${loc.department_name}` : ''}
                  </p>
                  <h1 className="mt-2 text-2xl sm:text-3xl font-bold text-[#17231E]">
                    {loc.name}
                  </h1>

                  {loc.alt_names.length > 0 ? (
                    <p className="mt-1.5 text-xs text-[#61736B]">
                      Also known as: {loc.alt_names.join(', ')}
                    </p>
                  ) : null}

                  {/* Primary Action Bar: Walking Directions + Share + Copy Link */}
                  <div className="mt-5 flex flex-wrap items-center gap-2.5">
                    <Link
                      to={`/map?location=${loc.slug}&directions=1`}
                      className="inline-flex min-h-[42px] items-center gap-2 rounded-[var(--radius-control)] bg-[#205A3E] px-4 text-sm font-semibold text-white hover:bg-[#184730]"
                    >
                      <Navigation className="h-4 w-4" aria-hidden="true" />
                      <span>Get Walking Directions</span>
                    </Link>

                    <button
                      type="button"
                      onClick={() => void handleShare()}
                      className="inline-flex min-h-[42px] items-center gap-1.5 rounded-[var(--radius-control)] border border-[#C3D2C8] bg-white px-3.5 text-xs font-semibold text-[#17231E] hover:bg-[#F3F7F4] cursor-pointer"
                    >
                      <Share2 className="h-3.5 w-3.5 text-[#205A3E]" aria-hidden="true" />
                      <span>Share Place</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => void handleCopyLink()}
                      className="inline-flex min-h-[42px] items-center gap-1.5 rounded-[var(--radius-control)] border border-[#C3D2C8] bg-white px-3.5 text-xs font-semibold text-[#17231E] hover:bg-[#F3F7F4] cursor-pointer"
                    >
                      {copyFeedback ? (
                        <Check className="h-3.5 w-3.5 text-[#205A3E]" aria-hidden="true" />
                      ) : (
                        <Copy className="h-3.5 w-3.5 text-[#205A3E]" aria-hidden="true" />
                      )}
                      <span>{copyFeedback ? 'Link Copied' : 'Copy Link'}</span>
                    </button>
                  </div>

                  {loc.parent_location_name ? (
                    <div className="mt-5 rounded-[var(--radius-control)] border border-[#DCE5DF] bg-[#F3F7F4] p-4 text-sm">
                      <p className="font-semibold text-[#205A3E]">
                        Indoor Location inside {loc.parent_location_name}
                      </p>
                      <p className="mt-1 text-[#43554D]">
                        {loc.floor_info ? `Floor: ${loc.floor_info}` : 'Ground / main level'}
                        {loc.room_number ? ` · Room ${loc.room_number}` : ''}
                      </p>
                    </div>
                  ) : null}

                  {loc.description ? (
                    <p className="mt-5 text-base text-[#43554D] leading-relaxed">
                      {loc.description}
                    </p>
                  ) : null}

                  <dl className="mt-6 space-y-4 border-t border-[#DCE5DF] pt-5 text-sm">
                    {loc.entrance_instructions ? (
                      <div className="flex items-start gap-3">
                        <DoorOpen className="mt-0.5 h-4 w-4 text-[#39865F] shrink-0" aria-hidden="true" />
                        <div>
                          <dt className="font-semibold text-[#17231E]">Entrance Guidance</dt>
                          <dd className="mt-0.5 text-[#43554D]">{loc.entrance_instructions}</dd>
                        </div>
                      </div>
                    ) : null}

                    {loc.accessibility_notes ? (
                      <div className="flex items-start gap-3">
                        <Accessibility className="mt-0.5 h-4 w-4 text-[#39865F] shrink-0" aria-hidden="true" />
                        <div>
                          <dt className="font-semibold text-[#17231E]">Accessibility</dt>
                          <dd className="mt-0.5 text-[#43554D]">{loc.accessibility_notes}</dd>
                        </div>
                      </div>
                    ) : null}

                    {loc.opening_hours ? (
                      <div className="flex items-start gap-3">
                        <Clock className="mt-0.5 h-4 w-4 text-[#39865F] shrink-0" aria-hidden="true" />
                        <div>
                          <dt className="font-semibold text-[#17231E]">Opening Hours</dt>
                          <dd className="mt-0.5 text-[#43554D]">{loc.opening_hours}</dd>
                        </div>
                      </div>
                    ) : null}

                    {loc.public_contact ? (
                      <div className="flex items-start gap-3">
                        <Phone className="mt-0.5 h-4 w-4 text-[#39865F] shrink-0" aria-hidden="true" />
                        <div>
                          <dt className="font-semibold text-[#17231E]">Public Contact</dt>
                          <dd className="mt-0.5 text-[#43554D]">{loc.public_contact}</dd>
                        </div>
                      </div>
                    ) : null}
                  </dl>
                </div>

                {/* Verified Public Entrances */}
                {bundle.entrances.length > 0 ? (
                  <div className="rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white p-6 shadow-[var(--shadow-card)]">
                    <h2 className="text-lg font-bold text-[#17231E]">
                      Verified Public Entrances
                    </h2>
                    <ul className="mt-4 divide-y divide-[#DCE5DF]">
                      {bundle.entrances.map((ent) => (
                        <li key={ent.id} className="py-3 first:pt-0 last:pb-0">
                          <p className="text-sm font-semibold text-[#17231E]">
                            {ent.entrance_name}
                          </p>
                          {ent.description ? (
                            <p className="mt-0.5 text-sm text-[#43554D]">{ent.description}</p>
                          ) : null}
                          {ent.accessibility_info ? (
                            <p className="mt-0.5 text-xs text-[#39865F]">
                              Access: {ent.accessibility_info}
                            </p>
                          ) : null}
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}

                {/* Sub-locations inside this building */}
                {bundle.subLocations.length > 0 ? (
                  <div className="rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white p-6 shadow-[var(--shadow-card)]">
                    <h2 className="text-lg font-bold text-[#17231E]">
                      Offices &amp; Spaces Inside This Building
                    </h2>
                    <ul className="mt-4 divide-y divide-[#DCE5DF]">
                      {bundle.subLocations.map((sub) => (
                        <li key={sub.id} className="py-3 first:pt-0 last:pb-0">
                          <Link
                            to={`/location/${sub.slug}`}
                            className="flex items-center justify-between gap-3 text-sm font-semibold text-[#205A3E] hover:underline underline-offset-4"
                          >
                            <span>{sub.name}</span>
                            <span className="text-xs font-normal text-[#61736B]">
                              {sub.floor_info ?? sub.category_name}
                            </span>
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </div>

              {/* Right Column: Interactive Photo Gallery & Campus Map */}
              <div className="lg:col-span-5 space-y-6">
                {activePhoto ? (
                  <div className="rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white p-4 shadow-[var(--shadow-card)] space-y-3">
                    <div className="flex items-center justify-between">
                      <h2 className="text-sm font-semibold text-[#17231E]">
                        Campus Photographs
                      </h2>
                      <span className="text-xs text-[#61736B] tabular-nums">
                        {selectedPhotoIndex + 1} of {photos.length}
                      </span>
                    </div>

                    <figure className="overflow-hidden rounded-lg border border-[#DCE5DF]">
                      <img
                        src={activePhoto.publicUrl}
                        alt={activePhoto.alt_text}
                        className="aspect-[16/10] w-full object-cover"
                      />
                      {activePhoto.caption ? (
                        <figcaption className="bg-[#F3F7F4] px-3 py-2 text-xs text-[#43554D]">
                          {activePhoto.caption}
                        </figcaption>
                      ) : null}
                    </figure>

                    {photos.length > 1 ? (
                      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
                        {photos.map((photo, idx) => (
                          <button
                            key={photo.id}
                            type="button"
                            onClick={() => setSelectedPhotoIndex(idx)}
                            aria-label={`View photo ${idx + 1}: ${photo.alt_text}`}
                            className={`shrink-0 overflow-hidden rounded-lg border-2 cursor-pointer ${
                              idx === selectedPhotoIndex
                                ? 'border-[#205A3E]'
                                : 'border-[#DCE5DF] opacity-75 hover:opacity-100'
                            }`}
                          >
                            <img
                              src={photo.publicUrl}
                              alt=""
                              className="h-12 w-16 object-cover"
                            />
                          </button>
                        ))}
                      </div>
                    ) : null}
                  </div>
                ) : null}

                {loc.latitude !== null && loc.longitude !== null ? (
                  <CampusMapProviderCanvas
                    verifiedCenter={{ lat: loc.latitude, lng: loc.longitude }}
                    defaultZoom={17}
                    markers={[
                      {
                        id: loc.id,
                        name: loc.name,
                        latitude: loc.latitude,
                        longitude: loc.longitude,
                        categoryName: loc.category_name,
                        categorySlug: loc.category_slug,
                        routeRole: 'destination',
                        isSelected: true,
                        footprintGeoJson: loc.footprint_geojson,
                      },
                    ]}
                    heightClassName="h-[340px]"
                  />
                ) : (
                  <div className="rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white p-5 text-sm text-[#43554D]">
                    <div className="flex items-center gap-2 font-semibold text-[#17231E]">
                      <MapPin className="h-4 w-4 text-[#ED2637]" aria-hidden="true" />
                      <span>Location Map</span>
                    </div>
                    <p className="mt-1.5">
                      {loc.parent_location_name
                        ? `This indoor space uses the entrance coordinates of ${loc.parent_location_name}.`
                        : 'Outdoor coordinates are pending verification.'}
                    </p>
                  </div>
                )}
              </div>
            </div>
          )}
        </Container>
      </main>

      <Footer />
    </div>
  );
}

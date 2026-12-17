import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, MapPin, Search } from 'lucide-react';
import { Footer } from '../../components/layout/Footer';
import { Header } from '../../components/layout/Header';
import { Container } from '../../components/ui/Container';
import {
  fetchPublicDirectory,
  type PublicDirectoryBundle,
} from '../../lib/services/campusDataService';

export function ExploreDirectoryPage() {
  const [bundle, setBundle] = useState<PublicDirectoryBundle | null>(null);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryId, setCategoryId] = useState('all');
  const [facultyId, setFacultyId] = useState('all');

  useEffect(() => {
    let active = true;
    void fetchPublicDirectory().then((res) => {
      if (!active) return;
      setBundle(res);
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, []);

  const filteredLocations = useMemo(() => {
    if (!bundle) return [];
    const q = searchQuery.trim().toLowerCase();
    return bundle.locations.filter((loc) => {
      if (categoryId !== 'all' && loc.category_id !== categoryId) return false;
      if (facultyId !== 'all' && loc.faculty_id !== facultyId) return false;
      if (!q) return true;
      return (
        loc.name.toLowerCase().includes(q) ||
        loc.category_name.toLowerCase().includes(q) ||
        (loc.description?.toLowerCase().includes(q) ?? false) ||
        loc.alt_names.some((a) => a.toLowerCase().includes(q))
      );
    });
  }, [bundle, searchQuery, categoryId, facultyId]);

  return (
    <div className="min-h-screen flex flex-col bg-[#F3F7F4] text-[#17231E]">
      <Header />

      <main className="flex-1 py-10 sm:py-12">
        <Container>
          <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="text-sm font-semibold text-[#39865F]">
                Campus Directory
              </p>
              <h1 className="mt-1 text-2xl sm:text-3xl font-bold text-[#17231E]">
                Explore Places Across UAT Toru-Orua
              </h1>
              <p className="mt-2 text-sm text-[#43554D] max-w-2xl">
                Browse verified faculties, departments, lecture halls, administrative offices,
                and campus services.
              </p>
            </div>

            <Link
              to="/map"
              className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-[var(--radius-control)] bg-[#205A3E] px-4 py-2 text-sm font-medium text-white whitespace-nowrap shrink-0 hover:bg-[#184730]"
            >
              <span>Open Map View</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>

          {/* Filters */}
          <div className="mt-8 grid grid-cols-1 gap-3 sm:grid-cols-12">
            <div className="relative sm:col-span-6">
              <label htmlFor="explore-search" className="sr-only">
                Search directory
              </label>
              <Search
                className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#61736B]"
                aria-hidden="true"
              />
              <input
                id="explore-search"
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search by facility name, abbreviation, or keyword..."
                className="min-h-[44px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] bg-white pl-10 pr-4 text-sm text-[#17231E] focus:border-[#205A3E] focus:outline-none"
              />
            </div>

            <div className="sm:col-span-3">
              <label htmlFor="explore-category" className="sr-only">
                Filter by category
              </label>
              <select
                id="explore-category"
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                className="min-h-[44px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] bg-white px-3 text-sm text-[#17231E] focus:border-[#205A3E] focus:outline-none"
              >
                <option value="all">All Categories</option>
                {(bundle?.categories ?? []).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-3">
              <label htmlFor="explore-faculty" className="sr-only">
                Filter by faculty
              </label>
              <select
                id="explore-faculty"
                value={facultyId}
                onChange={(e) => setFacultyId(e.target.value)}
                className="min-h-[44px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] bg-white px-3 text-sm text-[#17231E] focus:border-[#205A3E] focus:outline-none"
              >
                <option value="all">All Faculties</option>
                {(bundle?.faculties ?? []).map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {loading ? (
            <div className="mt-10 rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white p-8 text-center text-sm text-[#61736B]">
              Loading campus directory...
            </div>
          ) : bundle && !bundle.configured ? (
            <div className="mt-8 rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white p-8">
              <h2 className="text-lg font-bold text-[#17231E]">
                Supabase Directory Not Connected Yet
              </h2>
              <p className="mt-2 text-sm text-[#43554D] leading-relaxed max-w-2xl">
                This directory automatically displays verified campus places once{' '}
                <code className="text-xs bg-[#F3F7F4] px-1.5 py-0.5 rounded">VITE_SUPABASE_URL</code>{' '}
                and{' '}
                <code className="text-xs bg-[#F3F7F4] px-1.5 py-0.5 rounded">VITE_SUPABASE_PUBLISHABLE_KEY</code>{' '}
                are configured and campus records are published by an administrator.
              </p>
            </div>
          ) : filteredLocations.length === 0 ? (
            <div className="mt-8 rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white p-8 text-center">
              <h2 className="text-base font-bold text-[#17231E]">
                No published locations found
              </h2>
              <p className="mt-1.5 text-sm text-[#43554D]">
                Try clearing your search filter or check back once campus administrators publish
                verified places.
              </p>
            </div>
          ) : (
            <div className="mt-8 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {filteredLocations.map((loc) => (
                <article
                  key={loc.id}
                  className="flex flex-col justify-between overflow-hidden rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white shadow-[var(--shadow-card)]"
                >
                  {loc.primary_photo_url ? (
                    <img
                      src={loc.primary_photo_url}
                      alt={loc.primary_photo_alt ?? loc.name}
                      loading="lazy"
                      className="aspect-[16/10] w-full object-cover"
                    />
                  ) : null}

                  <div className="p-5 flex-1 flex flex-col justify-between">
                    <div>
                      <p className="text-[11px] font-semibold text-[#205A3E]">
                        {loc.coverage_scope === 'community'
                          ? 'UAT Navigate — Verified Community Location'
                          : 'UAT Navigate — Verified Campus Location'}
                      </p>
                      <p className="mt-0.5 text-xs font-semibold text-[#39865F]">
                        {loc.category_name}
                        {loc.faculty_name ? ` · ${loc.faculty_name}` : ''}
                      </p>
                      <h2 className="mt-1.5 text-lg font-bold text-[#17231E]">{loc.name}</h2>
                      {loc.parent_location_name ? (
                        <p className="mt-1 text-xs text-[#61736B]">
                          Inside {loc.parent_location_name}
                          {loc.floor_info ? ` · ${loc.floor_info}` : ''}
                        </p>
                      ) : null}
                      {loc.description ? (
                        <p className="mt-2 text-sm text-[#43554D] line-clamp-3">
                          {loc.description}
                        </p>
                      ) : null}
                    </div>

                    <div className="mt-5 pt-4 border-t border-[#DCE5DF] flex items-center justify-between gap-3">
                      <Link
                        to={`/location/${loc.slug}`}
                        className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#205A3E] hover:underline underline-offset-4"
                      >
                        <span>View details</span>
                        <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </Link>
                      {loc.latitude !== null ? (
                        <Link
                          to={`/map?location=${loc.slug}`}
                          className="inline-flex items-center gap-1 text-xs font-medium text-[#43554D] hover:text-[#ED2637]"
                        >
                          <MapPin className="h-3.5 w-3.5 text-[#ED2637]" aria-hidden="true" />
                          <span>Map</span>
                        </Link>
                      ) : null}
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </Container>
      </main>

      <Footer />
    </div>
  );
}

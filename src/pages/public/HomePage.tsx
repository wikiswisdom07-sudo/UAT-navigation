import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, MapPin } from 'lucide-react';
import { Footer } from '../../components/layout/Footer';
import { Header } from '../../components/layout/Header';
import { AudienceBenefitsSection } from '../../components/sections/AudienceBenefitsSection';
import { CampusMapSection } from '../../components/sections/CampusMapSection';
import { CampusPlacesSection } from '../../components/sections/CampusPlacesSection';
import { FaqSection } from '../../components/sections/FaqSection';
import { HeroSection } from '../../components/sections/HeroSection';
import { HowItWorksSection } from '../../components/sections/HowItWorksSection';
import { Container } from '../../components/ui/Container';
import { CAMPUS_PLACES } from '../../data/campusPlacesData';
import {
  fetchPublicDirectory,
  type PublicLocationRecord,
} from '../../lib/services/campusDataService';
import type { PlaceCategoryId } from '../../types/navigation';

export function HomePage() {
  const [activeCategory, setActiveCategory] = useState<PlaceCategoryId>('all');
  const [selectedPlaceId, setSelectedPlaceId] = useState<string>('senate-admin');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [liveLocations, setLiveLocations] = useState<PublicLocationRecord[]>([]);

  useEffect(() => {
    let active = true;
    void fetchPublicDirectory().then((res) => {
      if (!active) return;
      if (res.configured && !res.error) {
        setLiveLocations(res.locations);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const handleCategoryChange = (category: PlaceCategoryId) => {
    setActiveCategory(category);
    if (category !== 'all') {
      const firstMatch = CAMPUS_PLACES.find((place) => place.category === category);
      if (firstMatch) {
        setSelectedPlaceId(firstMatch.id);
      }
    }
  };

  const handleSelectPlace = (placeId: string) => {
    setActiveCategory('all');
    setSearchQuery('');
    setSelectedPlaceId(placeId);
  };

  const handleHeroSearchSubmit = (query: string) => {
    setActiveCategory('all');
    setSearchQuery(query);
    const trimmed = query.trim().toLowerCase();
    if (trimmed) {
      const match = CAMPUS_PLACES.find(
        (place) =>
          place.name.toLowerCase().includes(trimmed) ||
          place.shortLabel.toLowerCase().includes(trimmed) ||
          place.campusArea.toLowerCase().includes(trimmed),
      );
      if (match) {
        setSelectedPlaceId(match.id);
      }
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-white text-[#17231E]">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-md focus:bg-[#205A3E] focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-white"
      >
        Skip to main content
      </a>

      <Header />

      <main id="main-content" className="flex-1">
        <HeroSection
          onSelectPlace={handleSelectPlace}
          onSearchSubmit={handleHeroSearchSubmit}
        />

        {liveLocations.length > 0 ? (
          <section className="border-t border-[#DCE5DF] bg-[#F3F7F4] py-8">
            <Container>
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <p className="text-xs font-semibold text-[#39865F]">
                    Verified Campus Directory
                  </p>
                  <h2 className="mt-1 text-lg font-bold text-[#17231E]">
                    Recently Published Campus Locations
                  </h2>
                </div>
                <Link
                  to="/explore"
                  className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#205A3E] hover:underline underline-offset-4"
                >
                  <span>Browse all {liveLocations.length} verified places</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </div>

              <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {liveLocations.slice(0, 6).map((loc) => (
                  <Link
                    key={loc.id}
                    to={`/location/${loc.slug}`}
                    className="flex items-start gap-3 rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white p-4 transition-colors duration-150 hover:border-[#39865F]"
                  >
                    <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#ED2637]" aria-hidden="true" />
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-[#17231E] truncate">{loc.name}</p>
                      <p className="mt-0.5 text-xs text-[#39865F] truncate">
                        {loc.category_name}
                        {loc.parent_location_name ? ` · Inside ${loc.parent_location_name}` : ''}
                      </p>
                    </div>
                  </Link>
                ))}
              </div>
            </Container>
          </section>
        ) : null}

        <CampusMapSection
          activeCategory={activeCategory}
          onCategoryChange={handleCategoryChange}
          selectedPlaceId={selectedPlaceId}
          onSelectPlace={setSelectedPlaceId}
          searchQuery={searchQuery}
          onSearchQueryChange={setSearchQuery}
        />

        <CampusPlacesSection
          onFilterCategory={handleCategoryChange}
          onSelectPlace={handleSelectPlace}
        />

        <HowItWorksSection />

        <AudienceBenefitsSection />

        <FaqSection />
      </main>

      <Footer />
    </div>
  );
}

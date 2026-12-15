import { useState, type FormEvent } from 'react';
import { ArrowRight, MapPin, Search } from 'lucide-react';
import { CAMPUS_PLACES } from '../../data/campusPlacesData';
import { Button } from '../ui/Button';
import { CampusPhotoFrame } from '../ui/CampusPhotoFrame';
import { Container } from '../ui/Container';

interface HeroSectionProps {
  onSelectPlace: (placeId: string) => void;
  onSearchSubmit: (query: string) => void;
}

const QUICK_PLACE_IDS = [
  'senate-admin',
  'university-library',
  'faculty-sciences',
  'main-gate',
] as const;

export function HeroSection({ onSelectPlace, onSearchSubmit }: HeroSectionProps) {
  const [heroQuery, setHeroQuery] = useState('');

  const quickPlaces = CAMPUS_PLACES.filter((place) =>
    (QUICK_PLACE_IDS as readonly string[]).includes(place.id),
  );

  const scrollToMap = () => {
    const mapElement = document.getElementById('campus-map');
    if (mapElement) {
      mapElement.scrollIntoView({ behavior: 'smooth' });
    }
  };

  const handleSearch = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    onSearchSubmit(heroQuery);
    scrollToMap();
  };

  const handleQuickJump = (placeId: string) => {
    onSelectPlace(placeId);
    scrollToMap();
  };

  return (
    <section id="top" className="bg-white pt-10 pb-14 sm:pt-14 sm:pb-18 lg:pt-16 lg:pb-20">
      <Container>
        <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 lg:items-center lg:gap-12">
          {/* Primary Product Value & Direct Search */}
          <div className="lg:col-span-7 flex flex-col justify-center">
            <p className="text-sm font-semibold text-[#39865F]">
              University of Africa, Toru-Orua
            </p>

            <h1 className="mt-3 text-[clamp(2.25rem,4.2vw,3.5rem)] font-bold tracking-tight text-[#17231E] leading-[1.08] max-w-2xl">
              Your Campus. Your Direction.
            </h1>

            <p className="mt-4 text-base sm:text-lg text-[#43554D] leading-relaxed max-w-xl">
              Explore UAT. Find Your Way. Locate faculties, lecture halls, administrative offices,
              libraries, and essential student services across Toru-Orua in seconds.
            </p>

            {/* Quick Campus Search Bar */}
            <form
              onSubmit={handleSearch}
              className="mt-7 flex flex-col gap-3 sm:flex-row sm:items-center max-w-xl"
            >
              <div className="relative flex-1">
                <label htmlFor="hero-campus-search" className="sr-only">
                  Search campus buildings or offices
                </label>
                <Search
                  className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#61736B]"
                  aria-hidden="true"
                />
                <input
                  id="hero-campus-search"
                  type="search"
                  value={heroQuery}
                  onChange={(event) => setHeroQuery(event.target.value)}
                  placeholder="Search Senate Building, Library, Sciences..."
                  className="min-h-[48px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] bg-[#F3F7F4] pl-10 pr-4 text-sm text-[#17231E] placeholder:text-[#61736B] focus:border-[#205A3E] focus:bg-white focus:outline-none"
                />
              </div>

              <Button type="submit" variant="primary" size="lg">
                <span>Find on Map</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Button>
            </form>

            {/* Quick Destination Shortcuts */}
            <div className="mt-5 flex flex-wrap items-center gap-2">
              <span className="text-xs font-medium text-[#61736B] mr-1">Popular places:</span>
              {quickPlaces.map((place) => (
                <button
                  key={place.id}
                  type="button"
                  onClick={() => handleQuickJump(place.id)}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-[var(--radius-control)] border border-[#DCE5DF] bg-white px-3 py-1.5 text-xs font-medium text-[#17231E] transition-colors duration-150 hover:border-[#39865F] hover:bg-[#F3F7F4] cursor-pointer"
                >
                  <MapPin className="h-3.5 w-3.5 text-[#ED2637]" aria-hidden="true" />
                  <span>{place.shortLabel}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Campus Visual Frame */}
          <div className="lg:col-span-5">
            <div className="rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white p-3 shadow-[var(--shadow-card)]">
              <CampusPhotoFrame
                photoKey="campusHero"
                aspectClassName="aspect-[4/3]"
                showCaptionOverlay
              />

              <div className="mt-3 flex items-center justify-between gap-4 px-2 pb-1 text-xs text-[#43554D]">
                <span>Bayelsa State, Nigeria</span>
                <button
                  type="button"
                  onClick={() => {
                    const placesEl = document.getElementById('places');
                    if (placesEl) {
                      placesEl.scrollIntoView({ behavior: 'smooth' });
                    }
                  }}
                  className="font-semibold text-[#205A3E] hover:text-[#39865F] hover:underline underline-offset-4 whitespace-nowrap cursor-pointer"
                >
                  Browse all places
                </button>
              </div>
            </div>
          </div>
        </div>
      </Container>
    </section>
  );
}

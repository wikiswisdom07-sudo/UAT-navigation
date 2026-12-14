import { ArrowUpRight } from 'lucide-react';
import { PLACE_CATEGORIES } from '../../data/campusPlacesData';
import type { CampusPhotoKey, PlaceCategoryId } from '../../types/navigation';
import { CampusPhotoFrame } from '../ui/CampusPhotoFrame';
import { Container } from '../ui/Container';
import { SectionHeader } from '../ui/SectionHeader';

interface CampusPlacesSectionProps {
  onFilterCategory: (category: PlaceCategoryId) => void;
  onSelectPlace: (placeId: string) => void;
}

const FEATURED_LANDMARKS: ReadonlyArray<{
  placeId: string;
  photoKey: CampusPhotoKey;
  area: string;
  title: string;
  summary: string;
}> = [
  {
    placeId: 'senate-admin',
    photoKey: 'senateBuilding',
    area: 'Central Campus',
    title: 'Senate & Central Administration',
    summary: 'Admissions, Registry, Bursary, and main university visitor reception.',
  },
  {
    placeId: 'university-library',
    photoKey: 'centralLibrary',
    area: 'Central Campus',
    title: 'University Central Library',
    summary: 'Quiet study halls, academic reference collections, and digital workstations.',
  },
  {
    placeId: 'faculty-sciences',
    photoKey: 'facultySciences',
    area: 'North-West Academic Area',
    title: 'Faculty of Basic & Applied Sciences',
    summary: 'Computer Science, Physical & Biological Sciences, and teaching laboratories.',
  },
];

export function CampusPlacesSection({
  onFilterCategory,
  onSelectPlace,
}: CampusPlacesSectionProps) {
  const scrollToMap = () => {
    const mapSection = document.getElementById('campus-map');
    if (mapSection) {
      mapSection.scrollIntoView({ behavior: 'smooth' });
    }
  };

  const handleSelectCategory = (category: Exclude<PlaceCategoryId, 'all'>) => {
    onFilterCategory(category);
    scrollToMap();
  };

  const handleOpenLandmark = (placeId: string) => {
    onSelectPlace(placeId);
    scrollToMap();
  };

  return (
    <section id="places" className="border-t border-[#DCE5DF] bg-white py-14 sm:py-18 lg:py-20">
      <Container>
        <SectionHeader
          kicker="Campus Directory"
          title="Find Every Part of Campus by Category"
          description="Jump straight to academic blocks, administrative offices, campus services, or student welfare facilities."
        />

        {/* Category Cards */}
        <div className="mt-9 grid grid-cols-1 gap-5 sm:grid-cols-2">
          {PLACE_CATEGORIES.map((category) => (
            <article
              key={category.id}
              className="flex flex-col justify-between rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white p-6 transition-colors duration-150 hover:border-[#39865F]"
            >
              <div>
                <div className="flex items-center justify-between gap-4 text-xs font-medium text-[#61736B]">
                  <span className="text-[#39865F]">{category.placeCountLabel}</span>
                </div>

                <h3 className="mt-2 text-lg sm:text-xl font-bold text-[#17231E]">
                  {category.title}
                </h3>

                <p className="mt-1.5 text-xs font-medium text-[#39865F]">{category.examples}</p>

                <p className="mt-2.5 text-sm text-[#43554D] leading-relaxed">
                  {category.summary}
                </p>
              </div>

              <div className="mt-5 pt-4 border-t border-[#DCE5DF]">
                <button
                  type="button"
                  onClick={() => handleSelectCategory(category.id)}
                  className="inline-flex min-h-[40px] items-center gap-1.5 text-sm font-semibold text-[#205A3E] hover:text-[#39865F] hover:underline underline-offset-4 cursor-pointer"
                >
                  <span>Filter on map</span>
                  <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </article>
          ))}
        </div>

        {/* Campus Landmarks Photo Showcase */}
        <div className="mt-14 pt-12 border-t border-[#DCE5DF]">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="text-sm font-semibold text-[#39865F]">Key Campus Landmarks</p>
              <h3 className="mt-1 text-xl sm:text-2xl font-bold text-[#17231E]">
                Recognize Buildings Before You Arrive
              </h3>
            </div>
            <p className="text-xs text-[#61736B]">
              Select any landmark to view its route and entrance details.
            </p>
          </div>

          <div className="mt-7 grid grid-cols-1 gap-6 md:grid-cols-3">
            {FEATURED_LANDMARKS.map((landmark) => (
              <button
                key={landmark.placeId}
                type="button"
                onClick={() => handleOpenLandmark(landmark.placeId)}
                className="group flex flex-col overflow-hidden rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white text-left transition-colors duration-150 hover:border-[#39865F] cursor-pointer"
              >
                <div className="p-2 pb-0 w-full">
                  <CampusPhotoFrame
                    photoKey={landmark.photoKey}
                    aspectClassName="aspect-[16/10]"
                  />
                </div>
                <div className="p-5 flex-1 flex flex-col justify-between">
                  <div>
                    <p className="text-xs font-medium text-[#39865F]">{landmark.area}</p>
                    <h4 className="mt-1 text-base font-bold text-[#17231E] group-hover:text-[#205A3E]">
                      {landmark.title}
                    </h4>
                    <p className="mt-1.5 text-sm text-[#43554D] leading-relaxed">
                      {landmark.summary}
                    </p>
                  </div>
                  <span className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-[#205A3E] group-hover:underline underline-offset-4">
                    View on map
                    <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </span>
                </div>
              </button>
            ))}
          </div>
        </div>
      </Container>
    </section>
  );
}

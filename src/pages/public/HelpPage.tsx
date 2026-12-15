import { useNavigate } from 'react-router-dom';
import { Compass } from 'lucide-react';
import { Footer } from '../../components/layout/Footer';
import { Header } from '../../components/layout/Header';
import { FaqSection } from '../../components/sections/FaqSection';
import { HowItWorksSection } from '../../components/sections/HowItWorksSection';
import { Container } from '../../components/ui/Container';
import {
  PUBLIC_TOUR_STORAGE_KEY,
  resetTourCompleted,
} from '../../lib/onboarding/tourSteps';

export function HelpPage() {
  const navigate = useNavigate();

  const handleRestartMapTour = () => {
    resetTourCompleted(PUBLIC_TOUR_STORAGE_KEY);
    navigate('/map?tour=1');
  };

  return (
    <div className="min-h-screen flex flex-col bg-white text-[#17231E]">
      <Header />
      <main className="flex-1">
        <section className="py-12 sm:py-14 bg-white">
          <Container>
            <p className="text-sm font-semibold text-[#39865F]">Help &amp; Assistance</p>
            <h1 className="mt-2 text-3xl sm:text-4xl font-bold text-[#17231E]">
              How to Use UAT Navigate
            </h1>
            <p className="mt-3 text-base text-[#43554D] max-w-2xl leading-relaxed">
              Whether you are arriving on campus for clearance, attending a lecture in a new
              building, or visiting an office, use the guide and interactive map tour below to get oriented.
            </p>

            <div className="mt-6">
              <button
                type="button"
                onClick={handleRestartMapTour}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-[var(--radius-control)] bg-[#205A3E] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#184730] cursor-pointer"
              >
                <Compass className="h-4 w-4" aria-hidden="true" />
                <span>Start Interactive Map Tour</span>
              </button>
            </div>
          </Container>
        </section>

        <HowItWorksSection />
        <FaqSection />
      </main>
      <Footer />
    </div>
  );
}

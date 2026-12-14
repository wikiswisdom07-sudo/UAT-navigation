import { Footer } from '../../components/layout/Footer';
import { Header } from '../../components/layout/Header';
import { FaqSection } from '../../components/sections/FaqSection';
import { HowItWorksSection } from '../../components/sections/HowItWorksSection';
import { Container } from '../../components/ui/Container';

export function HelpPage() {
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
              building, or visiting an office, use the guide and answers below to get oriented.
            </p>
          </Container>
        </section>

        <HowItWorksSection />
        <FaqSection />
      </main>
      <Footer />
    </div>
  );
}

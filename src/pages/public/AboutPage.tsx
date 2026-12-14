import { Link } from 'react-router-dom';
import { Footer } from '../../components/layout/Footer';
import { Header } from '../../components/layout/Header';
import { Container } from '../../components/ui/Container';

export function AboutPage() {
  return (
    <div className="min-h-screen flex flex-col bg-white text-[#17231E]">
      <Header />
      <main className="flex-1 py-12 sm:py-16">
        <Container className="max-w-3xl">
          <p className="text-sm font-semibold text-[#39865F]">About UAT Navigate</p>
          <h1 className="mt-2 text-3xl sm:text-4xl font-bold text-[#17231E]">
            Helping Everyone Find Their Way Around Toru-Orua
          </h1>

          <div className="mt-6 space-y-5 text-base text-[#43554D] leading-relaxed">
            <p>
              UAT Navigate is a dedicated campus wayfinding web platform created for students,
              lecturers, administrative staff, parents, and visitors at the University of Africa,
              Toru-Orua, Bayelsa State, Nigeria.
            </p>
            <p>
              Its goal is straightforward: make locating faculties, lecture theatres, offices,
              libraries, health services, and building entrances fast and dependable on both mobile
              phones and desktop computers.
            </p>
            <div className="rounded-[var(--radius-card)] border border-[#DCE5DF] bg-[#F3F7F4] p-5 text-sm">
              <p className="font-semibold text-[#17231E]">Affiliation Notice</p>
              <p className="mt-1 text-[#43554D]">
                UAT Navigate is currently an independent campus navigation prototype developed for
                the University of Africa, Toru-Orua community. It is not presented as an officially
                endorsed university portal unless formal institutional authorization is granted.
              </p>
            </div>
          </div>

          <div className="mt-8 flex flex-wrap gap-3">
            <Link
              to="/map"
              className="inline-flex min-h-[44px] items-center justify-center rounded-[var(--radius-control)] bg-[#205A3E] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#184730]"
            >
              Open Campus Map
            </Link>
            <Link
              to="/explore"
              className="inline-flex min-h-[44px] items-center justify-center rounded-[var(--radius-control)] border border-[#C3D2C8] bg-white px-5 py-2.5 text-sm font-medium text-[#17231E] hover:bg-[#F3F7F4]"
            >
              Browse Directory
            </Link>
          </div>
        </Container>
      </main>
      <Footer />
    </div>
  );
}

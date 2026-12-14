import { Compass, GraduationCap, Users } from 'lucide-react';
import { AUDIENCE_HIGHLIGHTS } from '../../data/campusPlacesData';
import { Button } from '../ui/Button';
import { Container } from '../ui/Container';
import { SectionHeader } from '../ui/SectionHeader';

const AUDIENCE_ICONS = {
  'new-students': GraduationCap,
  'visitors-parents': Users,
  'staff-returning': Compass,
} as const;

export function AudienceBenefitsSection() {
  return (
    <section className="border-t border-[#DCE5DF] bg-white py-14 sm:py-18 lg:py-20">
      <Container>
        <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <SectionHeader
            kicker="Built for the UAT Community"
            title="Helpful Guidance for Every Campus Journey"
            description="From registration week to daily lectures and official visits, UAT Navigate keeps campus directions clear and accessible."
          />

          <Button href="#campus-map" variant="secondary" size="md">
            Open Campus Map
          </Button>
        </div>

        <div className="mt-9 grid grid-cols-1 gap-6 md:grid-cols-3">
          {AUDIENCE_HIGHLIGHTS.map((item) => {
            const Icon =
              AUDIENCE_ICONS[item.id as keyof typeof AUDIENCE_ICONS] ?? Compass;

            return (
              <article
                key={item.id}
                className="flex flex-col justify-between rounded-[var(--radius-card)] border border-[#DCE5DF] bg-[#F3F7F4] p-6"
              >
                <div>
                  <div className="flex items-center gap-3">
                    <span className="inline-flex h-9 w-9 items-center justify-center rounded-[var(--radius-control)] bg-white text-[#205A3E] border border-[#DCE5DF]">
                      <Icon className="h-4.5 w-4.5" aria-hidden="true" />
                    </span>
                    <span className="text-xs font-semibold text-[#39865F]">
                      {item.audience}
                    </span>
                  </div>

                  <h3 className="mt-4 text-lg font-bold text-[#17231E] leading-snug">
                    {item.title}
                  </h3>
                  <p className="mt-2 text-sm text-[#43554D] leading-relaxed">
                    {item.description}
                  </p>
                </div>
              </article>
            );
          })}
        </div>
      </Container>
    </section>
  );
}

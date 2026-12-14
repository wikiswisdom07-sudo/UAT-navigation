import { GUIDE_STEPS } from '../../data/campusPlacesData';
import { Container } from '../ui/Container';
import { SectionHeader } from '../ui/SectionHeader';

export function HowItWorksSection() {
  return (
    <section
      id="how-it-works"
      className="border-t border-[#DCE5DF] bg-[#F3F7F4] py-14 sm:py-18 lg:py-20"
    >
      <Container>
        <SectionHeader
          kicker="How It Works"
          title="Three Simple Steps to Find Any Place on Campus"
          description="Built to feel straightforward on both desktop and mobile phones, whether it is your first day at Toru-Orua or you are heading to an unfamiliar venue."
        />

        <ol className="mt-9 grid grid-cols-1 gap-6 md:grid-cols-3">
          {GUIDE_STEPS.map((step) => (
            <li
              key={step.stepNumber}
              className="rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white p-6 sm:p-7 shadow-[var(--shadow-card)]"
            >
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[#E6EFE9] text-xs font-bold tabular-nums text-[#205A3E]">
                {step.stepNumber}
              </span>
              <h3 className="mt-4 text-lg font-bold text-[#17231E] leading-snug">
                {step.title}
              </h3>
              <p className="mt-2 text-sm text-[#43554D] leading-relaxed">{step.summary}</p>
            </li>
          ))}
        </ol>
      </Container>
    </section>
  );
}

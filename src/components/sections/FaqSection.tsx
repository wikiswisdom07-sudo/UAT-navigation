import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { FAQ_ITEMS } from '../../data/campusPlacesData';
import { Container } from '../ui/Container';
import { SectionHeader } from '../ui/SectionHeader';

export function FaqSection() {
  const [openItemId, setOpenItemId] = useState<string | null>(FAQ_ITEMS[0]?.id ?? null);

  const handleToggle = (id: string) => {
    setOpenItemId((prev) => (prev === id ? null : id));
  };

  return (
    <section id="faq" className="border-t border-[#DCE5DF] bg-[#F3F7F4] py-14 sm:py-18 lg:py-20">
      <Container>
        <div className="grid grid-cols-1 gap-10 lg:grid-cols-12">
          <div className="lg:col-span-5">
            <SectionHeader
              kicker="Frequently Asked Questions"
              title="Common Questions About Using UAT Navigate"
              description="Quick answers about finding buildings, mobile support, and campus coverage at Toru-Orua."
            />
          </div>

          <div className="lg:col-span-7">
            <div className="divide-y divide-[#DCE5DF] rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white shadow-[var(--shadow-card)]">
              {FAQ_ITEMS.map((item) => {
                const isOpen = openItemId === item.id;
                const panelId = `faq-panel-${item.id}`;
                const buttonId = `faq-button-${item.id}`;

                return (
                  <div key={item.id} className="px-5 sm:px-6">
                    <h3>
                      <button
                        id={buttonId}
                        type="button"
                        aria-expanded={isOpen}
                        aria-controls={panelId}
                        onClick={() => handleToggle(item.id)}
                        className="flex w-full min-h-[56px] items-center justify-between gap-4 py-4 text-left text-sm sm:text-base font-semibold text-[#17231E] hover:text-[#205A3E] cursor-pointer"
                      >
                        <span>{item.question}</span>
                        <ChevronDown
                          className={`h-4 w-4 shrink-0 text-[#39865F] transition-transform duration-150 ${
                            isOpen ? 'rotate-180' : ''
                          }`}
                          aria-hidden="true"
                        />
                      </button>
                    </h3>

                    {isOpen ? (
                      <div
                        id={panelId}
                        role="region"
                        aria-labelledby={buttonId}
                        className="pb-5 text-sm text-[#43554D] leading-relaxed"
                      >
                        {item.answer}
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </Container>
    </section>
  );
}

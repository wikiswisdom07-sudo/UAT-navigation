import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Sparkles, X } from 'lucide-react';

export interface GuidedTourStep {
  id: string;
  title: string;
  description: string;
  targetSelector?: string;
}

interface GuidedTourDialogProps {
  open: boolean;
  steps: readonly GuidedTourStep[];
  tourLabel: string;
  onClose: () => void;
  onComplete: () => void;
}

export function GuidedTourDialog({
  open,
  steps,
  tourLabel,
  onClose,
  onComplete,
}: GuidedTourDialogProps) {
  const [stepIndex, setStepIndex] = useState(0);
  const [targetFound, setTargetFound] = useState(false);

  useEffect(() => {
    if (open) {
      setStepIndex(0);
    }
  }, [open]);

  const currentStep = steps[stepIndex];

  useEffect(() => {
    if (!open || !currentStep) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);

    let highlightedEl: HTMLElement | null = null;
    if (currentStep.targetSelector && typeof document !== 'undefined') {
      highlightedEl = document.querySelector<HTMLElement>(currentStep.targetSelector);
    }

    if (highlightedEl) {
      setTargetFound(true);
      highlightedEl.setAttribute('data-tour-active', 'true');
      highlightedEl.classList.add('ring-2', 'ring-[#205A3E]', 'ring-offset-2');
      if (typeof highlightedEl.scrollIntoView === 'function') {
        highlightedEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
    } else {
      setTargetFound(false);
    }

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      if (highlightedEl) {
        highlightedEl.removeAttribute('data-tour-active');
        highlightedEl.classList.remove('ring-2', 'ring-[#205A3E]', 'ring-offset-2');
      }
    };
  }, [open, currentStep, onClose]);

  if (!open || !currentStep) {
    return null;
  }

  const isFirst = stepIndex === 0;
  const isLast = stepIndex >= steps.length - 1;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={`tour-step-title-${currentStep.id}`}
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/45 p-3 sm:p-4"
    >
      <div className="w-full max-w-md rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white p-5 shadow-xl space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#39865F]">
            <Sparkles className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              {tourLabel} · Step {stepIndex + 1} of {steps.length}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close guided tour"
            className="inline-flex h-9 w-9 items-center justify-center rounded-[var(--radius-control)] border border-[#DCE5DF] text-[#43554D] hover:bg-[#F3F7F4] cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="space-y-2">
          <h2
            id={`tour-step-title-${currentStep.id}`}
            className="text-lg font-bold text-[#17231E]"
          >
            {currentStep.title}
          </h2>
          <p className="text-sm text-[#43554D] leading-relaxed">
            {currentStep.description}
          </p>
          {currentStep.targetSelector && targetFound ? (
            <p className="text-[11px] font-medium text-[#205A3E]">
              Highlighted on your screen above.
            </p>
          ) : null}
        </div>

        {/* Step Progress Bar */}
        <div className="flex gap-1.5" aria-hidden="true">
          {steps.map((s, idx) => (
            <span
              key={s.id}
              className={`h-1.5 flex-1 rounded-full ${
                idx <= stepIndex ? 'bg-[#205A3E]' : 'bg-[#DCE5DF]'
              }`}
            />
          ))}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[42px] rounded-[var(--radius-control)] px-3 text-xs font-semibold text-[#61736B] hover:text-[#17231E] cursor-pointer"
          >
            Skip Tour
          </button>

          <div className="flex items-center gap-2">
            {!isFirst ? (
              <button
                type="button"
                onClick={() => setStepIndex((i) => Math.max(0, i - 1))}
                className="inline-flex min-h-[42px] items-center gap-1 rounded-[var(--radius-control)] border border-[#C3D2C8] bg-white px-3.5 text-xs font-semibold text-[#17231E] hover:bg-[#F3F7F4] cursor-pointer"
              >
                <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Previous</span>
              </button>
            ) : null}

            <button
              type="button"
              onClick={() => {
                if (isLast) {
                  onComplete();
                } else {
                  setStepIndex((i) => Math.min(steps.length - 1, i + 1));
                }
              }}
              className="inline-flex min-h-[42px] items-center gap-1 rounded-[var(--radius-control)] bg-[#205A3E] px-4 text-xs font-semibold text-white hover:bg-[#184730] cursor-pointer"
            >
              <span>{isLast ? 'Finish Tour' : 'Next'}</span>
              {!isLast ? <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" /> : null}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

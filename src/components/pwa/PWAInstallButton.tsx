import { useState } from 'react';
import { Download, Share, X } from 'lucide-react';
import { usePWAInstall } from '../../lib/hooks/usePWAInstall';

export function PWAInstallButton({ compact = false }: { compact?: boolean }) {
  const { canInstallNatively, isInstalled, isIOS, promptInstall } = usePWAInstall();
  const [showIOSModal, setShowIOSModal] = useState(false);

  if (isInstalled || (!canInstallNatively && !isIOS)) {
    return null;
  }

  const handleClick = () => {
    if (canInstallNatively) {
      void promptInstall();
    } else if (isIOS) {
      setShowIOSModal(true);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className={`inline-flex items-center justify-center gap-1.5 rounded-[var(--radius-control)] border border-[#39865F]/40 bg-[#E6EFE9] font-medium text-[#205A3E] hover:bg-[#DCEAE1] transition-colors cursor-pointer ${
          compact ? 'min-h-[34px] px-2.5 py-1 text-xs' : 'min-h-[40px] px-3.5 py-2 text-xs sm:text-sm'
        }`}
      >
        <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>Install App</span>
      </button>

      {showIOSModal ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="ios-install-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
        >
          <div className="w-full max-w-sm rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white p-5 shadow-xl">
            <div className="flex items-start justify-between gap-3">
              <h2 id="ios-install-title" className="text-base font-bold text-[#17231E]">
                Install UAT Navigate on iPhone / iPad
              </h2>
              <button
                type="button"
                onClick={() => setShowIOSModal(false)}
                aria-label="Close install instructions"
                className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[#DCE5DF] text-[#43554D] hover:bg-[#F3F7F4] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <ol className="mt-4 space-y-2.5 text-sm text-[#43554D] list-decimal pl-5">
              <li>
                Tap the{' '}
                <span className="inline-flex items-center gap-1 font-semibold text-[#17231E]">
                  <Share className="h-3.5 w-3.5 text-[#205A3E]" aria-hidden="true" />
                  Share
                </span>{' '}
                button in Safari.
              </li>
              <li>
                Scroll down and tap <strong className="text-[#17231E]">Add to Home Screen</strong>.
              </li>
              <li>
                Tap <strong className="text-[#17231E]">Add</strong> for quick campus field access.
              </li>
            </ol>
          </div>
        </div>
      ) : null}
    </>
  );
}

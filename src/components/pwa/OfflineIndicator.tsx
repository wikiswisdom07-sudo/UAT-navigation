import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../../lib/hooks/useOnlineStatus';

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();

  if (isOnline) {
    return null;
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-4 left-4 right-4 z-50 mx-auto max-w-md rounded-[var(--radius-card)] border border-[#ED2637] bg-[#17231E] px-4 py-3 text-white shadow-lg flex items-center gap-3"
    >
      <WifiOff className="h-4 w-4 shrink-0 text-[#ED2637]" aria-hidden="true" />
      <div className="min-w-0 text-xs">
        <p className="font-semibold">You are currently offline</p>
        <p className="text-[#DCE5DF]">
          Cached pages and Campus-Only mode remain available. Field surveys buffer locally until signal returns.
        </p>
      </div>
    </div>
  );
}

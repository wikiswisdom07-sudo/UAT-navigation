import { AlertCircle } from 'lucide-react';
import { extractErrorDetails } from '../../lib/supabase/errorMapper';

interface ErrorAlertProps {
  error: unknown;
  title?: string;
  className?: string;
  onDismiss?: () => void;
}

export function ErrorAlert({ error, title, className = '', onDismiss }: ErrorAlertProps) {
  if (!error) return null;

  const details = extractErrorDetails(error);
  const showDetails =
    Boolean(details.technicalDetail) &&
    details.technicalDetail !== details.userMessage;

  return (
    <div
      role="alert"
      className={`rounded-[var(--radius-control)] border border-[#ED2637]/30 bg-[#FDECEE] p-3.5 text-xs text-[#9E1824] ${className}`.trim()}
    >
      <div className="flex items-start gap-2.5">
        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#ED2637]" aria-hidden="true" />
        <div className="min-w-0 flex-1 space-y-1.5">
          {title ? <p className="font-bold text-[#7F111B]">{title}</p> : null}
          <p className="font-medium leading-relaxed text-[#9E1824]">{details.userMessage}</p>

          {(showDetails || details.code || details.referenceId) ? (
            <details className="pt-1 text-[11px] text-[#7F111B]/90">
              <summary className="cursor-pointer font-semibold hover:underline select-none">
                Technical details
              </summary>
              <div className="mt-1.5 rounded border border-[#ED2637]/20 bg-white/75 p-2 font-mono text-[10px] leading-relaxed text-[#43554D] break-words">
                {details.referenceId ? <p>Reference: {details.referenceId}</p> : null}
                {details.code ? <p>Code: {details.code}</p> : null}
                {details.operation ? <p>Operation: {details.operation}</p> : null}
                {details.technicalDetail ? <p>{details.technicalDetail}</p> : null}
              </div>
            </details>
          ) : null}
        </div>
        {onDismiss ? (
          <button
            type="button"
            onClick={onDismiss}
            className="shrink-0 font-semibold text-[#7F111B] underline cursor-pointer"
          >
            Dismiss
          </button>
        ) : null}
      </div>
    </div>
  );
}

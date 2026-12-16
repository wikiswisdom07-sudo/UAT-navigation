import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Compass,
  History,
  Play,
  Route as RouteIcon,
  Trash2,
} from 'lucide-react';
import { AdminLayout } from '../../components/admin/AdminLayout';
import { useAdminAuth } from '../../context/AdminAuthContext';
import {
  clearSurveyRecoverySnapshot,
  getUnsyncedPointCount,
  loadSurveyRecoverySnapshot,
  type SurveyRecoverySnapshot,
} from '../../lib/geospatial/surveyRecoveryBuffer';
import {
  fetchPhase3DashboardCounts,
  fetchSurveySessionsAdmin,
  type SurveySessionRow,
} from '../../lib/services/fieldSurveyService';

function getFriendlySessionStatus(status: SurveySessionRow['session_status']): string {
  if (status === 'recording') return 'In Progress';
  if (status === 'paused') return 'Paused';
  if (status === 'awaiting_review' || status === 'completed') return 'Needs Review';
  if (status === 'verified') return 'Approved & Added to Map';
  return 'Cancelled';
}

export function AdminFieldMappingHubPage() {
  const { user } = useAdminAuth();
  const [sessions, setSessions] = useState<SurveySessionRow[]>([]);
  const [counts, setCounts] = useState<{
    surveySessions: number;
    recordedSegments: number;
    verifiedEdges: number;
    publishedEdges: number;
    navigationNodes: number;
    pendingReviewSessions: number;
    activeClosures: number;
  } | null>(null);
  const [recovery, setRecovery] = useState<SurveyRecoverySnapshot | null>(() =>
    loadSurveyRecoverySnapshot(user?.id),
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setRecovery(loadSurveyRecoverySnapshot(user?.id));
  }, [user?.id]);

  useEffect(() => {
    let active = true;
    void Promise.all([fetchSurveySessionsAdmin(), fetchPhase3DashboardCounts()])
      .then(([sessionList, phase3Counts]) => {
        if (!active) return;
        setSessions(sessionList);
        setCounts(phase3Counts);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Failed to load campus mapping workspace.');
        setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const handleDiscardRecovery = () => {
    clearSurveyRecoverySnapshot(user?.id);
    setRecovery(null);
  };

  const unsyncedCount = getUnsyncedPointCount(recovery);

  return (
    <AdminLayout
      title="Guided Campus Mapping"
      subtitle="Walk campus pathways outdoors, mark buildings along the way, and review your recorded paths"
    >
      {error ? (
        <div
          role="alert"
          className="mb-5 rounded-[var(--radius-control)] border border-[#ED2637]/30 bg-[#FDECEE] p-3 text-xs text-[#ED2637]"
        >
          {error}
        </div>
      ) : null}

      {/* Continue Your Mapping Session Banner */}
      {recovery ? (
        <div className="mb-6 rounded-[var(--radius-card)] border border-[#ED2637]/40 bg-[#FDECEE] p-5">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <AlertTriangle className="mt-0.5 h-5 w-5 text-[#ED2637] shrink-0" aria-hidden="true" />
              <div>
                <h2 className="text-sm font-bold text-[#17231E]">
                  Continue Your Mapping Session: {recovery.surveyName}
                </h2>
                <p className="mt-1 text-xs text-[#43554D]">
                  {Math.round(recovery.recordedDistanceMeters)} m walked · {recovery.points.length} GPS
                  points saved on this device
                  {unsyncedCount > 0 ? ` (${unsyncedCount} waiting to sync)` : ''}
                </p>
                {recovery.interruptionNote ? (
                  <p className="mt-1 text-xs font-medium text-[#ED2637]">
                    {recovery.interruptionNote}
                  </p>
                ) : null}
              </div>
            </div>

            <div className="flex flex-wrap gap-2 shrink-0">
              <Link
                to={`/admin-nav/field-mapping/session/${recovery.sessionId}`}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-[var(--radius-control)] bg-[#205A3E] px-4 py-2 text-xs font-semibold text-white hover:bg-[#184730]"
              >
                <Play className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Continue Session</span>
              </Link>
              <button
                type="button"
                onClick={handleDiscardRecovery}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-[var(--radius-control)] border border-[#ED2637]/40 bg-white px-3 py-2 text-xs font-semibold text-[#ED2637] hover:bg-[#FDECEE] cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Discard Saved Walk</span>
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Top Action Cards */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <Link
          to="/admin-nav/field-mapping/new"
          className="flex flex-col justify-between rounded-[var(--radius-card)] border border-[#205A3E] bg-[#205A3E] p-5 text-white shadow-[var(--shadow-card)] hover:bg-[#184730] transition-colors"
        >
          <div className="flex items-center justify-between">
            <Compass className="h-6 w-6 text-white" aria-hidden="true" />
            <span className="text-xs font-semibold uppercase tracking-wide text-[#DCE5DF]">
              Guided Mode
            </span>
          </div>
          <div className="mt-5">
            <h2 className="text-lg font-bold">Start Campus Mapping</h2>
            <p className="mt-1 text-xs text-[#E6EFE9] leading-relaxed">
              Mark your starting building, walk along campus paths, add places as you arrive, and prepare walking routes automatically.
            </p>
          </div>
        </Link>

        <Link
          to="/admin-nav/field-mapping/history"
          className="flex flex-col justify-between rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white p-5 shadow-[var(--shadow-card)] hover:border-[#39865F]"
        >
          <div className="flex items-center justify-between">
            <History className="h-6 w-6 text-[#39865F]" aria-hidden="true" />
            <span className="text-xs font-semibold text-[#61736B]">
              {loading ? '—' : `${counts?.pendingReviewSessions ?? 0} awaiting review`}
            </span>
          </div>
          <div className="mt-5">
            <h2 className="text-base font-bold text-[#17231E]">Mapping History &amp; Review</h2>
            <p className="mt-1 text-xs text-[#43554D] leading-relaxed">
              Open past mapping walks, check captured places and path lines, and publish updates to the campus map.
            </p>
          </div>
        </Link>

        <Link
          to="/admin-nav/routes"
          className="flex flex-col justify-between rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white p-5 shadow-[var(--shadow-card)] hover:border-[#39865F]"
        >
          <div className="flex items-center justify-between">
            <RouteIcon className="h-6 w-6 text-[#205A3E]" aria-hidden="true" />
            <span className="text-xs font-semibold text-[#61736B]">
              {loading ? '—' : `${counts?.publishedEdges ?? 0} published paths`}
            </span>
          </div>
          <div className="mt-5">
            <h2 className="text-base font-bold text-[#17231E]">Pedestrian Routes &amp; Closures</h2>
            <p className="mt-1 text-xs text-[#43554D] leading-relaxed">
              Manage published campus paths, mark temporary path closures, and inspect connected junctions.
            </p>
          </div>
        </Link>
      </div>

      {/* Summary Counts */}
      <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white p-4">
          <p className="text-xs text-[#61736B]">Mapping Sessions</p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-[#17231E]">
            {loading ? '—' : (counts?.surveySessions ?? 0)}
          </p>
        </div>
        <div className="rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white p-4">
          <p className="text-xs text-[#61736B]">Prepared Path Sections</p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-[#17231E]">
            {loading ? '—' : (counts?.recordedSegments ?? 0)}
          </p>
        </div>
        <div className="rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white p-4">
          <p className="text-xs text-[#61736B]">Published Paths</p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-[#17231E]">
            {loading ? '—' : (counts?.publishedEdges ?? 0)}
          </p>
        </div>
        <div className="rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white p-4">
          <p className="text-xs text-[#61736B]">Temporary Closures</p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-[#ED2637]">
            {loading ? '—' : (counts?.activeClosures ?? 0)}
          </p>
        </div>
      </div>

      {/* Recent Mapping Walks */}
      <section className="mt-8 rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white p-5 shadow-[var(--shadow-card)]">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-[#17231E]">Recent Mapping Walks</h2>
          <Link
            to="/admin-nav/field-mapping/history"
            className="text-xs font-semibold text-[#205A3E] hover:underline"
          >
            View all walks
          </Link>
        </div>

        {loading ? (
          <p className="mt-4 text-sm text-[#61736B]">Loading mapping walks...</p>
        ) : sessions.length === 0 ? (
          <div className="mt-4 rounded-[var(--radius-control)] border border-dashed border-[#C3D2C8] bg-[#F3F7F4] p-5 text-sm text-[#43554D]">
            No mapping walks have been recorded yet. Tap <strong>Start Campus Mapping</strong> outdoors on campus to map your first route.
          </div>
        ) : (
          <ul className="mt-4 divide-y divide-[#DCE5DF]">
            {sessions.slice(0, 6).map((s) => (
              <li
                key={s.id}
                className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[#17231E] truncate">
                    {s.survey_name}
                  </p>
                  <p className="text-xs text-[#61736B] tabular-nums">
                    {getFriendlySessionStatus(s.session_status)} ·{' '}
                    {Math.round(Number(s.recorded_distance_meters))} m walked ·{' '}
                    {s.checkpoint_count} places marked
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {s.session_status === 'recording' || s.session_status === 'paused' ? (
                    <Link
                      to={`/admin-nav/field-mapping/session/${s.id}`}
                      className="inline-flex min-h-[38px] items-center rounded-[var(--radius-control)] bg-[#205A3E] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#184730]"
                    >
                      Continue
                    </Link>
                  ) : null}
                  <Link
                    to={`/admin-nav/field-mapping/review/${s.id}`}
                    className="inline-flex min-h-[38px] items-center rounded-[var(--radius-control)] border border-[#DCE5DF] bg-white px-3 py-1.5 text-xs font-semibold text-[#17231E] hover:bg-[#F3F7F4]"
                  >
                    Review &amp; Publish
                  </Link>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </AdminLayout>
  );
}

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

export function AdminFieldMappingHubPage() {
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
    loadSurveyRecoverySnapshot(),
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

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
        setError(err instanceof Error ? err.message : 'Failed to load field mapping workspace.');
        setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const handleDiscardRecovery = () => {
    clearSurveyRecoverySnapshot();
    setRecovery(null);
  };

  const unsyncedCount = getUnsyncedPointCount(recovery);

  return (
    <AdminLayout
      title="GPS Field Mapping & Campus Survey"
      subtitle="Collect physical Toru-Orua coordinates, walkway tracks, building entrances, and field photos"
    >
      {error ? (
        <div
          role="alert"
          className="mb-5 rounded-[var(--radius-control)] border border-[#ED2637]/30 bg-[#FDECEE] p-3 text-xs text-[#ED2637]"
        >
          {error}
        </div>
      ) : null}

      {/* Unsynchronized Local Survey Recovery Banner */}
      {recovery ? (
        <div className="mb-6 rounded-[var(--radius-card)] border border-[#ED2637]/40 bg-[#FDECEE] p-5">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <AlertTriangle className="mt-0.5 h-5 w-5 text-[#ED2637] shrink-0" aria-hidden="true" />
              <div>
                <h2 className="text-sm font-bold text-[#17231E]">
                  Unfinished Local Survey Detected: {recovery.surveyName}
                </h2>
                <p className="mt-1 text-xs text-[#43554D]">
                  {recovery.points.length} buffered points ({unsyncedCount} awaiting sync) ·{' '}
                  {Math.round(recovery.recordedDistanceMeters)} m · Last updated{' '}
                  {new Date(recovery.lastUpdatedIso).toLocaleString()}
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
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-[var(--radius-control)] bg-[#205A3E] px-4 py-2 text-xs font-semibold text-white hover:bg-[#184730]"
              >
                <Play className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Resume &amp; Sync Survey</span>
              </Link>
              <button
                type="button"
                onClick={handleDiscardRecovery}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-[var(--radius-control)] border border-[#ED2637]/40 bg-white px-3 py-2 text-xs font-semibold text-[#ED2637] hover:bg-[#FDECEE] cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Discard Buffer</span>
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
              Mobile Field Mode
            </span>
          </div>
          <div className="mt-5">
            <h2 className="text-lg font-bold">Start New Campus Survey</h2>
            <p className="mt-1 text-xs text-[#E6EFE9] leading-relaxed">
              Walk pedestrian paths with live GPS, stationary building capture, digital compass, and offline recovery.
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
            <h2 className="text-base font-bold text-[#17231E]">Survey History &amp; Review</h2>
            <p className="mt-1 text-xs text-[#43554D] leading-relaxed">
              Inspect recorded GPS tracks, exclude outlier points, trim endpoints, and approve pedestrian segments.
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
            <h2 className="text-base font-bold text-[#17231E]">Navigation Graph &amp; Closures</h2>
            <p className="mt-1 text-xs text-[#43554D] leading-relaxed">
              Connect junctions and building entrances, manage temporary closures, and publish verified campus routes.
            </p>
          </div>
        </Link>
      </div>

      {/* Phase 3 Network Summary */}
      <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white p-4">
          <p className="text-xs text-[#61736B]">Survey Sessions</p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-[#17231E]">
            {loading ? '—' : (counts?.surveySessions ?? 0)}
          </p>
        </div>
        <div className="rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white p-4">
          <p className="text-xs text-[#61736B]">Processed Segments</p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-[#17231E]">
            {loading ? '—' : (counts?.recordedSegments ?? 0)}
          </p>
        </div>
        <div className="rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white p-4">
          <p className="text-xs text-[#61736B]">Graph Nodes</p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-[#17231E]">
            {loading ? '—' : (counts?.navigationNodes ?? 0)}
          </p>
        </div>
        <div className="rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white p-4">
          <p className="text-xs text-[#61736B]">Active Route Closures</p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-[#ED2637]">
            {loading ? '—' : (counts?.activeClosures ?? 0)}
          </p>
        </div>
      </div>

      {/* Recent Survey Sessions */}
      <section className="mt-8 rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white p-5 shadow-[var(--shadow-card)]">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-[#17231E]">Recent Field Surveys</h2>
          <Link
            to="/admin-nav/field-mapping/history"
            className="text-xs font-semibold text-[#205A3E] hover:underline"
          >
            View all sessions
          </Link>
        </div>

        {loading ? (
          <p className="mt-4 text-sm text-[#61736B]">Loading field survey sessions...</p>
        ) : sessions.length === 0 ? (
          <div className="mt-4 rounded-[var(--radius-control)] border border-dashed border-[#C3D2C8] bg-[#F3F7F4] p-5 text-sm text-[#43554D]">
            No GPS field surveys have been recorded yet. Start a survey outdoors on campus to record verified paths and checkpoints.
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
                    Status: {s.session_status} · {Math.round(Number(s.recorded_distance_meters))} m ·{' '}
                    {s.point_count} pts · {s.checkpoint_count} stops
                    {s.gap_count > 0 ? ` · ${s.gap_count} gaps` : ''}
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {(s.session_status === 'recording' || s.session_status === 'paused') ? (
                    <Link
                      to={`/admin-nav/field-mapping/session/${s.id}`}
                      className="rounded-[var(--radius-control)] bg-[#205A3E] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#184730]"
                    >
                      Resume
                    </Link>
                  ) : null}
                  <Link
                    to={`/admin-nav/field-mapping/review/${s.id}`}
                    className="rounded-[var(--radius-control)] border border-[#DCE5DF] bg-white px-3 py-1.5 text-xs font-semibold text-[#17231E] hover:bg-[#F3F7F4]"
                  >
                    Inspect &amp; Review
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

import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  Building2,
  CheckSquare,
  Compass,
  ExternalLink,
  HelpCircle,
  Image as ImageIcon,
  MapPin,
  Play,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { AdminLayout } from '../../components/admin/AdminLayout';
import { GuidedTourDialog } from '../../components/onboarding/GuidedTourDialog';
import { useAdminAuth } from '../../context/AdminAuthContext';
import {
  ADMIN_GUIDED_TOUR_STEPS,
  ADMIN_TOUR_STORAGE_KEY,
  hasCompletedTour,
  markTourCompleted,
  resetTourCompleted,
} from '../../lib/onboarding/tourSteps';
import {
  clearSurveyRecoverySnapshot,
  loadSurveyRecoverySnapshot,
  type SurveyRecoverySnapshot,
} from '../../lib/geospatial/surveyRecoveryBuffer';
import {
  fetchAdminDashboardSnapshot,
  type AdminDashboardSnapshot,
} from '../../lib/services/adminDataService';
import {
  fetchPhase3DashboardCounts,
  fetchSurveySessionsAdmin,
  type SurveySessionRow,
} from '../../lib/services/fieldSurveyService';

export function AdminDashboardPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const { user } = useAdminAuth();

  const [snapshot, setSnapshot] = useState<AdminDashboardSnapshot | null>(null);
  const [phase3Counts, setPhase3Counts] = useState<{
    surveySessions: number;
    recordedSegments: number;
    verifiedEdges: number;
    publishedEdges: number;
    navigationNodes: number;
    pendingReviewSessions: number;
    activeClosures: number;
  } | null>(null);
  const [unfinishedSession, setUnfinishedSession] = useState<SurveySessionRow | null>(null);
  const [recoveryBuffer, setRecoveryBuffer] = useState<SurveyRecoverySnapshot | null>(() =>
    loadSurveyRecoverySnapshot(user?.id),
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setRecoveryBuffer(loadSurveyRecoverySnapshot(user?.id));
  }, [user?.id]);

  const [tourOpen, setTourOpen] = useState(() => {
    if (typeof window === 'undefined') return false;
    return !hasCompletedTour(ADMIN_TOUR_STORAGE_KEY);
  });

  useEffect(() => {
    if (searchParams.get('tour') === '1') {
      resetTourCompleted(ADMIN_TOUR_STORAGE_KEY);
      setTourOpen(true);
      setSearchParams({}, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  useEffect(() => {
    let active = true;
    void Promise.all([
      fetchAdminDashboardSnapshot(),
      fetchPhase3DashboardCounts(),
      fetchSurveySessionsAdmin().catch(() => [] as SurveySessionRow[]),
    ])
      .then(([data, p3, sessions]) => {
        if (!active) return;
        setSnapshot(data);
        setPhase3Counts(p3);
        const activeOrPaused =
          sessions.find(
            (s) => s.session_status === 'recording' || s.session_status === 'paused',
          ) ?? null;
        setUnfinishedSession(activeOrPaused);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Failed to load dashboard counts.');
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const totalPlacesAdded =
    (snapshot?.publishedLocations ?? 0) + (snapshot?.draftLocations ?? 0);

  const progressCards = [
    { label: 'Places Added', value: totalPlacesAdded },
    { label: 'Places Published', value: snapshot?.publishedLocations ?? 0 },
    { label: 'Walking Paths Recorded', value: phase3Counts?.recordedSegments ?? 0 },
    {
      label: 'Sessions Awaiting Review',
      value: phase3Counts?.pendingReviewSessions ?? 0,
    },
  ];

  const resumeSessionId = recoveryBuffer?.sessionId ?? unfinishedSession?.id ?? null;
  const resumeSessionTitle =
    recoveryBuffer?.surveyName ?? unfinishedSession?.survey_name ?? 'Campus Mapping Walk';

  return (
    <AdminLayout
      title="Admin Home"
      subtitle="University of Africa, Toru-Orua campus navigation workspace"
    >
      {error ? (
        <div
          role="alert"
          className="mb-5 rounded-[var(--radius-card)] border border-[#ED2637]/30 bg-[#FDECEE] p-4 text-sm text-[#ED2637]"
        >
          {error}
        </div>
      ) : null}

      {/* Focused Welcome Hero + Single Dominant Primary CTA */}
      <section className="rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white p-6 sm:p-8 shadow-[var(--shadow-card)]">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="max-w-xl">
            <h2 className="text-2xl sm:text-3xl font-bold text-[#17231E]">
              Welcome back, Admin.
            </h2>
            <p className="mt-2 text-sm sm:text-base text-[#43554D] leading-relaxed">
              Manage campus places and help everyone find their way around UAT.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <Link
              to="/admin-nav/field-mapping/new"
              data-tour-target="admin-start-mapping"
              className="inline-flex min-h-[50px] items-center justify-center gap-2.5 rounded-[var(--radius-control)] bg-[#205A3E] px-6 py-3 text-sm sm:text-base font-semibold text-white shadow-sm hover:bg-[#184730] transition-colors"
            >
              <Compass className="h-5 w-5 shrink-0" aria-hidden="true" />
              <span>Start Campus Mapping</span>
            </Link>

            <button
              type="button"
              onClick={() => setTourOpen(true)}
              className="inline-flex min-h-[46px] items-center gap-1.5 rounded-[var(--radius-control)] border border-[#C3D2C8] bg-white px-4 py-2 text-xs font-semibold text-[#17231E] hover:bg-[#F3F7F4] cursor-pointer"
            >
              <Sparkles className="h-4 w-4 text-[#39865F]" aria-hidden="true" />
              <span>Take Tour</span>
            </button>
          </div>
        </div>
      </section>

      {/* Continue Unfinished Mapping Session Prompt */}
      {resumeSessionId ? (
        <section className="mt-5 rounded-[var(--radius-card)] border border-[#ED2637]/35 bg-[#FDECEE] p-5">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <AlertTriangle
                className="mt-0.5 h-5 w-5 text-[#ED2637] shrink-0"
                aria-hidden="true"
              />
              <div>
                <h3 className="text-sm font-bold text-[#17231E]">
                  Continue Your Mapping Session: {resumeSessionTitle}
                </h3>
                <p className="mt-1 text-xs text-[#43554D]">
                  {recoveryBuffer
                    ? `${recoveryBuffer.points.length} walking points saved on this device (${Math.round(
                        recoveryBuffer.recordedDistanceMeters,
                      )} m walked). Resume to finish or review.`
                    : 'You have an unfinished mapping walk ready to resume or review.'}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <Link
                to={`/admin-nav/field-mapping/session/${resumeSessionId}`}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-[var(--radius-control)] bg-[#205A3E] px-4 py-2 text-xs font-semibold text-white hover:bg-[#184730]"
              >
                <Play className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Continue Session</span>
              </Link>
              <Link
                to={`/admin-nav/field-mapping/review/${resumeSessionId}`}
                className="inline-flex min-h-[44px] items-center rounded-[var(--radius-control)] border border-[#C3D2C8] bg-white px-3.5 py-2 text-xs font-semibold text-[#17231E] hover:bg-[#F3F7F4]"
              >
                Review &amp; Finish
              </Link>
              {recoveryBuffer ? (
                <button
                  type="button"
                  onClick={() => {
                    clearSurveyRecoverySnapshot(user?.id);
                    setRecoveryBuffer(null);
                  }}
                  className="inline-flex min-h-[44px] items-center gap-1 rounded-[var(--radius-control)] border border-[#ED2637]/30 bg-white px-3 py-2 text-xs font-semibold text-[#ED2637] hover:bg-[#FDECEE] cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Discard Local Copy</span>
                </button>
              ) : null}
            </div>
          </div>
        </section>
      ) : null}

      {/* Simple Progress Summary */}
      <section className="mt-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        {progressCards.map((card) => (
          <div
            key={card.label}
            className="rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white p-5 shadow-[var(--shadow-card)]"
          >
            <p className="text-xs font-medium text-[#61736B]">{card.label}</p>
            <p className="mt-2 text-2xl sm:text-3xl font-bold tabular-nums text-[#17231E]">
              {loading ? '—' : card.value}
            </p>
          </div>
        ))}
      </section>

      {/* Clear Secondary Actions */}
      <section className="mt-8">
        <h2 className="text-sm font-semibold text-[#17231E]">Quick Workspace Tasks</h2>
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <Link
            to="/admin-nav/locations"
            className="flex min-h-[60px] items-center gap-3 rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white p-4 hover:border-[#205A3E] transition-colors"
          >
            <MapPin className="h-5 w-5 text-[#205A3E] shrink-0" aria-hidden="true" />
            <div>
              <p className="text-sm font-semibold text-[#17231E]">Manage Places</p>
              <p className="text-xs text-[#61736B]">View buildings, rooms, and statuses</p>
            </div>
          </Link>

          <Link
            to="/admin-nav/faculties"
            className="flex min-h-[60px] items-center gap-3 rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white p-4 hover:border-[#205A3E] transition-colors"
          >
            <Building2 className="h-5 w-5 text-[#39865F] shrink-0" aria-hidden="true" />
            <div>
              <p className="text-sm font-semibold text-[#17231E]">Faculties &amp; Departments</p>
              <p className="text-xs text-[#61736B]">Check which academic units need mapping</p>
            </div>
          </Link>

          <Link
            to="/admin-nav/media?tab=landing"
            className="flex min-h-[60px] items-center gap-3 rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white p-4 hover:border-[#205A3E] transition-colors"
          >
            <ImageIcon className="h-5 w-5 text-[#39865F] shrink-0" aria-hidden="true" />
            <div>
              <p className="text-sm font-semibold text-[#17231E]">Website Images</p>
              <p className="text-xs text-[#61736B]">Upload hero banner, crest, and place photos</p>
            </div>
          </Link>

          <Link
            to="/admin-nav/review"
            className="flex min-h-[60px] items-center gap-3 rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white p-4 hover:border-[#205A3E] transition-colors"
          >
            <CheckSquare className="h-5 w-5 text-[#205A3E] shrink-0" aria-hidden="true" />
            <div>
              <p className="text-sm font-semibold text-[#17231E]">Review &amp; Publish</p>
              <p className="text-xs text-[#61736B]">Approve draft places and walked paths</p>
            </div>
          </Link>

          <Link
            to="/map"
            className="flex min-h-[60px] items-center gap-3 rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white p-4 hover:border-[#205A3E] transition-colors"
          >
            <ExternalLink className="h-5 w-5 text-[#39865F] shrink-0" aria-hidden="true" />
            <div>
              <p className="text-sm font-semibold text-[#17231E]">View Public Map</p>
              <p className="text-xs text-[#61736B]">See what students and visitors see</p>
            </div>
          </Link>

          <Link
            to="/admin-nav/help"
            className="flex min-h-[60px] items-center gap-3 rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white p-4 hover:border-[#205A3E] transition-colors"
          >
            <HelpCircle className="h-5 w-5 text-[#205A3E] shrink-0" aria-hidden="true" />
            <div>
              <p className="text-sm font-semibold text-[#17231E]">Help &amp; Tutorial</p>
              <p className="text-xs text-[#61736B]">Step-by-step campus mapping guide</p>
            </div>
          </Link>
        </div>
      </section>

      {/* Recently Updated Places */}
      {snapshot && snapshot.recentLocations.length > 0 ? (
        <section className="mt-8 rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white p-5 shadow-[var(--shadow-card)]">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-[#17231E]">Recently Updated Places</h2>
            <Link
              to="/admin-nav/locations"
              className="text-xs font-semibold text-[#205A3E] hover:underline"
            >
              See all places
            </Link>
          </div>
          <ul className="mt-4 divide-y divide-[#DCE5DF]">
            {snapshot.recentLocations.slice(0, 5).map((loc) => (
              <li key={loc.id} className="py-3 first:pt-0 last:pb-0">
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <Link
                      to={`/admin-nav/locations/${loc.id}`}
                      className="text-sm font-semibold text-[#17231E] hover:text-[#205A3E] truncate block"
                    >
                      {loc.name}
                    </Link>
                    <p className="text-xs text-[#61736B]">
                      {loc.publication_status === 'published'
                        ? 'Live on public map'
                        : loc.verification_status === 'verified'
                          ? 'Verified · ready to publish'
                          : 'Draft'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => navigate(`/admin-nav/field-mapping/new?locationId=${loc.id}`)}
                    className="shrink-0 rounded-[var(--radius-control)] border border-[#DCE5DF] px-3 py-1.5 text-xs font-semibold text-[#205A3E] hover:bg-[#F3F7F4] cursor-pointer"
                  >
                    Map This Place
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {/* 10-Step Quick-Start Summary Card */}
      <section className="mt-8 rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white p-5 shadow-[var(--shadow-card)]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-[#17231E]">
              Quick-Start Field Mapping Checklist
            </h2>
            <p className="text-xs text-[#61736B]">
              Stand at a building entrance outdoors, follow these 10 steps, and publish verified campus routes.
            </p>
          </div>
          <Link
            to="/admin-nav/help"
            className="text-xs font-semibold text-[#205A3E] hover:underline"
          >
            Full Guide &amp; Troubleshooting →
          </Link>
        </div>
        <ol className="mt-4 grid grid-cols-1 gap-2 text-xs text-[#43554D] sm:grid-cols-2 lg:grid-cols-5">
          {[
            '1. Enable Precise Location outdoors',
            '2. Open Start Campus Mapping',
            '3. Check Device Readiness',
            '4. Mark starting place & snap photo',
            '5. Save Place & Start Walking',
            '6. Walk along real footpaths',
            '7. Tap Mark This Place at stops',
            '8. Mark junctions in More Options',
            '9. Tap Finish Mapping & check gaps',
            '10. Approve & Publish to Public Map',
          ].map((step) => (
            <li
              key={step}
              className="rounded-md border border-[#DCE5DF] bg-[#F8FAF9] px-3 py-2 font-medium text-[#17231E]"
            >
              {step}
            </li>
          ))}
        </ol>
      </section>

      <GuidedTourDialog
        open={tourOpen}
        steps={ADMIN_GUIDED_TOUR_STEPS}
        tourLabel="Admin Quick Tour"
        onClose={() => {
          markTourCompleted(ADMIN_TOUR_STORAGE_KEY);
          setTourOpen(false);
        }}
        onComplete={() => {
          markTourCompleted(ADMIN_TOUR_STORAGE_KEY);
          setTourOpen(false);
        }}
      />
    </AdminLayout>
  );
}

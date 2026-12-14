import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Building2,
  CheckSquare,
  Compass,
  GraduationCap,
  Image as ImageIcon,
  Map,
  Plus,
} from 'lucide-react';
import { AdminLayout } from '../../components/admin/AdminLayout';
import {
  fetchAdminDashboardSnapshot,
  type AdminDashboardSnapshot,
} from '../../lib/services/adminDataService';
import { fetchPhase3DashboardCounts } from '../../lib/services/fieldSurveyService';

export function AdminDashboardPage() {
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
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void Promise.all([fetchAdminDashboardSnapshot(), fetchPhase3DashboardCounts()])
      .then(([data, p3]) => {
        if (!active) return;
        setSnapshot(data);
        setPhase3Counts(p3);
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

  const statCards = [
    { label: 'Published Locations', value: snapshot?.publishedLocations ?? 0 },
    { label: 'Draft Locations', value: snapshot?.draftLocations ?? 0 },
    { label: 'Awaiting Verification', value: snapshot?.awaitingReviewLocations ?? 0 },
    { label: 'Active Faculties', value: snapshot?.activeFaculties ?? 0 },
    { label: 'Active Departments', value: snapshot?.activeDepartments ?? 0 },
    { label: 'Uploaded Photographs', value: snapshot?.uploadedPhotos ?? 0 },
    { label: 'Field Surveys', value: phase3Counts?.surveySessions ?? 0 },
    { label: 'Published Walkways', value: phase3Counts?.publishedEdges ?? 0 },
    { label: 'Graph Nodes', value: phase3Counts?.navigationNodes ?? 0 },
    { label: 'Pending Survey Reviews', value: phase3Counts?.pendingReviewSessions ?? 0 },
  ];

  const isDatabaseEmpty =
    snapshot &&
    snapshot.publishedLocations === 0 &&
    snapshot.draftLocations === 0;

  return (
    <AdminLayout
      title="Administrator Dashboard"
      subtitle="Live overview of University of Africa, Toru-Orua campus records"
    >
      {error ? (
        <div className="mb-6 rounded-[var(--radius-card)] border border-[#ED2637]/30 bg-[#FDECEE] p-4 text-sm text-[#ED2637]">
          {error}
        </div>
      ) : null}

      {/* Real Supabase Counts */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
        {statCards.map((card) => (
          <div
            key={card.label}
            className="rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white p-4 shadow-[var(--shadow-card)]"
          >
            <p className="text-xs text-[#61736B]">{card.label}</p>
            <p className="mt-2 text-2xl font-bold tabular-nums text-[#17231E]">
              {loading ? '—' : card.value}
            </p>
          </div>
        ))}
      </div>

      {/* Onboarding Empty State when no locations exist yet */}
      {!loading && isDatabaseEmpty ? (
        <div className="mt-6 rounded-[var(--radius-card)] border border-[#39865F]/40 bg-white p-6 shadow-[var(--shadow-card)]">
          <h2 className="text-base font-bold text-[#17231E]">
            Your campus database is ready for field data
          </h2>
          <p className="mt-1.5 text-sm text-[#43554D] max-w-2xl leading-relaxed">
            Start by setting the verified Toru-Orua campus center in Settings, adding real
            faculties and departments, and capturing verified building coordinates using the Map
            Editor or New Location form.
          </p>
          <div className="mt-4 flex flex-wrap gap-3">
            <Link
              to="/admin-nav/locations/new"
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-[var(--radius-control)] bg-[#205A3E] px-4 py-2 text-xs font-semibold text-white hover:bg-[#184730]"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Add First Location</span>
            </Link>
            <Link
              to="/admin-nav/settings"
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-[var(--radius-control)] border border-[#DCE5DF] bg-white px-4 py-2 text-xs font-semibold text-[#17231E] hover:bg-[#F3F7F4]"
            >
              <span>Configure Campus Center</span>
            </Link>
          </div>
        </div>
      ) : null}

      {/* Quick Actions */}
      <div className="mt-8">
        <h2 className="text-sm font-semibold text-[#17231E]">Quick Actions</h2>
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Link
            to="/admin-nav/locations/new"
            className="flex items-center gap-3 rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white p-4 hover:border-[#39865F]"
          >
            <Plus className="h-5 w-5 text-[#205A3E]" aria-hidden="true" />
            <span className="text-sm font-semibold text-[#17231E]">Add Location</span>
          </Link>
          <Link
            to="/admin-nav/faculties"
            className="flex items-center gap-3 rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white p-4 hover:border-[#39865F]"
          >
            <Building2 className="h-5 w-5 text-[#39865F]" aria-hidden="true" />
            <span className="text-sm font-semibold text-[#17231E]">Add Faculty</span>
          </Link>
          <Link
            to="/admin-nav/departments"
            className="flex items-center gap-3 rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white p-4 hover:border-[#39865F]"
          >
            <GraduationCap className="h-5 w-5 text-[#39865F]" aria-hidden="true" />
            <span className="text-sm font-semibold text-[#17231E]">Add Department</span>
          </Link>
          <Link
            to="/admin-nav/map-editor"
            className="flex items-center gap-3 rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white p-4 hover:border-[#39865F]"
          >
            <Map className="h-5 w-5 text-[#ED2637]" aria-hidden="true" />
            <span className="text-sm font-semibold text-[#17231E]">Open Map Editor</span>
          </Link>
          <Link
            to="/admin-nav/review"
            className="flex items-center gap-3 rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white p-4 hover:border-[#39865F]"
          >
            <CheckSquare className="h-5 w-5 text-[#205A3E]" aria-hidden="true" />
            <span className="text-sm font-semibold text-[#17231E]">Review Locations</span>
          </Link>
          <Link
            to="/admin-nav/media"
            className="flex items-center gap-3 rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white p-4 hover:border-[#39865F]"
          >
            <ImageIcon className="h-5 w-5 text-[#39865F]" aria-hidden="true" />
            <span className="text-sm font-semibold text-[#17231E]">Upload Photographs</span>
          </Link>
          <Link
            to="/admin-nav/field-mapping/new"
            className="flex items-center justify-between gap-3 rounded-[var(--radius-card)] border border-[#205A3E]/30 bg-[#E6EFE9] p-4 hover:border-[#205A3E]"
          >
            <span className="inline-flex items-center gap-3">
              <Compass className="h-5 w-5 text-[#205A3E]" aria-hidden="true" />
              <span className="text-sm font-semibold text-[#17231E]">Start GPS Survey</span>
            </span>
          </Link>
          <Link
            to="/admin-nav/routes"
            className="flex items-center justify-between gap-3 rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white p-4 hover:border-[#39865F]"
          >
            <span className="inline-flex items-center gap-3">
              <Map className="h-5 w-5 text-[#39865F]" aria-hidden="true" />
              <span className="text-sm font-semibold text-[#17231E]">Pedestrian Graph</span>
            </span>
          </Link>
        </div>
      </div>

      {/* Recent Facilities & Recent Activity */}
      <div className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white p-5 shadow-[var(--shadow-card)]">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-[#17231E]">Recently Updated Facilities</h2>
            <Link
              to="/admin-nav/locations"
              className="text-xs font-semibold text-[#205A3E] hover:underline"
            >
              View all
            </Link>
          </div>

          {!snapshot?.recentLocations.length ? (
            <p className="mt-4 text-sm text-[#61736B]">No locations recorded yet.</p>
          ) : (
            <ul className="mt-4 divide-y divide-[#DCE5DF]">
              {snapshot.recentLocations.map((loc) => (
                <li key={loc.id} className="py-3 first:pt-0 last:pb-0">
                  <Link
                    to={`/admin-nav/locations/${loc.id}`}
                    className="flex items-center justify-between gap-3 hover:text-[#205A3E]"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#17231E] truncate">
                        {loc.name}
                      </p>
                      <p className="text-xs text-[#61736B]">
                        {loc.publication_status} · {loc.verification_status}
                      </p>
                    </div>
                    <span className="text-xs text-[#43554D] shrink-0">
                      {new Date(loc.updated_at).toLocaleDateString()}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white p-5 shadow-[var(--shadow-card)]">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-[#17231E]">Recent Administrative Activity</h2>
            <Link
              to="/admin-nav/activity"
              className="text-xs font-semibold text-[#205A3E] hover:underline"
            >
              View log
            </Link>
          </div>

          {!snapshot?.recentLogs.length ? (
            <p className="mt-4 text-sm text-[#61736B]">No audit activity logged yet.</p>
          ) : (
            <ul className="mt-4 divide-y divide-[#DCE5DF]">
              {snapshot.recentLogs.map((log) => (
                <li key={log.id} className="py-3 first:pt-0 last:pb-0 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[#17231E]">{log.action}</span>
                    <span className="text-[#61736B] tabular-nums">
                      {new Date(log.created_at).toLocaleString()}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[#43554D]">
                    {log.actor_email ?? 'System'} · {log.entity_type}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </AdminLayout>
  );
}

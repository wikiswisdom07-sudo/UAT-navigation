import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Compass, Play, Search } from 'lucide-react';
import { AdminLayout } from '../../components/admin/AdminLayout';
import {
  fetchSurveySessionsAdmin,
  type SurveySessionRow,
} from '../../lib/services/fieldSurveyService';
import type { SurveySessionStatus } from '../../lib/supabase/schema.types';

const STATUS_OPTIONS: Array<{ value: 'all' | SurveySessionStatus; label: string }> = [
  { value: 'all', label: 'All Statuses' },
  { value: 'draft', label: 'Draft' },
  { value: 'recording', label: 'Recording' },
  { value: 'paused', label: 'Paused' },
  { value: 'completed', label: 'Completed' },
  { value: 'awaiting_review', label: 'Awaiting Review' },
  { value: 'verified', label: 'Verified' },
  { value: 'archived', label: 'Archived' },
];

export function AdminFieldSurveyHistoryPage() {
  const [sessions, setSessions] = useState<SurveySessionRow[]>([]);
  const [statusFilter, setStatusFilter] = useState<'all' | SurveySessionStatus>('all');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void fetchSurveySessionsAdmin()
      .then((rows) => {
        if (!active) return;
        setSessions(rows);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Failed to load survey history.');
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return sessions.filter((s) => {
      if (statusFilter !== 'all' && s.session_status !== statusFilter) return false;
      if (!q) return true;
      return (
        s.survey_name.toLowerCase().includes(q) ||
        (s.notes?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [sessions, statusFilter, search]);

  return (
    <AdminLayout
      title="Field Survey History"
      subtitle="Audit recorded GPS walks, resume incomplete surveys, or review tracks before publishing"
    >
      <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-1 flex-col gap-3 sm:flex-row">
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#61736B]"
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search survey sessions..."
              className="min-h-[42px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] bg-white pl-9 pr-3 text-sm"
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | SurveySessionStatus)}
            aria-label="Filter by session status"
            className="min-h-[42px] rounded-[var(--radius-control)] border border-[#C3D2C8] bg-white px-3 text-sm"
          >
            {STATUS_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        <Link
          to="/admin-nav/field-mapping/new"
          className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-[var(--radius-control)] bg-[#205A3E] px-4 py-2 text-xs font-semibold text-white hover:bg-[#184730]"
        >
          <Compass className="h-4 w-4" aria-hidden="true" />
          <span>New Survey</span>
        </Link>
      </div>

      {error ? (
        <div className="mb-4 rounded-[var(--radius-control)] border border-[#ED2637]/30 bg-[#FDECEE] p-3 text-xs text-[#ED2637]">
          {error}
        </div>
      ) : null}

      <div className="overflow-hidden rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white shadow-[var(--shadow-card)]">
        {loading ? (
          <p className="p-6 text-sm text-[#61736B]">Loading survey sessions...</p>
        ) : filtered.length === 0 ? (
          <p className="p-6 text-sm text-[#61736B]">No survey sessions match your filter.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#DCE5DF] bg-[#F3F7F4] font-semibold text-[#43554D]">
                <tr>
                  <th className="px-4 py-3">Survey Name</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Distance</th>
                  <th className="px-4 py-3">Points / Stops / Gaps</th>
                  <th className="px-4 py-3">Started</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#DCE5DF]">
                {filtered.map((s) => (
                  <tr key={s.id} className="hover:bg-[#F3F7F4]/50">
                    <td className="px-4 py-3 font-semibold text-[#17231E]">{s.survey_name}</td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-block rounded-md border px-2 py-0.5 font-medium ${
                          s.session_status === 'verified'
                            ? 'border-[#39865F]/40 bg-[#E6EFE9] text-[#205A3E]'
                            : s.session_status === 'archived'
                              ? 'border-[#ED2637]/40 bg-[#FDECEE] text-[#ED2637]'
                              : 'border-[#DCE5DF] bg-[#F3F7F4] text-[#43554D]'
                        }`}
                      >
                        {s.session_status}
                      </span>
                    </td>
                    <td className="px-4 py-3 tabular-nums">
                      {Math.round(Number(s.recorded_distance_meters))} m
                    </td>
                    <td className="px-4 py-3 tabular-nums">
                      {s.point_count} pts · {s.checkpoint_count} stops · {s.gap_count} gaps
                    </td>
                    <td className="px-4 py-3 tabular-nums text-[#61736B]">
                      {new Date(s.started_at).toLocaleString()}
                    </td>
                    <td className="px-4 py-3 text-right space-x-2 whitespace-nowrap">
                      {s.session_status === 'recording' || s.session_status === 'paused' ? (
                        <Link
                          to={`/admin-nav/field-mapping/session/${s.id}`}
                          className="inline-flex items-center gap-1 rounded bg-[#205A3E] px-2.5 py-1 text-white font-medium"
                        >
                          <Play className="h-3 w-3" />
                          <span>Resume</span>
                        </Link>
                      ) : null}
                      <Link
                        to={`/admin-nav/field-mapping/review/${s.id}`}
                        className="inline-flex items-center rounded border border-[#C3D2C8] bg-white px-2.5 py-1 font-medium text-[#17231E] hover:bg-[#F3F7F4]"
                      >
                        Inspect
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </AdminLayout>
  );
}

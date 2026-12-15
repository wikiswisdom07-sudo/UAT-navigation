import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, CheckCircle2, Compass, Edit3, Footprints } from 'lucide-react';
import { AdminLayout } from '../../components/admin/AdminLayout';
import { useAdminAuth } from '../../context/AdminAuthContext';
import {
  fetchAdminReferenceData,
  saveLocationAdmin,
} from '../../lib/services/adminDataService';
import {
  fetchSurveySessionsAdmin,
  type SurveySessionRow,
} from '../../lib/services/fieldSurveyService';
import type { Database } from '../../lib/supabase/schema.types';
import { getPublishValidationErrors } from '../../lib/validation/locationValidation';

type LocationRow = Database['public']['Tables']['campus_locations']['Row'];

export function AdminReviewPage() {
  const { user, membership } = useAdminAuth();
  const canPublish =
    membership?.role === 'super_admin' || membership?.role === 'reviewer';

  const [locations, setLocations] = useState<LocationRow[]>([]);
  const [sessions, setSessions] = useState<SurveySessionRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadQueue = async () => {
    setLoading(true);
    try {
      const [ref, sessionList] = await Promise.all([
        fetchAdminReferenceData(),
        fetchSurveySessionsAdmin().catch(() => [] as SurveySessionRow[]),
      ]);
      setLocations(
        ref.locations.filter(
          (l) =>
            l.publication_status !== 'archived' &&
            (l.publication_status === 'draft' || l.verification_status !== 'verified'),
        ),
      );
      setSessions(
        sessionList.filter(
          (s) =>
            s.session_status === 'awaiting_review' ||
            s.session_status === 'completed' ||
            s.session_status === 'paused',
        ),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load items awaiting review.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadQueue();
  }, []);

  const handleVerifyAndPublish = async (loc: LocationRow) => {
    if (!user || !canPublish) return;
    setError(null);
    setNotice(null);

    const checkErrors = getPublishValidationErrors({
      name: loc.name,
      campusId: loc.campus_id,
      categoryId: loc.category_id,
      latitude: loc.latitude,
      longitude: loc.longitude,
      parentLocationId: loc.parent_location_id,
      verificationStatus: 'verified',
    });

    if (checkErrors.length > 0) {
      setError(`Cannot publish "${loc.name}": ${checkErrors.join(' ')}`);
      return;
    }

    try {
      await saveLocationAdmin(
        {
          id: loc.id,
          campus_id: loc.campus_id,
          category_id: loc.category_id,
          faculty_id: loc.faculty_id,
          department_id: loc.department_id,
          parent_location_id: loc.parent_location_id,
          name: loc.name,
          slug: loc.slug,
          alt_names: loc.alt_names,
          description: loc.description,
          latitude: loc.latitude,
          longitude: loc.longitude,
          floor_info: loc.floor_info,
          room_number: loc.room_number,
          entrance_instructions: loc.entrance_instructions,
          accessibility_notes: loc.accessibility_notes,
          opening_hours: loc.opening_hours,
          public_contact: loc.public_contact,
          survey_accuracy_meters: loc.survey_accuracy_meters,
          collection_method: loc.collection_method,
          coordinate_provenance: loc.coordinate_provenance,
          verification_status: 'verified',
          verification_notes: loc.verification_notes,
          publication_status: 'published',
        },
        user.id,
      );
      setNotice(`Verified and published "${loc.name}" on the public campus map.`);
      await loadQueue();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to publish.');
    }
  };

  const nothingPending = locations.length === 0 && sessions.length === 0;

  return (
    <AdminLayout
      title="Review & Publish"
      subtitle="Check newly recorded walking paths and draft campus places before making them live for students and visitors"
    >
      {!canPublish ? (
        <div className="mb-5 rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white p-4 text-xs text-[#43554D]">
          You are signed in as a <strong>Campus Mapper</strong>. You can inspect pending places
          and mapping walks; a Reviewer or Super Administrator is required to publish updates.
        </div>
      ) : null}

      {error ? (
        <div className="mb-4 rounded-[var(--radius-control)] border border-[#ED2637]/30 bg-[#FDECEE] p-3 text-xs text-[#ED2637]">
          {error}
        </div>
      ) : null}

      {notice ? (
        <div className="mb-4 rounded-[var(--radius-control)] border border-[#39865F]/30 bg-[#E6EFE9] p-3 text-xs text-[#205A3E]">
          {notice}
        </div>
      ) : null}

      {loading ? (
        <div className="rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white p-8 text-sm text-[#61736B]">
          Loading items awaiting review...
        </div>
      ) : nothingPending ? (
        <div className="rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white p-8 text-center">
          <p className="text-base font-bold text-[#17231E]">Everything is up to date</p>
          <p className="mt-1 text-sm text-[#43554D]">
            There are no pending mapping walks or draft places waiting to be published.
          </p>
          <div className="mt-5 flex justify-center gap-3">
            <Link
              to="/admin-nav/field-mapping/new"
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-[var(--radius-control)] bg-[#205A3E] px-4 text-xs font-semibold text-white"
            >
              <Compass className="h-4 w-4" aria-hidden="true" />
              <span>Start Campus Mapping</span>
            </Link>
          </div>
        </div>
      ) : (
        <div className="space-y-8">
          {/* Mapping Walks Awaiting Review */}
          {sessions.length > 0 ? (
            <section className="space-y-3">
              <div className="flex items-center gap-2">
                <Footprints className="h-4 w-4 text-[#205A3E]" aria-hidden="true" />
                <h2 className="text-base font-bold text-[#17231E]">
                  Mapping Walks Ready for Review ({sessions.length})
                </h2>
              </div>

              <div className="space-y-3">
                {sessions.map((s) => (
                  <div
                    key={s.id}
                    className="flex flex-col gap-4 rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white p-5 shadow-[var(--shadow-card)] sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="space-y-1">
                      <p className="text-xs font-semibold text-[#205A3E]">
                        {s.session_status === 'paused' ? 'Paused walk' : 'Ready to review & publish'}
                      </p>
                      <h3 className="text-base font-bold text-[#17231E]">{s.survey_name}</h3>
                      <p className="text-xs text-[#43554D] tabular-nums">
                        {Math.round(Number(s.recorded_distance_meters))} m walked ·{' '}
                        {s.checkpoint_count} places marked
                        {s.gap_count > 0 ? ` · ${s.gap_count} signal pause(s)` : ''}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {s.session_status === 'paused' ? (
                        <Link
                          to={`/admin-nav/field-mapping/session/${s.id}`}
                          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-[var(--radius-control)] border border-[#205A3E] bg-[#E6EFE9] px-3.5 py-2 text-xs font-semibold text-[#205A3E]"
                        >
                          <span>Continue Walk</span>
                        </Link>
                      ) : null}
                      <Link
                        to={`/admin-nav/field-mapping/review/${s.id}`}
                        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-[var(--radius-control)] bg-[#205A3E] px-4 py-2 text-xs font-semibold text-white hover:bg-[#184730]"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Review &amp; Publish Walk</span>
                      </Link>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          ) : null}

          {/* Draft Campus Places */}
          {locations.length > 0 ? (
            <section className="space-y-3">
              <h2 className="text-base font-bold text-[#17231E]">
                Draft Campus Places ({locations.length})
              </h2>

              <div className="space-y-3">
                {locations.map((loc) => {
                  const missingGeometry =
                    (loc.latitude === null || loc.longitude === null) && !loc.parent_location_id;

                  return (
                    <div
                      key={loc.id}
                      className="flex flex-col gap-4 rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white p-5 shadow-[var(--shadow-card)] sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2 text-xs text-[#61736B]">
                          <span className="font-semibold text-[#205A3E]">
                            {loc.publication_status === 'published' ? 'Published' : 'Draft'}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>
                            {missingGeometry
                              ? 'Needs location'
                              : loc.verification_status === 'verified'
                                ? 'Verified'
                                : 'Ready for review'}
                          </span>
                        </div>

                        <h3 className="text-base font-bold text-[#17231E]">{loc.name}</h3>

                        {missingGeometry ? (
                          <p className="inline-flex items-center gap-1 text-xs text-[#ED2637]">
                            <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>
                              Needs a mapped location or parent building before publishing.
                            </span>
                          </p>
                        ) : null}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {missingGeometry ? (
                          <Link
                            to={`/admin-nav/field-mapping/new?locationId=${loc.id}`}
                            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-[var(--radius-control)] border border-[#205A3E] bg-[#E6EFE9] px-3 py-1.5 text-xs font-semibold text-[#205A3E]"
                          >
                            <Compass className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Capture Location</span>
                          </Link>
                        ) : null}

                        <Link
                          to={`/admin-nav/locations/${loc.id}`}
                          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-[var(--radius-control)] border border-[#DCE5DF] px-3 py-1.5 text-xs font-medium text-[#17231E] hover:bg-[#F3F7F4]"
                        >
                          <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Edit Details</span>
                        </Link>

                        {canPublish ? (
                          <button
                            type="button"
                            disabled={missingGeometry}
                            onClick={() => void handleVerifyAndPublish(loc)}
                            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-[var(--radius-control)] bg-[#205A3E] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#184730] disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Approve &amp; Publish</span>
                          </button>
                        ) : null}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          ) : null}
        </div>
      )}
    </AdminLayout>
  );
}

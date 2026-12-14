import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, CheckCircle2, Edit3 } from 'lucide-react';
import { AdminLayout } from '../../components/admin/AdminLayout';
import { useAdminAuth } from '../../context/AdminAuthContext';
import {
  fetchAdminReferenceData,
  saveLocationAdmin,
} from '../../lib/services/adminDataService';
import type { Database } from '../../lib/supabase/schema.types';
import { getPublishValidationErrors } from '../../lib/validation/locationValidation';

type LocationRow = Database['public']['Tables']['campus_locations']['Row'];

export function AdminReviewPage() {
  const { user, membership } = useAdminAuth();
  const canPublish =
    membership?.role === 'super_admin' || membership?.role === 'reviewer';

  const [locations, setLocations] = useState<LocationRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadQueue = async () => {
    setLoading(true);
    try {
      const ref = await fetchAdminReferenceData();
      setLocations(
        ref.locations.filter(
          (l) =>
            l.publication_status !== 'archived' &&
            (l.publication_status === 'draft' || l.verification_status !== 'verified'),
        ),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load review queue.');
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
      setNotice(`Verified and published "${loc.name}".`);
      await loadQueue();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to publish.');
    }
  };

  return (
    <AdminLayout
      title="Review & Publication Queue"
      subtitle="Verify field coordinates and building details before publishing to students and visitors"
    >
      {!canPublish ? (
        <div className="mb-5 rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white p-4 text-xs text-[#43554D]">
          You are signed in as a <strong>Campus Mapper</strong>. You can inspect pending records
          and edit drafts; only Reviewers and Super Administrators can publish locations.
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
          Loading review queue...
        </div>
      ) : locations.length === 0 ? (
        <div className="rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white p-8 text-center">
          <p className="text-base font-bold text-[#17231E]">Queue is clear</p>
          <p className="mt-1 text-sm text-[#43554D]">
            All non-archived campus locations are verified and published.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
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
                      {loc.publication_status}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{loc.verification_status}</span>
                    {loc.collection_method ? (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{loc.collection_method}</span>
                      </>
                    ) : null}
                  </div>

                  <h2 className="text-base font-bold text-[#17231E]">{loc.name}</h2>

                  {loc.coordinate_provenance ? (
                    <p className="text-xs text-[#43554D]">
                      Provenance: {loc.coordinate_provenance}
                    </p>
                  ) : null}

                  {missingGeometry ? (
                    <p className="inline-flex items-center gap-1 text-xs text-[#ED2637]">
                      <AlertCircle className="h-3.5 w-3.5" />
                      <span>
                        Missing coordinates and parent building — cannot be published yet.
                      </span>
                    </p>
                  ) : null}
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <Link
                    to={`/admin-nav/locations/${loc.id}`}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-[var(--radius-control)] border border-[#DCE5DF] px-3 py-1.5 text-xs font-medium text-[#17231E] hover:bg-[#F3F7F4]"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                    <span>Inspect &amp; Edit</span>
                  </Link>

                  {canPublish ? (
                    <button
                      type="button"
                      disabled={missingGeometry}
                      onClick={() => void handleVerifyAndPublish(loc)}
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-[var(--radius-control)] bg-[#205A3E] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#184730] disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      <span>Verify &amp; Publish</span>
                    </button>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </AdminLayout>
  );
}

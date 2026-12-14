import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Camera, CheckCircle2, Star, Trash2, Upload } from 'lucide-react';
import { AdminLayout } from '../../components/admin/AdminLayout';
import { Button } from '../../components/ui/Button';
import { useAdminAuth } from '../../context/AdminAuthContext';
import {
  deletePhotoAdmin,
  fetchAdminReferenceData,
  fetchAllPhotosAdmin,
  publishCampusPhotoAdmin,
  setPrimaryPhotoAdmin,
  uploadCampusPhotoAdmin,
} from '../../lib/services/adminDataService';
import type { Database, PhotoType } from '../../lib/supabase/schema.types';

type LocationRow = Database['public']['Tables']['campus_locations']['Row'];
type PhotoItem = Database['public']['Tables']['location_photos']['Row'] & {
  previewUrl: string | null;
  locationName: string;
};

export function AdminMediaPage() {
  const { user, membership } = useAdminAuth();
  const canPublish =
    membership?.role === 'super_admin' || membership?.role === 'reviewer';

  const [locations, setLocations] = useState<LocationRow[]>([]);
  const [photos, setPhotos] = useState<PhotoItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [filterLocationId, setFilterLocationId] = useState('all');
  const [filterStatus, setFilterStatus] = useState('all');

  const [targetLocationId, setTargetLocationId] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [altText, setAltText] = useState('');
  const [caption, setCaption] = useState('');
  const [photoType, setPhotoType] = useState<PhotoType>('exterior');
  const [source, setSource] = useState('');
  const [authorization, setAuthorization] = useState('');

  const loadMedia = async () => {
    setLoading(true);
    setError(null);
    try {
      const [ref, allPhotos] = await Promise.all([
        fetchAdminReferenceData(),
        fetchAllPhotosAdmin(),
      ]);
      setLocations(ref.locations);
      setPhotos(allPhotos);
      if (!targetLocationId && ref.locations[0]) {
        setTargetLocationId(ref.locations[0].id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load campus photographs.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadMedia();
  }, []);

  const filteredPhotos = useMemo(() => {
    return photos.filter((p) => {
      if (filterLocationId !== 'all' && p.location_id !== filterLocationId) return false;
      if (filterStatus !== 'all' && p.publication_status !== filterStatus) return false;
      return true;
    });
  }, [photos, filterLocationId, filterStatus]);

  const handleUpload = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!user) return;
    setError(null);
    setNotice(null);

    if (!targetLocationId) {
      setError('Create and select a campus location first.');
      return;
    }
    if (!file) {
      setError('Choose a JPEG, PNG, or WebP photograph file.');
      return;
    }
    if (altText.trim().length < 3) {
      setError('Enter accessible alt text (at least 3 characters).');
      return;
    }

    setUploading(true);
    try {
      await uploadCampusPhotoAdmin({
        file,
        locationId: targetLocationId,
        caption,
        altText,
        photoType,
        photographerOrSource: source,
        usageAuthorization: authorization,
        uploadedBy: user.id,
      });
      setFile(null);
      setAltText('');
      setCaption('');
      setSource('');
      setAuthorization('');
      setNotice(
        'Photograph optimized, stripped of EXIF metadata, and saved to the private draft bucket.',
      );
      await loadMedia();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setUploading(false);
    }
  };

  const handlePublish = async (photo: PhotoItem) => {
    if (!canPublish) return;
    setError(null);
    setNotice(null);
    try {
      await publishCampusPhotoAdmin(photo);
      setNotice(`Published photograph for "${photo.locationName}".`);
      await loadMedia();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not publish photograph.');
    }
  };

  const handleSetPrimary = async (photo: PhotoItem) => {
    setError(null);
    try {
      await setPrimaryPhotoAdmin(photo.location_id, photo.id);
      setNotice(`Updated primary photograph for "${photo.locationName}".`);
      await loadMedia();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update primary photograph.');
    }
  };

  const handleDelete = async (photo: PhotoItem) => {
    setError(null);
    try {
      await deletePhotoAdmin(photo);
      setNotice('Photograph deleted from database and storage.');
      await loadMedia();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not remove photograph.');
    }
  };

  return (
    <AdminLayout
      title="Campus Photographs"
      subtitle="Upload verified UAT building images (EXIF stripped automatically), review drafts, and publish"
    >
      {error ? (
        <div
          role="alert"
          className="mb-4 rounded-[var(--radius-control)] border border-[#ED2637]/30 bg-[#FDECEE] p-3 text-xs text-[#ED2637]"
        >
          {error}
        </div>
      ) : null}

      {notice ? (
        <div className="mb-4 rounded-[var(--radius-control)] border border-[#39865F]/30 bg-[#E6EFE9] p-3 text-xs text-[#205A3E]">
          {notice}
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="lg:col-span-4">
          <form
            onSubmit={handleUpload}
            className="rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white p-5 shadow-[var(--shadow-card)] space-y-4"
          >
            <div className="flex items-center gap-2">
              <Camera className="h-4 w-4 text-[#39865F]" aria-hidden="true" />
              <h2 className="text-base font-bold text-[#17231E]">Upload Building Photo</h2>
            </div>

            <p className="text-xs text-[#43554D] leading-relaxed">
              Images are re-encoded in-browser (max 1600 px) to strip camera EXIF GPS/device
              metadata before upload to the private draft bucket.
            </p>

            <div>
              <label htmlFor="media-loc" className="block text-xs font-semibold text-[#17231E]">
                Campus Location *
              </label>
              <select
                id="media-loc"
                required
                value={targetLocationId}
                onChange={(e) => setTargetLocationId(e.target.value)}
                disabled={locations.length === 0}
                className="mt-1.5 min-h-[40px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] px-3 text-xs"
              >
                {locations.length === 0 ? (
                  <option value="">No locations recorded yet</option>
                ) : (
                  locations.map((loc) => (
                    <option key={loc.id} value={loc.id}>
                      {loc.name}
                    </option>
                  ))
                )}
              </select>
            </div>

            <div>
              <label htmlFor="media-file" className="block text-xs font-semibold text-[#17231E]">
                Image File (JPEG, PNG, or WebP, max 5 MB) *
              </label>
              <input
                id="media-file"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                capture="environment"
                onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                className="mt-1.5 block w-full text-xs text-[#43554D]"
              />
            </div>

            <div>
              <label htmlFor="media-alt" className="block text-xs font-semibold text-[#17231E]">
                Accessible Alt Text *
              </label>
              <input
                id="media-alt"
                type="text"
                required
                value={altText}
                onChange={(e) => setAltText(e.target.value)}
                placeholder="e.g. Front entrance of UAT Central Library"
                className="mt-1.5 min-h-[40px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] px-3 text-xs"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label htmlFor="media-type" className="block text-xs font-semibold text-[#17231E]">
                  Photo Type
                </label>
                <select
                  id="media-type"
                  value={photoType}
                  onChange={(e) => setPhotoType(e.target.value as PhotoType)}
                  className="mt-1.5 min-h-[40px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] px-2 text-xs"
                >
                  <option value="exterior">Exterior</option>
                  <option value="entrance">Entrance</option>
                  <option value="interior">Interior</option>
                  <option value="landmark">Landmark</option>
                  <option value="signage">Signage</option>
                </select>
              </div>

              <div>
                <label htmlFor="media-caption" className="block text-xs font-semibold text-[#17231E]">
                  Caption
                </label>
                <input
                  id="media-caption"
                  type="text"
                  value={caption}
                  onChange={(e) => setCaption(e.target.value)}
                  placeholder="Optional caption"
                  className="mt-1.5 min-h-[40px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] px-3 text-xs"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                value={source}
                onChange={(e) => setSource(e.target.value)}
                placeholder="Photographer / source"
                aria-label="Photographer or source"
                className="min-h-[40px] rounded-[var(--radius-control)] border border-[#C3D2C8] px-3 text-xs"
              />
              <input
                type="text"
                value={authorization}
                onChange={(e) => setAuthorization(e.target.value)}
                placeholder="Authorization note"
                aria-label="Usage authorization"
                className="min-h-[40px] rounded-[var(--radius-control)] border border-[#C3D2C8] px-3 text-xs"
              />
            </div>

            <Button
              type="submit"
              variant="primary"
              size="md"
              className="w-full"
              disabled={uploading || locations.length === 0}
            >
              <Upload className="h-4 w-4" aria-hidden="true" />
              <span>{uploading ? 'Processing & Uploading...' : 'Upload Draft Photo'}</span>
            </Button>
          </form>
        </div>

        <div className="lg:col-span-8 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white p-4">
            <p className="text-sm font-bold text-[#17231E]">
              Media Library ({filteredPhotos.length})
            </p>
            <div className="flex flex-wrap gap-2">
              <select
                value={filterLocationId}
                onChange={(e) => setFilterLocationId(e.target.value)}
                aria-label="Filter photos by location"
                className="min-h-[38px] rounded-[var(--radius-control)] border border-[#C3D2C8] px-2.5 text-xs"
              >
                <option value="all">All Locations</option>
                {locations.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name}
                  </option>
                ))}
              </select>
              <select
                value={filterStatus}
                onChange={(e) => setFilterStatus(e.target.value)}
                aria-label="Filter photos by status"
                className="min-h-[38px] rounded-[var(--radius-control)] border border-[#C3D2C8] px-2.5 text-xs"
              >
                <option value="all">All Statuses</option>
                <option value="draft">Draft</option>
                <option value="published">Published</option>
              </select>
            </div>
          </div>

          {loading ? (
            <div className="rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white p-8 text-sm text-[#61736B]">
              Loading photographs...
            </div>
          ) : filteredPhotos.length === 0 ? (
            <div className="rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white p-8 text-center text-sm text-[#61736B]">
              No campus photographs match the current filter.
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {filteredPhotos.map((photo) => (
                <article
                  key={photo.id}
                  className="overflow-hidden rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white shadow-[var(--shadow-card)] flex flex-col"
                >
                  {photo.previewUrl ? (
                    <img
                      src={photo.previewUrl}
                      alt={photo.alt_text}
                      loading="lazy"
                      className="aspect-[16/10] w-full object-cover bg-[#F3F7F4]"
                    />
                  ) : (
                    <div className="aspect-[16/10] w-full bg-[#F3F7F4] flex items-center justify-center text-xs text-[#61736B]">
                      Preview unavailable
                    </div>
                  )}

                  <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                    <div>
                      <p className="text-xs font-semibold text-[#39865F]">{photo.locationName}</p>
                      <p className="mt-1 text-sm font-bold text-[#17231E]">
                        {photo.caption ?? photo.alt_text}
                      </p>
                      <p className="mt-1 text-xs text-[#61736B]">
                        {photo.photo_type} · {photo.publication_status}
                        {photo.is_primary ? ' · Primary' : ''}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-3 border-t border-[#DCE5DF] pt-3 text-xs">
                      {!photo.is_primary ? (
                        <button
                          type="button"
                          onClick={() => void handleSetPrimary(photo)}
                          className="inline-flex items-center gap-1 font-medium text-[#205A3E] hover:underline cursor-pointer"
                        >
                          <Star className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Set Primary</span>
                        </button>
                      ) : null}

                      {canPublish && photo.publication_status !== 'published' ? (
                        <button
                          type="button"
                          onClick={() => void handlePublish(photo)}
                          className="inline-flex items-center gap-1 font-semibold text-[#39865F] hover:underline cursor-pointer"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Publish</span>
                        </button>
                      ) : null}

                      <button
                        type="button"
                        onClick={() => void handleDelete(photo)}
                        className="inline-flex items-center gap-1 font-medium text-[#ED2637] hover:underline cursor-pointer ml-auto"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Delete</span>
                      </button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      </div>
    </AdminLayout>
  );
}

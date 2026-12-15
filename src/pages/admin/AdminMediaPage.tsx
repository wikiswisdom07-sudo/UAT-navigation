import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Camera,
  CheckCircle2,
  EyeOff,
  Image as ImageIcon,
  Pencil,
  ShieldCheck,
  Star,
  Trash2,
  Upload,
} from 'lucide-react';
import { AdminLayout } from '../../components/admin/AdminLayout';
import {
  PhotoPickerField,
  validateQuickPhotoSelection,
} from '../../components/media/PhotoPickerField';
import { Button } from '../../components/ui/Button';
import { CAMPUS_PHOTO_ASSETS, UNIVERSITY_CREST_CONFIG } from '../../config/campusMedia';
import { useAdminAuth } from '../../context/AdminAuthContext';
import { useSiteMediaOptional } from '../../context/SiteMediaContext';
import {
  deletePhotoAdmin,
  deleteSiteMediaAssetAdmin,
  fetchAdminReferenceData,
  fetchAllPhotosAdmin,
  fetchSiteMediaAssetsAdmin,
  publishCampusPhotoAdmin,
  publishSiteMediaAssetAdmin,
  setPrimaryPhotoAdmin,
  unpublishSiteMediaAssetAdmin,
  updateSiteMediaMetadataAdmin,
  uploadCampusPhotoAdmin,
  uploadSiteMediaAssetAdmin,
  type SiteMediaAssetWithPreview,
} from '../../lib/services/adminDataService';
import type { Database, PhotoType } from '../../lib/supabase/schema.types';
import type { CampusPhotoKey } from '../../types/navigation';

type LocationRow = Database['public']['Tables']['campus_locations']['Row'];
type PhotoItem = Database['public']['Tables']['location_photos']['Row'] & {
  previewUrl: string | null;
  locationName: string;
};

interface LandingSlotOption {
  slotKey: CampusPhotoKey | 'universityCrest';
  label: string;
  friendlyPurpose: string;
  defaultTitle: string;
  defaultCaption: string;
  defaultAlt: string;
}

const LANDING_SLOT_OPTIONS: readonly LandingSlotOption[] = [
  {
    slotKey: 'campusHero',
    label: 'Landing Hero Banner',
    friendlyPurpose: 'Main banner photo shown at the top of the public welcome page',
    defaultTitle: CAMPUS_PHOTO_ASSETS.campusHero.title,
    defaultCaption: CAMPUS_PHOTO_ASSETS.campusHero.caption,
    defaultAlt: CAMPUS_PHOTO_ASSETS.campusHero.alt,
  },
  {
    slotKey: 'mainGate',
    label: 'Main Entrance Gate Showcase',
    friendlyPurpose: 'Public campus gallery slot for the main entrance gate',
    defaultTitle: CAMPUS_PHOTO_ASSETS.mainGate.title,
    defaultCaption: CAMPUS_PHOTO_ASSETS.mainGate.caption,
    defaultAlt: CAMPUS_PHOTO_ASSETS.mainGate.alt,
  },
  {
    slotKey: 'senateBuilding',
    label: 'Senate & Central Administration',
    friendlyPurpose: 'Public campus gallery slot for the Senate building',
    defaultTitle: CAMPUS_PHOTO_ASSETS.senateBuilding.title,
    defaultCaption: CAMPUS_PHOTO_ASSETS.senateBuilding.caption,
    defaultAlt: CAMPUS_PHOTO_ASSETS.senateBuilding.alt,
  },
  {
    slotKey: 'centralLibrary',
    label: 'University Central Library',
    friendlyPurpose: 'Public campus gallery slot for the Central Library',
    defaultTitle: CAMPUS_PHOTO_ASSETS.centralLibrary.title,
    defaultCaption: CAMPUS_PHOTO_ASSETS.centralLibrary.caption,
    defaultAlt: CAMPUS_PHOTO_ASSETS.centralLibrary.alt,
  },
  {
    slotKey: 'facultySciences',
    label: 'Faculty of Basic & Applied Sciences',
    friendlyPurpose: 'Public campus gallery slot for Faculty of Basic & Applied Sciences',
    defaultTitle: CAMPUS_PHOTO_ASSETS.facultySciences.title,
    defaultCaption: CAMPUS_PHOTO_ASSETS.facultySciences.caption,
    defaultAlt: CAMPUS_PHOTO_ASSETS.facultySciences.alt,
  },
  {
    slotKey: 'lectureComplex',
    label: 'Main Lecture Theatre Complex',
    friendlyPurpose: 'Public campus gallery slot for the Lecture Theatre Complex',
    defaultTitle: CAMPUS_PHOTO_ASSETS.lectureComplex.title,
    defaultCaption: CAMPUS_PHOTO_ASSETS.lectureComplex.caption,
    defaultAlt: CAMPUS_PHOTO_ASSETS.lectureComplex.alt,
  },
  {
    slotKey: 'ictCentre',
    label: 'ICT & CBT Centre',
    friendlyPurpose: 'Public campus gallery slot for the ICT & CBT Centre',
    defaultTitle: CAMPUS_PHOTO_ASSETS.ictCentre.title,
    defaultCaption: CAMPUS_PHOTO_ASSETS.ictCentre.caption,
    defaultAlt: CAMPUS_PHOTO_ASSETS.ictCentre.alt,
  },
  {
    slotKey: 'healthCentre',
    label: 'University Health Centre',
    friendlyPurpose: 'Public campus gallery slot for the University Health Centre',
    defaultTitle: CAMPUS_PHOTO_ASSETS.healthCentre.title,
    defaultCaption: CAMPUS_PHOTO_ASSETS.healthCentre.caption,
    defaultAlt: CAMPUS_PHOTO_ASSETS.healthCentre.alt,
  },
  {
    slotKey: 'studentCommons',
    label: 'Student Affairs & Hostel Commons',
    friendlyPurpose: 'Public campus gallery slot for Student Affairs & Hostels',
    defaultTitle: CAMPUS_PHOTO_ASSETS.studentCommons.title,
    defaultCaption: CAMPUS_PHOTO_ASSETS.studentCommons.caption,
    defaultAlt: CAMPUS_PHOTO_ASSETS.studentCommons.alt,
  },
  {
    slotKey: 'universityCrest',
    label: 'Official University Crest (Authorized Only)',
    friendlyPurpose: 'Official UAT crest shown across the site header once authorized',
    defaultTitle: 'Official University Crest',
    defaultCaption: 'University of Africa, Toru-Orua',
    defaultAlt: UNIVERSITY_CREST_CONFIG.alt,
  },
];

export function AdminMediaPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialTab = searchParams.get('tab') === 'landing' ? 'landing' : 'locations';

  const { user, membership } = useAdminAuth();
  const { refreshSiteMedia } = useSiteMediaOptional();
  const canPublish =
    membership?.role === 'super_admin' || membership?.role === 'reviewer';

  const [activeTab, setActiveTab] = useState<'locations' | 'landing'>(initialTab);
  const siteEditorRef = useRef<HTMLFormElement | null>(null);
  const slotFileInputsRef = useRef<Record<string, HTMLInputElement | null>>({});

  const [locations, setLocations] = useState<LocationRow[]>([]);
  const [photos, setPhotos] = useState<PhotoItem[]>([]);
  const [siteAssets, setSiteAssets] = useState<SiteMediaAssetWithPreview[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Location photo filters & form
  const [filterLocationId, setFilterLocationId] = useState('all');
  const [filterStatus, setFilterStatus] = useState('all');

  const [targetLocationId, setTargetLocationId] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [altText, setAltText] = useState('');
  const [caption, setCaption] = useState('');
  const [photoType, setPhotoType] = useState<PhotoType>('exterior');
  const [source, setSource] = useState('');
  const [authorization, setAuthorization] = useState('');

  // Website / Landing image slot form
  const [slotKey, setSlotKey] = useState<string>('campusHero');
  const [siteFile, setSiteFile] = useState<File | null>(null);
  const [siteTitle, setSiteTitle] = useState<string>(LANDING_SLOT_OPTIONS[0].defaultTitle);
  const [siteCaption, setSiteCaption] = useState<string>(LANDING_SLOT_OPTIONS[0].defaultCaption);
  const [siteAltText, setSiteAltText] = useState<string>(LANDING_SLOT_OPTIONS[0].defaultAlt);
  const [siteSource, setSiteSource] = useState('');
  const [siteAuthNote, setSiteAuthNote] = useState('');
  const [siteOrder, setSiteOrder] = useState('0');
  const [editingAssetId, setEditingAssetId] = useState<string | null>(null);

  const loadMedia = async () => {
    setLoading(true);
    setError(null);
    try {
      const [ref, allPhotos, landingAssets] = await Promise.all([
        fetchAdminReferenceData(),
        fetchAllPhotosAdmin(),
        fetchSiteMediaAssetsAdmin(),
      ]);
      setLocations(ref.locations);
      setPhotos(allPhotos);
      setSiteAssets(landingAssets);
      if (!targetLocationId && ref.locations[0]) {
        setTargetLocationId(ref.locations[0].id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load photographs and website images.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadMedia();
  }, []);

  const switchTab = (next: 'locations' | 'landing') => {
    setActiveTab(next);
    setError(null);
    setNotice(null);
    setSearchParams(next === 'landing' ? { tab: 'landing' } : {}, { replace: true });
  };

  const filteredPhotos = useMemo(() => {
    return photos.filter((p) => {
      if (filterLocationId !== 'all' && p.location_id !== filterLocationId) return false;
      if (filterStatus !== 'all' && p.publication_status !== filterStatus) return false;
      return true;
    });
  }, [photos, filterLocationId, filterStatus]);

  const siteAssetsBySlot = useMemo(() => {
    const map = new Map<string, SiteMediaAssetWithPreview>();
    for (const item of siteAssets) {
      map.set(item.slot_key, item);
    }
    return map;
  }, [siteAssets]);

  const populateSlotForm = (nextSlot: string) => {
    setSlotKey(nextSlot);
    setError(null);
    const existing = siteAssetsBySlot.get(nextSlot);
    if (existing) {
      setEditingAssetId(existing.id);
      setSiteTitle(existing.title);
      setSiteCaption(existing.caption ?? '');
      setSiteAltText(existing.alt_text);
      setSiteSource(existing.photographer_or_source ?? '');
      setSiteAuthNote(existing.usage_authorization ?? '');
      setSiteOrder(String(existing.display_order));
      return;
    }

    setEditingAssetId(null);
    const preset = LANDING_SLOT_OPTIONS.find((opt) => opt.slotKey === nextSlot);
    if (preset) {
      setSiteTitle(preset.defaultTitle);
      setSiteCaption(preset.defaultCaption);
      setSiteAltText(preset.defaultAlt);
      setSiteSource('');
      setSiteAuthNote('');
      setSiteOrder('0');
    }
  };

  const scrollToEditor = () => {
    if (siteEditorRef.current && typeof siteEditorRef.current.scrollIntoView === 'function') {
      siteEditorRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  // Synchronous file picker trigger directly on card button click (preserves browser user activation)
  const handleCardPickImage = (targetSlot: string) => {
    populateSlotForm(targetSlot);
    const inputEl = slotFileInputsRef.current[targetSlot];
    if (inputEl) {
      inputEl.click();
    } else {
      scrollToEditor();
    }
  };

  const handleCardFileChange = (targetSlot: string, event: ChangeEvent<HTMLInputElement>) => {
    const picked = event.target.files?.[0] ?? null;
    event.target.value = '';
    if (!picked) return;

    const validationError = validateQuickPhotoSelection(picked);
    if (validationError) {
      setError(validationError);
      setSiteFile(null);
      return;
    }

    populateSlotForm(targetSlot);
    setSiteFile(picked);
    setError(null);
    setNotice(
      `Ready to save "${picked.name}" for ${
        LANDING_SLOT_OPTIONS.find((s) => s.slotKey === targetSlot)?.label ?? targetSlot
      }. Review the preview and press Upload Draft Image.`,
    );
    scrollToEditor();
  };

  const handleUpload = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!user) return;
    setError(null);
    setNotice(null);

    if (!targetLocationId) {
      setError('Select a campus place first before uploading a photo.');
      return;
    }
    if (!file) {
      setError('Take a photo or choose an image from your gallery first.');
      return;
    }

    const selectedPlaceName =
      locations.find((l) => l.id === targetLocationId)?.name ?? 'Campus place';
    const effectiveAlt =
      altText.trim().length >= 3 ? altText.trim() : `${selectedPlaceName} campus photograph`;

    setUploading(true);
    try {
      await uploadCampusPhotoAdmin({
        file,
        locationId: targetLocationId,
        caption,
        altText: effectiveAlt,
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
        'Photograph saved safely as a draft. It will appear to visitors once published.',
      );
      await loadMedia();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed. Please try again.');
    } finally {
      setUploading(false);
    }
  };

  const submitSiteMedia = async (publishImmediately: boolean) => {
    if (!user) return;
    setError(null);
    setNotice(null);

    if (siteTitle.trim().length < 2) {
      setError('Enter a short display title (at least 2 characters).');
      return;
    }
    if (siteAltText.trim().length < 3) {
      setError('Enter accessible description text (at least 3 characters).');
      return;
    }

    const orderNum = Number.parseInt(siteOrder, 10);
    const displayOrder = Number.isFinite(orderNum) ? orderNum : 0;

    setUploading(true);
    try {
      if (siteFile) {
        const saved = await uploadSiteMediaAssetAdmin({
          file: siteFile,
          slotKey,
          title: siteTitle,
          caption: siteCaption,
          altText: siteAltText,
          photographerOrSource: siteSource,
          usageAuthorization: siteAuthNote,
          displayOrder,
          uploadedBy: user.id,
        });

        if (publishImmediately && canPublish) {
          await publishSiteMediaAssetAdmin(saved);
          setNotice(`Uploaded and published "${siteTitle}" to the public website.`);
        } else {
          setNotice(
            'Image saved as a draft. Press Publish when you are ready to show it on the public site.',
          );
        }
        setSiteFile(null);
        setEditingAssetId(saved.id);
      } else if (editingAssetId) {
        await updateSiteMediaMetadataAdmin({
          id: editingAssetId,
          title: siteTitle,
          caption: siteCaption,
          altText: siteAltText,
          photographerOrSource: siteSource,
          usageAuthorization: siteAuthNote,
          displayOrder,
        });
        setNotice('Updated website image title and caption.');
      } else {
        setError('Choose a JPEG, PNG, or WebP image file to upload to this slot.');
        setUploading(false);
        return;
      }

      await loadMedia();
      await refreshSiteMedia();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not save website image. Any existing published image was left unchanged.',
      );
    } finally {
      setUploading(false);
    }
  };

  const handleSiteMediaSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    await submitSiteMedia(false);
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
      setNotice(`Updated main photograph for "${photo.locationName}".`);
      await loadMedia();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update main photograph.');
    }
  };

  const handleDelete = async (photo: PhotoItem) => {
    setError(null);
    try {
      await deletePhotoAdmin(photo);
      setNotice('Photograph removed.');
      await loadMedia();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not remove photograph.');
    }
  };

  const handlePublishSiteAsset = async (asset: SiteMediaAssetWithPreview) => {
    if (!canPublish) return;
    setError(null);
    setNotice(null);
    try {
      await publishSiteMediaAssetAdmin(asset);
      setNotice(`Published "${asset.title}" to the public website.`);
      await loadMedia();
      await refreshSiteMedia();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not publish website image.');
    }
  };

  const handleUnpublishSiteAsset = async (asset: SiteMediaAssetWithPreview) => {
    if (!canPublish) return;
    setError(null);
    setNotice(null);
    try {
      await unpublishSiteMediaAssetAdmin(asset);
      setNotice(`Moved "${asset.title}" back to private draft status.`);
      await loadMedia();
      await refreshSiteMedia();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not unpublish website image.');
    }
  };

  const handleToggleCrestAuth = async (asset: SiteMediaAssetWithPreview) => {
    if (!canPublish) return;
    setError(null);
    try {
      await updateSiteMediaMetadataAdmin({
        id: asset.id,
        title: asset.title,
        caption: asset.caption,
        altText: asset.alt_text,
        photographerOrSource: asset.photographer_or_source,
        usageAuthorization: asset.usage_authorization,
        displayOrder: asset.display_order,
        isAuthorized: !asset.is_authorized,
      });
      setNotice(
        !asset.is_authorized
          ? 'University crest authorization enabled.'
          : 'University crest authorization revoked.',
      );
      await loadMedia();
      await refreshSiteMedia();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update crest authorization.');
    }
  };

  const handleDeleteSiteAsset = async (asset: SiteMediaAssetWithPreview) => {
    setError(null);
    try {
      await deleteSiteMediaAssetAdmin(asset);
      setNotice(`Removed "${asset.title}". The website slot now uses its default placeholder.`);
      if (editingAssetId === asset.id) {
        setEditingAssetId(null);
      }
      await loadMedia();
      await refreshSiteMedia();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not remove website image.');
    }
  };

  const selectedSlotMeta =
    LANDING_SLOT_OPTIONS.find((opt) => opt.slotKey === slotKey) ?? LANDING_SLOT_OPTIONS[0];
  const currentSlotAsset = siteAssetsBySlot.get(slotKey);

  return (
    <AdminLayout
      title="Photos & Website Images"
      subtitle="Upload campus building photos from your camera or gallery, and manage public website banners"
    >
      <div className="mb-5 flex flex-wrap gap-2 border-b border-[#DCE5DF] pb-3">
        <button
          type="button"
          onClick={() => switchTab('locations')}
          className={`inline-flex min-h-[42px] items-center gap-2 rounded-[var(--radius-control)] px-4 text-xs font-semibold cursor-pointer ${
            activeTab === 'locations'
              ? 'bg-[#205A3E] text-white'
              : 'border border-[#DCE5DF] bg-white text-[#43554D] hover:bg-[#F3F7F4]'
          }`}
        >
          <Camera className="h-4 w-4" aria-hidden="true" />
          <span>Campus Place Photos ({photos.length})</span>
        </button>

        <button
          type="button"
          onClick={() => switchTab('landing')}
          className={`inline-flex min-h-[42px] items-center gap-2 rounded-[var(--radius-control)] px-4 text-xs font-semibold cursor-pointer ${
            activeTab === 'landing'
              ? 'bg-[#205A3E] text-white'
              : 'border border-[#DCE5DF] bg-white text-[#43554D] hover:bg-[#F3F7F4]'
          }`}
        >
          <ImageIcon className="h-4 w-4" aria-hidden="true" />
          <span>Website Images ({siteAssets.length}/10)</span>
        </button>
      </div>

      {error ? (
        <div
          role="alert"
          className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-control)] border border-[#ED2637]/30 bg-[#FDECEE] p-3 text-xs text-[#ED2637]"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setError(null)}
            className="font-semibold underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      ) : null}

      {notice ? (
        <div className="mb-4 rounded-[var(--radius-control)] border border-[#39865F]/30 bg-[#E6EFE9] p-3 text-xs font-medium text-[#205A3E]">
          {notice}
        </div>
      ) : null}

      {activeTab === 'locations' ? (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="lg:col-span-4">
            <form
              onSubmit={handleUpload}
              className="rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white p-5 shadow-[var(--shadow-card)] space-y-4"
            >
              <div className="flex items-center gap-2">
                <Camera className="h-4 w-4 text-[#39865F]" aria-hidden="true" />
                <h2 className="text-base font-bold text-[#17231E]">Add Campus Place Photo</h2>
              </div>

              <p className="text-xs text-[#43554D] leading-relaxed">
                Take a fresh photo outside a building or choose one saved on your device. Camera
                location metadata is removed automatically before saving.
              </p>

              <div>
                <label htmlFor="media-loc" className="block text-xs font-semibold text-[#17231E]">
                  Campus Place *
                </label>
                <select
                  id="media-loc"
                  required
                  value={targetLocationId}
                  onChange={(e) => setTargetLocationId(e.target.value)}
                  disabled={locations.length === 0}
                  className="mt-1.5 min-h-[42px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] px-3 text-xs"
                >
                  {locations.length === 0 ? (
                    <option value="">No places added yet</option>
                  ) : (
                    locations.map((loc) => (
                      <option key={loc.id} value={loc.id}>
                        {loc.name}
                      </option>
                    ))
                  )}
                </select>
              </div>

              <PhotoPickerField
                label="Photograph *"
                helperText="Supports JPEG, PNG, or WebP up to 5 MB after automatic resizing."
                file={file}
                onFileChange={setFile}
                disabled={uploading || locations.length === 0}
                galleryInputId="media-file-gallery"
                cameraInputId="media-file-camera"
              />

              <div>
                <label htmlFor="media-alt" className="block text-xs font-semibold text-[#17231E]">
                  Photo Description (for accessibility)
                </label>
                <input
                  id="media-alt"
                  type="text"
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
                  <label
                    htmlFor="media-caption"
                    className="block text-xs font-semibold text-[#17231E]"
                  >
                    Caption (optional)
                  </label>
                  <input
                    id="media-caption"
                    type="text"
                    value={caption}
                    onChange={(e) => setCaption(e.target.value)}
                    placeholder="Short note"
                    className="mt-1.5 min-h-[40px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] px-3 text-xs"
                  />
                </div>
              </div>

              <details className="rounded-[var(--radius-control)] border border-[#DCE5DF] bg-[#F3F7F4] p-3">
                <summary className="cursor-pointer text-xs font-semibold text-[#17231E]">
                  Optional credit &amp; permission notes
                </summary>
                <div className="mt-3 grid grid-cols-1 gap-2">
                  <input
                    type="text"
                    value={source}
                    onChange={(e) => setSource(e.target.value)}
                    placeholder="Photographer / source"
                    aria-label="Photographer or source"
                    className="min-h-[38px] rounded-[var(--radius-control)] border border-[#C3D2C8] bg-white px-3 text-xs"
                  />
                  <input
                    type="text"
                    value={authorization}
                    onChange={(e) => setAuthorization(e.target.value)}
                    placeholder="Authorization note"
                    aria-label="Usage authorization"
                    className="min-h-[38px] rounded-[var(--radius-control)] border border-[#C3D2C8] bg-white px-3 text-xs"
                  />
                </div>
              </details>

              <Button
                type="submit"
                variant="primary"
                size="md"
                className="w-full"
                disabled={uploading || locations.length === 0 || !file}
              >
                <Upload className="h-4 w-4" aria-hidden="true" />
                <span>{uploading ? 'Saving Photo...' : 'Upload Draft Photo'}</span>
              </Button>
            </form>
          </div>

          <div className="lg:col-span-8 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white p-4">
              <p className="text-sm font-bold text-[#17231E]">
                Campus Place Library ({filteredPhotos.length})
              </p>
              <div className="flex flex-wrap gap-2">
                <select
                  value={filterLocationId}
                  onChange={(e) => setFilterLocationId(e.target.value)}
                  aria-label="Filter photos by place"
                  className="min-h-[38px] rounded-[var(--radius-control)] border border-[#C3D2C8] px-2.5 text-xs"
                >
                  <option value="all">All Places</option>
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
                          {photo.is_primary ? ' · Main photo' : ''}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-3 border-t border-[#DCE5DF] pt-3 text-xs">
                        {!photo.is_primary ? (
                          <button
                            type="button"
                            onClick={() => void handleSetPrimary(photo)}
                            className="inline-flex min-h-[34px] items-center gap-1 font-medium text-[#205A3E] hover:underline cursor-pointer"
                          >
                            <Star className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Set Main Photo</span>
                          </button>
                        ) : null}

                        {canPublish && photo.publication_status !== 'published' ? (
                          <button
                            type="button"
                            onClick={() => void handlePublish(photo)}
                            className="inline-flex min-h-[34px] items-center gap-1 font-semibold text-[#39865F] hover:underline cursor-pointer"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Publish</span>
                          </button>
                        ) : null}

                        <button
                          type="button"
                          onClick={() => void handleDelete(photo)}
                          className="inline-flex min-h-[34px] items-center gap-1 font-medium text-[#ED2637] hover:underline cursor-pointer ml-auto"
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
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="lg:col-span-4">
            <form
              ref={siteEditorRef}
              onSubmit={handleSiteMediaSubmit}
              className="rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white p-5 shadow-[var(--shadow-card)] space-y-4"
            >
              <div className="flex items-center gap-2">
                <ImageIcon className="h-4 w-4 text-[#39865F]" aria-hidden="true" />
                <h2 className="text-base font-bold text-[#17231E]">
                  Edit Website Image Slot
                </h2>
              </div>

              <p className="text-xs text-[#43554D] leading-relaxed">
                Choose a slot below or tap <strong>Upload Image</strong> /{' '}
                <strong>Replace Image</strong> on any card to pick a photo directly from your
                device.
              </p>

              <div>
                <label htmlFor="site-slot" className="block text-xs font-semibold text-[#17231E]">
                  Website Image Slot *
                </label>
                <select
                  id="site-slot"
                  value={slotKey}
                  onChange={(e) => {
                    setSiteFile(null);
                    populateSlotForm(e.target.value);
                  }}
                  className="mt-1.5 min-h-[42px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] px-3 text-xs"
                >
                  {LANDING_SLOT_OPTIONS.map((opt) => (
                    <option key={opt.slotKey} value={opt.slotKey}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                <p className="mt-1 text-[11px] text-[#61736B]">
                  {selectedSlotMeta.friendlyPurpose}
                </p>
              </div>

              <PhotoPickerField
                label={
                  editingAssetId
                    ? 'Replace Image (optional if only editing text)'
                    : 'Choose Website Image (JPEG, PNG, or WebP, max 5 MB) *'
                }
                helperText="Select from your device gallery or take a photo. Preview updates immediately."
                file={siteFile}
                onFileChange={setSiteFile}
                existingPreviewUrl={currentSlotAsset?.previewUrl ?? null}
                disabled={uploading}
                galleryInputId="site-file-gallery"
                cameraInputId="site-file-camera"
              />

              <div>
                <label htmlFor="site-title" className="block text-xs font-semibold text-[#17231E]">
                  Display Title *
                </label>
                <input
                  id="site-title"
                  type="text"
                  required
                  value={siteTitle}
                  onChange={(e) => setSiteTitle(e.target.value)}
                  className="mt-1.5 min-h-[40px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] px-3 text-xs"
                />
              </div>

              <div>
                <label
                  htmlFor="site-caption"
                  className="block text-xs font-semibold text-[#17231E]"
                >
                  Caption
                </label>
                <input
                  id="site-caption"
                  type="text"
                  value={siteCaption}
                  onChange={(e) => setSiteCaption(e.target.value)}
                  className="mt-1.5 min-h-[40px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] px-3 text-xs"
                />
              </div>

              <div>
                <label htmlFor="site-alt" className="block text-xs font-semibold text-[#17231E]">
                  Accessible Image Description *
                </label>
                <input
                  id="site-alt"
                  type="text"
                  required
                  value={siteAltText}
                  onChange={(e) => setSiteAltText(e.target.value)}
                  className="mt-1.5 min-h-[40px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] px-3 text-xs"
                />
              </div>

              <details className="rounded-[var(--radius-control)] border border-[#DCE5DF] bg-[#F3F7F4] p-3">
                <summary className="cursor-pointer text-xs font-semibold text-[#17231E]">
                  Optional credit, order &amp; authorization
                </summary>
                <div className="mt-3 space-y-2">
                  <div className="grid grid-cols-3 gap-2">
                    <input
                      type="text"
                      value={siteSource}
                      onChange={(e) => setSiteSource(e.target.value)}
                      placeholder="Source / credit"
                      aria-label="Photographer or source"
                      className="col-span-2 min-h-[38px] rounded-[var(--radius-control)] border border-[#C3D2C8] bg-white px-3 text-xs"
                    />
                    <input
                      type="number"
                      value={siteOrder}
                      onChange={(e) => setSiteOrder(e.target.value)}
                      placeholder="Order"
                      aria-label="Display order"
                      className="min-h-[38px] rounded-[var(--radius-control)] border border-[#C3D2C8] bg-white px-3 text-xs"
                    />
                  </div>
                  <input
                    type="text"
                    value={siteAuthNote}
                    onChange={(e) => setSiteAuthNote(e.target.value)}
                    placeholder="Institutional authorization note"
                    aria-label="Authorization note"
                    className="min-h-[38px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] bg-white px-3 text-xs"
                  />
                </div>
              </details>

              <div className="space-y-2">
                <Button
                  type="submit"
                  variant="primary"
                  size="md"
                  className="w-full"
                  disabled={uploading || (!siteFile && !editingAssetId)}
                >
                  <Upload className="h-4 w-4" aria-hidden="true" />
                  <span>
                    {uploading
                      ? 'Saving...'
                      : siteFile
                        ? 'Upload Draft Image'
                        : editingAssetId
                          ? 'Save Caption & Details'
                          : 'Choose an Image Above First'}
                  </span>
                </Button>

                {canPublish && siteFile ? (
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    className="w-full"
                    disabled={uploading}
                    onClick={() => void submitSiteMedia(true)}
                  >
                    <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                    <span>Upload &amp; Publish to Website</span>
                  </Button>
                ) : null}
              </div>
            </form>
          </div>

          <div className="lg:col-span-8 grid grid-cols-1 gap-4 sm:grid-cols-2">
            {LANDING_SLOT_OPTIONS.map((slot) => {
              const existing = siteAssetsBySlot.get(slot.slotKey);
              const isSelectedForEditing = slotKey === slot.slotKey;

              return (
                <article
                  key={slot.slotKey}
                  className={`overflow-hidden rounded-[var(--radius-card)] border bg-white shadow-[var(--shadow-card)] flex flex-col ${
                    isSelectedForEditing
                      ? 'border-[#205A3E] ring-1 ring-[#205A3E]/30'
                      : 'border-[#DCE5DF]'
                  }`}
                >
                  {/* Synchronously wired hidden file input for this slot card */}
                  <input
                    ref={(el) => {
                      slotFileInputsRef.current[slot.slotKey] = el;
                    }}
                    type="file"
                    accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp,.heic,.heif"
                    aria-label={`Choose image file for ${slot.label}`}
                    onChange={(e) => handleCardFileChange(slot.slotKey, e)}
                    className="sr-only"
                  />

                  {existing?.previewUrl ? (
                    <img
                      src={existing.previewUrl}
                      alt={existing.alt_text}
                      loading="lazy"
                      className="aspect-[16/10] w-full object-cover bg-[#F3F7F4]"
                    />
                  ) : (
                    <div className="aspect-[16/10] w-full bg-[#F3F7F4] flex flex-col items-center justify-center px-4 text-center">
                      <Camera className="h-5 w-5 text-[#39865F]" aria-hidden="true" />
                      <p className="mt-2 text-xs font-semibold text-[#17231E]">
                        {slot.defaultTitle}
                      </p>
                      <p className="mt-0.5 text-[11px] text-[#61736B]">
                        No custom image yet (default card shown on site)
                      </p>
                    </div>
                  )}

                  <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                    <div>
                      <p className="text-[11px] font-semibold text-[#39865F]">{slot.label}</p>
                      <p className="mt-1 text-sm font-bold text-[#17231E]">
                        {existing ? existing.title : slot.defaultTitle}
                      </p>
                      <p className="mt-0.5 text-xs text-[#43554D]">
                        {existing ? existing.caption ?? existing.alt_text : slot.defaultCaption}
                      </p>
                      {existing ? (
                        <p className="mt-1.5 text-[11px] text-[#61736B]">
                          Status:{' '}
                          <strong className="text-[#17231E]">
                            {existing.publication_status === 'published'
                              ? 'Live on website'
                              : 'Saved as draft'}
                          </strong>
                          {slot.slotKey === 'universityCrest'
                            ? existing.is_authorized
                              ? ' · Authorized'
                              : ' · Pending authorization'
                            : ''}
                        </p>
                      ) : null}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 border-t border-[#DCE5DF] pt-3 text-xs">
                      <button
                        type="button"
                        onClick={() => handleCardPickImage(slot.slotKey)}
                        className="inline-flex min-h-[36px] items-center gap-1.5 rounded-[var(--radius-control)] border border-[#205A3E] bg-[#E6EFE9] px-3 py-1.5 font-semibold text-[#205A3E] hover:bg-[#DCEAE1] cursor-pointer"
                      >
                        <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{existing ? 'Replace Image' : 'Upload Image'}</span>
                      </button>

                      {existing ? (
                        <button
                          type="button"
                          onClick={() => {
                            setSiteFile(null);
                            populateSlotForm(slot.slotKey);
                            scrollToEditor();
                          }}
                          className="inline-flex min-h-[36px] items-center gap-1 rounded-[var(--radius-control)] border border-[#DCE5DF] px-2.5 py-1.5 font-medium text-[#17231E] hover:bg-[#F3F7F4] cursor-pointer"
                        >
                          <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Edit Text</span>
                        </button>
                      ) : null}

                      {existing && canPublish && slot.slotKey === 'universityCrest' ? (
                        <button
                          type="button"
                          onClick={() => void handleToggleCrestAuth(existing)}
                          className="inline-flex min-h-[36px] items-center gap-1 font-medium text-[#205A3E] hover:underline cursor-pointer"
                        >
                          <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{existing.is_authorized ? 'Revoke Auth' : 'Authorize Crest'}</span>
                        </button>
                      ) : null}

                      {existing && canPublish && existing.publication_status !== 'published' ? (
                        <button
                          type="button"
                          onClick={() => void handlePublishSiteAsset(existing)}
                          className="inline-flex min-h-[36px] items-center gap-1 font-semibold text-[#39865F] hover:underline cursor-pointer"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Publish</span>
                        </button>
                      ) : null}

                      {existing && canPublish && existing.publication_status === 'published' ? (
                        <button
                          type="button"
                          onClick={() => void handleUnpublishSiteAsset(existing)}
                          className="inline-flex min-h-[36px] items-center gap-1 font-medium text-[#43554D] hover:underline cursor-pointer"
                        >
                          <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Unpublish</span>
                        </button>
                      ) : null}

                      {existing ? (
                        <button
                          type="button"
                          onClick={() => void handleDeleteSiteAsset(existing)}
                          className="inline-flex min-h-[36px] items-center gap-1 font-medium text-[#ED2637] hover:underline cursor-pointer ml-auto"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Delete</span>
                        </button>
                      ) : null}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      )}
    </AdminLayout>
  );
}

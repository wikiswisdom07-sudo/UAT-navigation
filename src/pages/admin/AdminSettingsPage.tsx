import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Activity,
  ChevronDown,
  ChevronRight,
  HardDriveUpload,
  KeyRound,
  RefreshCw,
  Save,
  Shield,
  Users,
} from 'lucide-react';
import { AdminLayout } from '../../components/admin/AdminLayout';
import { Button } from '../../components/ui/Button';
import { ErrorAlert } from '../../components/ui/ErrorAlert';
import { useAdminAuth } from '../../context/AdminAuthContext';
import {
  fetchSettingsAndCampusAdmin,
  updateCampusAndSettingsAdmin,
  updateMembershipRoleAdmin,
  type AdminMembershipRow,
} from '../../lib/services/adminDataService';
import {
  getSupabaseClient,
  runStorageUploadSelfTest,
  runSupabaseConnectionDiagnostics,
  SUPABASE_CONFIG_STATUS,
  type DiagnosticsOptions,
  type HealthCheckStatus,
  type StorageSelfTestResult,
  type SupabaseDiagnosticsResult,
  type SystemHealthStatus,
} from '../../lib/supabase/client';
import type { AdminRole } from '../../lib/supabase/schema.types';
import { validateCoordinates } from '../../lib/validation/locationValidation';

function getStatusBadgeClass(status: HealthCheckStatus | SystemHealthStatus): string {
  switch (status) {
    case 'Connected':
    case 'Operational':
      return 'border-[#39865F]/40 bg-[#E6EFE9] text-[#205A3E]';
    case 'Permission denied':
    case 'Operation failed':
    case 'Failed':
      return 'border-[#ED2637]/30 bg-[#FDECEE] text-[#ED2637]';
    case 'Configuration missing':
    case 'Requires attention':
    case 'Not configured':
      return 'border-amber-300 bg-amber-50 text-amber-800';
    default:
      return 'border-[#C3D2C8] bg-white text-[#43554D]';
  }
}

const MAP_PROVIDER_OPTIONS = [
  { id: 'leaflet_osm', label: 'Standard Map (OpenStreetMap)' },
  { id: 'campus_only', label: 'Campus Only (Offline Vector Fallback)' },
  { id: 'google_roadmap', label: 'Google Maps — Roadmap' },
  { id: 'google_satellite', label: 'Google Maps — Satellite' },
  { id: 'google_hybrid', label: 'Google Maps — Hybrid' },
  { id: 'google_terrain', label: 'Google Maps — Terrain' },
];

export function AdminSettingsPage() {
  const { user, membership } = useAdminAuth();
  const isSuperAdmin = membership?.role === 'super_admin';

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [campusId, setCampusId] = useState('');
  const [campusName, setCampusName] = useState('');
  const [campusAddress, setCampusAddress] = useState('');
  const [campusDescription, setCampusDescription] = useState('');
  const [centerLatInput, setCenterLatInput] = useState('');
  const [centerLngInput, setCenterLngInput] = useState('');

  const [appName, setAppName] = useState('UAT Navigate');
  const [landingTagline, setLandingTagline] = useState('Your Campus. Your Direction.');
  const [publicContactEmail, setPublicContactEmail] = useState('');
  const [defaultZoom, setDefaultZoom] = useState('16');
  const [enabledProviders, setEnabledProviders] = useState<string[]>(['leaflet_osm']);
  const [gpsPreferredMax, setGpsPreferredMax] = useState('10');
  const [gpsCautionMax, setGpsCautionMax] = useState('25');
  const [walkingSpeedMps, setWalkingSpeedMps] = useState('1.35');
  const [networkToleranceMeters, setNetworkToleranceMeters] = useState('35');
  const [arrivalRadiusMeters, setArrivalRadiusMeters] = useState('18');
  const [communityDiscoveryEnabled, setCommunityDiscoveryEnabled] = useState(true);

  const [memberships, setMemberships] = useState<AdminMembershipRow[]>([]);

  // TOTP MFA State
  const [mfaVerifiedCount, setMfaVerifiedCount] = useState(0);
  const [mfaQrDataUrl, setMfaQrDataUrl] = useState<string | null>(null);
  const [mfaFactorId, setMfaFactorId] = useState<string | null>(null);
  const [mfaSecret, setMfaSecret] = useState<string | null>(null);
  const [mfaVerifyCode, setMfaVerifyCode] = useState('');
  const [mfaBusy, setMfaBusy] = useState(false);

  // Non-secret Advanced -> System Health Diagnostics
  const [systemHealthOpen, setSystemHealthOpen] = useState(false);
  const [diagnostics, setDiagnostics] = useState<SupabaseDiagnosticsResult | null>(null);
  const [diagBusy, setDiagBusy] = useState(false);
  const [storageTestResult, setStorageTestResult] = useState<StorageSelfTestResult | null>(null);
  const [storageTestBusy, setStorageTestBusy] = useState(false);
  const [gpsPreviewBusy, setGpsPreviewBusy] = useState(false);

  const handlePreviewCampusCenterFromGps = () => {
    if (!isSuperAdmin) return;
    setError(null);
    setNotice(null);
    if (!('geolocation' in navigator)) {
      setError('Location services are not available in this browser.');
      return;
    }
    setGpsPreviewBusy(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setGpsPreviewBusy(false);
        setCenterLatInput(position.coords.latitude.toFixed(7));
        setCenterLngInput(position.coords.longitude.toFixed(7));
        setNotice(
          `Campus center preview filled from your GPS (±${Math.round(
            position.coords.accuracy,
          )} m). Review and click Save Settings only if you are standing on the Toru-Orua campus.`,
        );
      },
      (geoErr) => {
        setGpsPreviewBusy(false);
        setError(
          `Could not read your device location (${geoErr.message}). Move outdoors or enter coordinates manually.`,
        );
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 },
    );
  };

  const runDiagnostics = useCallback(
    async (opts?: DiagnosticsOptions) => {
      setDiagBusy(true);
      try {
        const result = await runSupabaseConnectionDiagnostics({
          latestStorageSelfTest: storageTestResult,
          ...opts,
        });
        setDiagnostics(result);
      } finally {
        setDiagBusy(false);
      }
    },
    [storageTestResult],
  );

  const handleRunStorageSelfTest = async () => {
    setStorageTestBusy(true);
    try {
      const result = await runStorageUploadSelfTest();
      setStorageTestResult(result);
      const updatedDiag = await runSupabaseConnectionDiagnostics({
        latestStorageSelfTest: result,
      });
      setDiagnostics(updatedDiag);
    } finally {
      setStorageTestBusy(false);
    }
  };

  const loadSettings = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchSettingsAndCampusAdmin();
      if (data.campus) {
        setCampusId(data.campus.id);
        setCampusName(data.campus.name);
        setCampusAddress(data.campus.address ?? '');
        setCampusDescription(data.campus.description ?? '');
        setCenterLatInput(
          data.campus.center_lat !== null ? String(data.campus.center_lat) : '',
        );
        setCenterLngInput(
          data.campus.center_lng !== null ? String(data.campus.center_lng) : '',
        );
      }
      if (data.settings) {
        setAppName(data.settings.public_app_name);
        setLandingTagline(data.settings.landing_tagline ?? '');
        setPublicContactEmail(data.settings.public_contact_email ?? '');
        setDefaultZoom(String(data.settings.default_zoom));
        setEnabledProviders(data.settings.enabled_map_providers);
        setGpsPreferredMax(String(data.settings.gps_preferred_max_meters));
        setGpsCautionMax(String(data.settings.gps_caution_max_meters));
        setWalkingSpeedMps(String(data.settings.walking_speed_mps));
        setNetworkToleranceMeters(String(data.settings.network_match_tolerance_meters));
        setArrivalRadiusMeters(String(data.settings.arrival_radius_meters));
        setCommunityDiscoveryEnabled(data.settings.community_discovery_enabled !== false);
      }
      setMemberships(data.memberships);

      const supabase = getSupabaseClient();
      if (supabase) {
        const { data: factors } = await supabase.auth.mfa.listFactors();
        const verified = factors?.totp?.filter((f) => f.status === 'verified') ?? [];
        setMfaVerifiedCount(verified.length);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load settings.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadSettings();
    void runDiagnostics();
  }, [runDiagnostics]);

  const toggleProvider = (providerId: string) => {
    setEnabledProviders((prev) => {
      if (prev.includes(providerId)) {
        const next = prev.filter((p) => p !== providerId);
        return next.length > 0 ? next : ['leaflet_osm'];
      }
      return [...prev, providerId];
    });
  };

  const handleSaveSettings = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!user || !isSuperAdmin || !campusId) return;
    setError(null);
    setNotice(null);

    const coordCheck = validateCoordinates(centerLatInput, centerLngInput);
    if (!coordCheck.valid) {
      setError(coordCheck.error ?? 'Invalid campus center coordinates.');
      return;
    }

    const zoomNum = Number.parseInt(defaultZoom, 10);
    if (Number.isNaN(zoomNum) || zoomNum < 10 || zoomNum > 20) {
      setError('Default map zoom must be between 10 and 20.');
      return;
    }

    const prefNum = Number(gpsPreferredMax);
    const cautNum = Number(gpsCautionMax);
    const speedNum = Number(walkingSpeedMps);
    const tolNum = Number(networkToleranceMeters);
    const arrNum = Number(arrivalRadiusMeters);

    if (
      !Number.isFinite(prefNum) ||
      !Number.isFinite(cautNum) ||
      prefNum < 3 ||
      cautNum <= prefNum
    ) {
      setError('GPS caution threshold must exceed preferred accuracy threshold.');
      return;
    }

    setSaving(true);
    try {
      await updateCampusAndSettingsAdmin({
        campusId,
        campusName: campusName.trim(),
        campusAddress: campusAddress.trim() || null,
        campusDescription: campusDescription.trim() || null,
        centerLat: coordCheck.latitude,
        centerLng: coordCheck.longitude,
        appName: appName.trim() || 'UAT Navigate',
        landingTagline: landingTagline.trim() || null,
        publicContactEmail: publicContactEmail.trim() || null,
        defaultZoom: zoomNum,
        enabledMapProviders: enabledProviders,
        gpsPreferredMaxMeters: prefNum,
        gpsCautionMaxMeters: cautNum,
        walkingSpeedMps: Number.isFinite(speedNum) && speedNum >= 0.5 ? speedNum : 1.35,
        networkMatchToleranceMeters: Number.isFinite(tolNum) && tolNum >= 10 ? tolNum : 35,
        arrivalRadiusMeters: Number.isFinite(arrNum) && arrNum >= 5 ? arrNum : 18,
        communityDiscoveryEnabled,
        actorUserId: user.id,
      });
      setNotice('Campus metadata and application settings updated.');
      await loadSettings();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update settings.');
    } finally {
      setSaving(false);
    }
  };

  const handleEnrollTotp = async () => {
    const supabase = getSupabaseClient();
    if (!supabase) return;
    setError(null);
    setNotice(null);
    setMfaBusy(true);

    try {
      const { data, error: enrollErr } = await supabase.auth.mfa.enroll({
        factorType: 'totp',
        friendlyName: 'UAT Navigate Authenticator',
      });
      if (enrollErr || !data) {
        throw new Error(enrollErr?.message ?? 'Could not initialize TOTP enrollment.');
      }
      setMfaFactorId(data.id);
      setMfaQrDataUrl(data.totp.qr_code);
      setMfaSecret(data.totp.secret);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'MFA enrollment error.');
    } finally {
      setMfaBusy(false);
    }
  };

  const handleVerifyTotpEnrollment = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const supabase = getSupabaseClient();
    if (!supabase || !mfaFactorId) return;
    setError(null);
    setMfaBusy(true);

    try {
      const { data: challengeData, error: challengeErr } =
        await supabase.auth.mfa.challenge({ factorId: mfaFactorId });
      if (challengeErr || !challengeData) {
        throw new Error(challengeErr?.message ?? 'Failed to issue MFA challenge.');
      }

      const { error: verifyErr } = await supabase.auth.mfa.verify({
        factorId: mfaFactorId,
        challengeId: challengeData.id,
        code: mfaVerifyCode.trim(),
      });
      if (verifyErr) {
        throw new Error(verifyErr.message);
      }

      setMfaFactorId(null);
      setMfaQrDataUrl(null);
      setMfaSecret(null);
      setMfaVerifyCode('');
      setNotice('Two-factor authentication (TOTP) is now active on your administrator account.');
      await loadSettings();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not verify TOTP code.');
    } finally {
      setMfaBusy(false);
    }
  };

  const handleRoleUpdate = async (
    targetMembership: AdminMembershipRow,
    role: AdminRole,
    isActive: boolean,
  ) => {
    if (!isSuperAdmin) return;
    setError(null);
    setNotice(null);
    try {
      await updateMembershipRoleAdmin(targetMembership.id, role, isActive);
      setNotice(`Updated permissions for ${targetMembership.email}.`);
      await loadSettings();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update administrator role.');
    }
  };

  return (
    <AdminLayout
      title="Campus & Portal Settings"
      subtitle="Verified Toru-Orua campus center, map layers, authenticator security, and admin access"
    >
      {error ? <ErrorAlert error={error} className="mb-4" /> : null}

      {notice ? (
        <div className="mb-4 rounded-[var(--radius-control)] border border-[#39865F]/30 bg-[#E6EFE9] p-3 text-xs text-[#205A3E]">
          {notice}
        </div>
      ) : null}

      {loading ? (
        <div className="rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white p-8 text-sm text-[#61736B]">
          Loading settings...
        </div>
      ) : (
        <div className="space-y-8">
          {/* Campus & Application Settings */}
          <form
            onSubmit={handleSaveSettings}
            className="rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white p-6 shadow-[var(--shadow-card)] space-y-5"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Shield className="h-4 w-4 text-[#39865F]" aria-hidden="true" />
                <h2 className="text-base font-bold text-[#17231E]">
                  Campus Center &amp; Map Configuration
                </h2>
              </div>
              {!isSuperAdmin ? (
                <span className="text-xs text-[#61736B]">Super Admin edit access only</span>
              ) : null}
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold text-[#17231E]">Campus Name</label>
                <input
                  type="text"
                  disabled={!isSuperAdmin}
                  value={campusName}
                  onChange={(e) => setCampusName(e.target.value)}
                  className="mt-1.5 min-h-[42px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] px-3 text-sm disabled:bg-[#F3F7F4]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#17231E]">
                  Public App Name
                </label>
                <input
                  type="text"
                  disabled={!isSuperAdmin}
                  value={appName}
                  onChange={(e) => setAppName(e.target.value)}
                  className="mt-1.5 min-h-[42px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] px-3 text-sm disabled:bg-[#F3F7F4]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#17231E]">
                  Verified Campus Center Latitude (WGS84)
                </label>
                <input
                  type="text"
                  disabled={!isSuperAdmin}
                  value={centerLatInput}
                  onChange={(e) => setCenterLatInput(e.target.value)}
                  placeholder="Leave blank until field-verified"
                  className="mt-1.5 min-h-[42px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] px-3 text-sm tabular-nums disabled:bg-[#F3F7F4]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#17231E]">
                  Verified Campus Center Longitude (WGS84)
                </label>
                <input
                  type="text"
                  disabled={!isSuperAdmin}
                  value={centerLngInput}
                  onChange={(e) => setCenterLngInput(e.target.value)}
                  placeholder="Leave blank until field-verified"
                  className="mt-1.5 min-h-[42px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] px-3 text-sm tabular-nums disabled:bg-[#F3F7F4]"
                />
              </div>

              {isSuperAdmin ? (
                <div className="sm:col-span-2 flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-control)] border border-[#DCE5DF] bg-[#F3F7F4] p-3">
                  <p className="text-xs text-[#43554D]">
                    Standing on the Toru-Orua campus? Preview your current GPS coordinates here before clicking Save Settings.
                  </p>
                  <button
                    type="button"
                    disabled={gpsPreviewBusy}
                    onClick={handlePreviewCampusCenterFromGps}
                    className="min-h-[38px] rounded-[var(--radius-control)] border border-[#205A3E] bg-white px-3 py-1.5 text-xs font-semibold text-[#205A3E] hover:bg-[#E6EFE9] cursor-pointer"
                  >
                    {gpsPreviewBusy ? 'Checking GPS...' : 'Use My Location to Preview Center'}
                  </button>
                </div>
              ) : null}

              <div>
                <label className="block text-xs font-semibold text-[#17231E]">
                  Campus Address
                </label>
                <input
                  type="text"
                  disabled={!isSuperAdmin}
                  value={campusAddress}
                  onChange={(e) => setCampusAddress(e.target.value)}
                  className="mt-1.5 min-h-[42px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] px-3 text-sm disabled:bg-[#F3F7F4]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#17231E]">
                  Default Map Zoom (10–20)
                </label>
                <input
                  type="number"
                  min={10}
                  max={20}
                  disabled={!isSuperAdmin}
                  value={defaultZoom}
                  onChange={(e) => setDefaultZoom(e.target.value)}
                  className="mt-1.5 min-h-[42px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] px-3 text-sm disabled:bg-[#F3F7F4]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#17231E]">
                  Public Tagline
                </label>
                <input
                  type="text"
                  disabled={!isSuperAdmin}
                  value={landingTagline}
                  onChange={(e) => setLandingTagline(e.target.value)}
                  className="mt-1.5 min-h-[42px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] px-3 text-sm disabled:bg-[#F3F7F4]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#17231E]">
                  Public Contact Email (optional)
                </label>
                <input
                  type="email"
                  disabled={!isSuperAdmin}
                  value={publicContactEmail}
                  onChange={(e) => setPublicContactEmail(e.target.value)}
                  className="mt-1.5 min-h-[42px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] px-3 text-sm disabled:bg-[#F3F7F4]"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-[#17231E]">
                  Campus Overview Note
                </label>
                <textarea
                  rows={2}
                  disabled={!isSuperAdmin}
                  value={campusDescription}
                  onChange={(e) => setCampusDescription(e.target.value)}
                  className="mt-1.5 w-full rounded-[var(--radius-control)] border border-[#C3D2C8] p-3 text-sm disabled:bg-[#F3F7F4]"
                />
              </div>

              <div className="sm:col-span-2">
                <p className="text-xs font-semibold text-[#17231E]">Enabled Basemap Providers</p>
                <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {MAP_PROVIDER_OPTIONS.map((opt) => {
                    const isGoogleOption = opt.id.startsWith('google_');
                    const inactiveUnconfigured =
                      isGoogleOption && !SUPABASE_CONFIG_STATUS.googleMapsConfigured;
                    return (
                      <label
                        key={opt.id}
                        className="flex items-center gap-2 rounded-[var(--radius-control)] border border-[#DCE5DF] px-3 py-2 text-xs text-[#17231E]"
                      >
                        <input
                          type="checkbox"
                          disabled={!isSuperAdmin}
                          checked={enabledProviders.includes(opt.id)}
                          onChange={() => toggleProvider(opt.id)}
                          className="h-4 w-4 rounded border-[#C3D2C8] text-[#205A3E]"
                        />
                        <span>
                          {opt.label}
                          {inactiveUnconfigured ? ' (inactive — optional key unset)' : ''}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div className="sm:col-span-2 rounded-[var(--radius-control)] border border-[#DCE5DF] bg-[#F3F7F4] p-3.5">
                <label className="flex items-start gap-2.5 text-xs text-[#17231E]">
                  <input
                    type="checkbox"
                    disabled={!isSuperAdmin}
                    checked={communityDiscoveryEnabled}
                    onChange={(e) => setCommunityDiscoveryEnabled(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-[#C3D2C8] text-[#205A3E]"
                  />
                  <span>
                    <strong className="block font-semibold">
                      Enable Toru-Orua Community Discovery (Google Places)
                    </strong>
                    <span className="mt-0.5 block text-[#43554D]">
                      Public Around Campus Google Places discovery remains gated until an approved Toru-Orua community polygon is published under Community &amp; Coverage.
                    </span>
                  </span>
                </label>
              </div>

              <div className="sm:col-span-2 border-t border-[#DCE5DF] pt-4">
                <p className="text-xs font-semibold text-[#17231E]">
                  GPS Quality &amp; Pedestrian Navigation Thresholds
                </p>
                <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3 lg:grid-cols-5">
                  <div>
                    <label className="block text-[11px] font-medium text-[#43554D]">
                      Preferred GPS (m)
                    </label>
                    <input
                      type="number"
                      min={3}
                      max={30}
                      step="1"
                      disabled={!isSuperAdmin}
                      value={gpsPreferredMax}
                      onChange={(e) => setGpsPreferredMax(e.target.value)}
                      className="mt-1 min-h-[38px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] px-2.5 text-xs disabled:bg-[#F3F7F4]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-[#43554D]">
                      Caution Max (m)
                    </label>
                    <input
                      type="number"
                      min={10}
                      max={80}
                      step="1"
                      disabled={!isSuperAdmin}
                      value={gpsCautionMax}
                      onChange={(e) => setGpsCautionMax(e.target.value)}
                      className="mt-1 min-h-[38px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] px-2.5 text-xs disabled:bg-[#F3F7F4]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-[#43554D]">
                      Walk Speed (m/s)
                    </label>
                    <input
                      type="number"
                      min={0.5}
                      max={2.5}
                      step="0.05"
                      disabled={!isSuperAdmin}
                      value={walkingSpeedMps}
                      onChange={(e) => setWalkingSpeedMps(e.target.value)}
                      className="mt-1 min-h-[38px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] px-2.5 text-xs disabled:bg-[#F3F7F4]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-[#43554D]">
                      Network Snap (m)
                    </label>
                    <input
                      type="number"
                      min={10}
                      max={100}
                      step="1"
                      disabled={!isSuperAdmin}
                      value={networkToleranceMeters}
                      onChange={(e) => setNetworkToleranceMeters(e.target.value)}
                      className="mt-1 min-h-[38px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] px-2.5 text-xs disabled:bg-[#F3F7F4]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-[#43554D]">
                      Arrival Radius (m)
                    </label>
                    <input
                      type="number"
                      min={5}
                      max={50}
                      step="1"
                      disabled={!isSuperAdmin}
                      value={arrivalRadiusMeters}
                      onChange={(e) => setArrivalRadiusMeters(e.target.value)}
                      className="mt-1 min-h-[38px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] px-2.5 text-xs disabled:bg-[#F3F7F4]"
                    />
                  </div>
                </div>
              </div>
            </div>

            {isSuperAdmin ? (
              <div className="flex justify-end">
                <Button type="submit" variant="primary" size="md" disabled={saving}>
                  <Save className="h-4 w-4" aria-hidden="true" />
                  <span>{saving ? 'Saving Settings...' : 'Save Settings'}</span>
                </Button>
              </div>
            ) : null}
          </form>

          {/* Personal Administrator TOTP Two-Factor Authentication */}
          <section className="rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white p-6 shadow-[var(--shadow-card)] space-y-4">
            <div className="flex items-center gap-2">
              <KeyRound className="h-4 w-4 text-[#39865F]" aria-hidden="true" />
              <h2 className="text-base font-bold text-[#17231E]">
                Two-Factor Authentication (TOTP)
              </h2>
            </div>

            <p className="text-sm text-[#43554D]">
              Verified authenticator factors on your account:{' '}
              <strong className="text-[#17231E]">{mfaVerifiedCount}</strong>
            </p>

            {mfaQrDataUrl ? (
              <form
                onSubmit={handleVerifyTotpEnrollment}
                className="rounded-[var(--radius-control)] border border-[#DCE5DF] bg-[#F3F7F4] p-4 space-y-4 max-w-md"
              >
                <p className="text-xs font-semibold text-[#17231E]">
                  Scan this QR code in your authenticator app and enter the 6-digit code to finish:
                </p>
                <img
                  src={mfaQrDataUrl}
                  alt="TOTP authenticator QR code"
                  className="h-40 w-40 rounded border border-[#DCE5DF] bg-white p-2"
                />
                {mfaSecret ? (
                  <p className="text-xs text-[#43554D] break-all">
                    Manual key: <code className="font-mono font-semibold">{mfaSecret}</code>
                  </p>
                ) : null}
                <div className="flex gap-2">
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    required
                    value={mfaVerifyCode}
                    onChange={(e) => setMfaVerifyCode(e.target.value)}
                    placeholder="6-digit code"
                    className="min-h-[40px] flex-1 rounded-[var(--radius-control)] border border-[#C3D2C8] bg-white px-3 text-sm"
                  />
                  <Button type="submit" variant="primary" size="sm" disabled={mfaBusy}>
                    Verify
                  </Button>
                </div>
              </form>
            ) : (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void handleEnrollTotp()}
                disabled={mfaBusy}
              >
                {mfaBusy
                  ? 'Preparing...'
                  : mfaVerifiedCount > 0
                    ? 'Add Backup Authenticator App'
                    : 'Set Up Authenticator App (Recommended)'}
              </Button>
            )}
          </section>

          {/* Admin Memberships (Super Admin Only) */}
          {isSuperAdmin ? (
            <section className="overflow-hidden rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white shadow-[var(--shadow-card)]">
              <div className="flex items-center gap-2 border-b border-[#DCE5DF] px-6 py-4">
                <Users className="h-4 w-4 text-[#39865F]" aria-hidden="true" />
                <h2 className="text-base font-bold text-[#17231E]">
                  Administrator Access &amp; Roles
                </h2>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-[#DCE5DF] bg-[#F3F7F4] font-semibold text-[#43554D]">
                    <tr>
                      <th className="px-5 py-3">Administrator</th>
                      <th className="px-5 py-3">Role</th>
                      <th className="px-5 py-3">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#DCE5DF]">
                    {memberships.map((m) => {
                      const isSelf = m.user_id === user?.id;
                      return (
                        <tr key={m.id}>
                          <td className="px-5 py-3">
                            <p className="font-semibold text-[#17231E]">
                              {m.full_name ?? m.email}
                            </p>
                            <p className="text-[#61736B]">{m.email}</p>
                          </td>
                          <td className="px-5 py-3">
                            <select
                              disabled={isSelf}
                              value={m.role}
                              onChange={(e) =>
                                void handleRoleUpdate(
                                  m,
                                  e.target.value as AdminRole,
                                  m.is_active,
                                )
                              }
                              aria-label={`Role for ${m.email}`}
                              className="min-h-[36px] rounded-[var(--radius-control)] border border-[#C3D2C8] px-2.5 text-xs disabled:bg-[#F3F7F4]"
                            >
                              <option value="super_admin">Super Administrator</option>
                              <option value="reviewer">Reviewer</option>
                              <option value="campus_mapper">Campus Mapper</option>
                            </select>
                          </td>
                          <td className="px-5 py-3">
                            <button
                              type="button"
                              disabled={isSelf}
                              onClick={() =>
                                void handleRoleUpdate(m, m.role, !m.is_active)
                              }
                              className={`rounded-md border px-2.5 py-1 font-medium cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                                m.is_active
                                  ? 'border-[#39865F]/40 bg-[#E6EFE9] text-[#205A3E]'
                                  : 'border-[#ED2637]/30 bg-[#FDECEE] text-[#ED2637]'
                              }`}
                            >
                              {isSelf
                                ? 'Active (Current User)'
                                : m.is_active
                                  ? 'Active'
                                  : 'Suspended'}
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          ) : null}

          {/* Advanced -> System Health (Non-secret Integration & Storage Verification) */}
          <section className="rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white shadow-[var(--shadow-card)] overflow-hidden">
            <button
              type="button"
              aria-expanded={systemHealthOpen}
              onClick={() => setSystemHealthOpen((prev) => !prev)}
              className="flex w-full items-center justify-between gap-3 px-6 py-4 text-left hover:bg-[#F3F7F4]/70 transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-2.5">
                <Activity className="h-4 w-4 text-[#39865F]" aria-hidden="true" />
                <div>
                  <h2 className="text-base font-bold text-[#17231E]">
                    Advanced · System Health
                  </h2>
                  <p className="text-xs text-[#61736B]">
                    Connection diagnostics, storage bucket checks, and safe upload self-test
                  </p>
                </div>
              </div>
              {systemHealthOpen ? (
                <ChevronDown className="h-4 w-4 text-[#43554D] shrink-0" aria-hidden="true" />
              ) : (
                <ChevronRight className="h-4 w-4 text-[#43554D] shrink-0" aria-hidden="true" />
              )}
            </button>

            {systemHealthOpen ? (
              <div className="border-t border-[#DCE5DF] p-6 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p className="text-xs text-[#61736B]">
                    Displays non-secret health status only. API keys, service credentials, and session tokens are never shown.
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        void runDiagnostics({
                          probeGoogleMaps: true,
                          probeGooglePlaces: true,
                          probeOpenStreetMap: true,
                        })
                      }
                      disabled={diagBusy}
                    >
                      <RefreshCw
                        className={`h-3.5 w-3.5 ${diagBusy ? 'animate-spin' : ''}`}
                        aria-hidden="true"
                      />
                      <span>{diagBusy ? 'Testing...' : 'Test Connection'}</span>
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => void handleRunStorageSelfTest()}
                      disabled={storageTestBusy}
                    >
                      <HardDriveUpload className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>
                        {storageTestBusy ? 'Testing Upload...' : 'Test Storage Upload'}
                      </span>
                    </Button>
                  </div>
                </div>

                {diagnostics ? (
                  <div className="space-y-4">
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 text-xs">
                      {diagnostics.detailedChecks.map((item) => (
                        <div
                          key={item.id}
                          data-health-check-id={item.id}
                          className="rounded-[var(--radius-control)] border border-[#DCE5DF] bg-[#F3F7F4] p-3.5 space-y-1.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <p className="font-semibold text-[#17231E]">{item.label}</p>
                            <span
                              className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold shrink-0 ${getStatusBadgeClass(
                                item.status,
                              )}`}
                            >
                              {item.status}
                            </span>
                          </div>
                          <p className="text-[11px] text-[#61736B]">{item.subtitle}</p>
                          <p className="text-[#43554D] leading-relaxed">{item.message}</p>
                        </div>
                      ))}
                    </div>

                    {/* Storage Buckets & Non-Secret Key Configuration Summary */}
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 text-xs">
                      <div className="rounded-[var(--radius-control)] border border-[#DCE5DF] bg-white p-3.5 space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <p className="font-semibold text-[#17231E]">
                            Draft Bucket (campus-photos-draft)
                          </p>
                          <span
                            className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold shrink-0 ${getStatusBadgeClass(
                              diagnostics.subsystems.draftBucket.status,
                            )}`}
                          >
                            {diagnostics.subsystems.draftBucket.status}
                          </span>
                        </div>
                        <p className="text-[11px] text-[#61736B]">Private admin-only uploads</p>
                        <p className="text-[#43554D] leading-relaxed">
                          {diagnostics.subsystems.draftBucket.message}
                        </p>
                      </div>

                      <div className="rounded-[var(--radius-control)] border border-[#DCE5DF] bg-white p-3.5 space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <p className="font-semibold text-[#17231E]">
                            Published Bucket (campus-photos-published)
                          </p>
                          <span
                            className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold shrink-0 ${getStatusBadgeClass(
                              diagnostics.subsystems.publishedBucket.status,
                            )}`}
                          >
                            {diagnostics.subsystems.publishedBucket.status}
                          </span>
                        </div>
                        <p className="text-[11px] text-[#61736B]">
                          Public website &amp; location photos
                        </p>
                        <p className="text-[#43554D] leading-relaxed">
                          {diagnostics.subsystems.publishedBucket.message}
                        </p>
                        <p className="text-[11px] text-[#61736B]">
                          {diagnostics.usingLegacyKeyFallback
                            ? 'Using legacy VITE_SUPABASE_ANON_KEY fallback.'
                            : 'Using canonical VITE_SUPABASE_PUBLISHABLE_KEY.'}
                        </p>
                        {diagnostics.keyConflictWarning ? (
                          <p className="font-medium text-[#ED2637]">
                            {diagnostics.keyConflictWarning}
                          </p>
                        ) : null}
                      </div>
                    </div>
                  </div>
                ) : null}
              </div>
            ) : null}
          </section>
        </div>
      )}
    </AdminLayout>
  );
}

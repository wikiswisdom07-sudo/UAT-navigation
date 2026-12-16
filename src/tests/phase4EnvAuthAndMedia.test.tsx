import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { resolveEnvConfig } from '../config/env';
import {
  detectRecoveryIntentInUrl,
  sanitizeAdminRedirectPath,
} from '../lib/validation/authRedirect';
import {
  filterActiveClosures,
  type PublicRouteClosureRow,
  type PublicSiteMediaRecord,
} from '../lib/services/campusDataService';
import {
  mergeCampusPhotoAsset,
  mergeUniversityCrestConfig,
} from '../context/SiteMediaContext';
import { AdminAuthProvider } from '../context/AdminAuthContext';
import { AdminLoginPage } from '../pages/admin/AdminLoginPage';
import { BrandLogo } from '../components/ui/BrandLogo';
import { CampusPhotoFrame } from '../components/ui/CampusPhotoFrame';
import { CampusMapProviderCanvas } from '../components/map/CampusMapProviderCanvas';

describe('Phase 4 Env Config & Key Compatibility', () => {
  it('supports canonical VITE_SUPABASE_PUBLISHABLE_KEY without Google Maps key', () => {
    const resolved = resolveEnvConfig({
      VITE_APP_NAME: 'UAT Navigate',
      VITE_APP_ENV: 'production',
      VITE_SUPABASE_URL: 'https://abcxyz.supabase.co',
      VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_demo_token_123',
      VITE_GOOGLE_MAPS_API_KEY: '',
    });

    expect(resolved.supabase.isConfigured).toBe(true);
    expect(resolved.supabase.usingLegacyAnonKeyFallback).toBe(false);
    expect(resolved.supabase.keyConflictWarning).toBeNull();
    expect(resolved.supabase.hostLabel).toBe('abcxyz.supabase.co');
    expect(resolved.googleMaps.isConfigured).toBe(false);
  });

  it('falls back to legacy VITE_SUPABASE_ANON_KEY and flags mismatch conflicts', () => {
    const fallbackOnly = resolveEnvConfig({
      VITE_SUPABASE_URL: 'https://abcxyz.supabase.co',
      VITE_SUPABASE_ANON_KEY: 'legacy_anon_key_123',
    });
    expect(fallbackOnly.supabase.isConfigured).toBe(true);
    expect(fallbackOnly.supabase.usingLegacyAnonKeyFallback).toBe(true);
    expect(fallbackOnly.supabase.keyConflictWarning).toBeNull();

    const mismatch = resolveEnvConfig({
      VITE_SUPABASE_URL: 'https://abcxyz.supabase.co',
      VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_primary',
      VITE_SUPABASE_ANON_KEY: 'legacy_different_key',
    });
    expect(mismatch.supabase.publishableKey).toBe('sb_publishable_primary');
    expect(mismatch.supabase.keyConflictWarning).toContain('different values');
  });

  it('rejects placeholder env strings safely including Google Maps placeholders', () => {
    const placeholder = resolveEnvConfig({
      VITE_SUPABASE_URL: 'https://your-project-ref.supabase.co',
      VITE_SUPABASE_PUBLISHABLE_KEY: 'your-public-supabase-publishable-key',
      VITE_GOOGLE_MAPS_API_KEY: 'your-google-maps-api-key',
    });
    expect(placeholder.supabase.isConfigured).toBe(false);
    expect(placeholder.googleMaps.isConfigured).toBe(false);
    expect(placeholder.googleMaps.apiKey).toBe('');
  });
});

describe('Phase 4 Redirect Sanitization & Recovery Detection', () => {
  it('blocks external redirects, script URLs, login loops, and strips #places hashes', () => {
    expect(sanitizeAdminRedirectPath('https://evil.example/admin-nav')).toBe('/admin-nav');
    expect(sanitizeAdminRedirectPath('//evil.example/admin-nav')).toBe('/admin-nav');
    expect(sanitizeAdminRedirectPath('javascript:alert(1)')).toBe('/admin-nav');
    expect(sanitizeAdminRedirectPath('/explore#places')).toBe('/admin-nav');
    expect(sanitizeAdminRedirectPath('/admin-nav/login#places')).toBe('/admin-nav');
    expect(sanitizeAdminRedirectPath('/admin-nav/locations#places')).toBe(
      '/admin-nav/locations',
    );
    expect(sanitizeAdminRedirectPath('/admin-nav/locations/loc-1?tab=photos')).toBe(
      '/admin-nav/locations/loc-1?tab=photos',
    );
  });

  it('detects Supabase recovery intent from both query and hash parameters', () => {
    expect(detectRecoveryIntentInUrl({ search: '?type=recovery', hash: '' })).toBe(true);
    expect(
      detectRecoveryIntentInUrl({
        search: '',
        hash: '#access_token=tok&refresh_token=ref&type=recovery',
      }),
    ).toBe(true);
    expect(detectRecoveryIntentInUrl({ search: '', hash: '#places' })).toBe(false);
  });
});

describe('Phase 4 Route Closures Windowing & Landing Media Merging', () => {
  it('filters closures strictly by active status and starts_at/ends_at timestamps', () => {
    const now = Date.parse('2026-06-15T12:00:00Z');
    const sample: PublicRouteClosureRow[] = [
      {
        id: '1',
        campus_id: 'c1',
        edge_id: 'e-active',
        reason: 'Maintenance',
        starts_at: '2026-06-15T08:00:00Z',
        ends_at: '2026-06-15T18:00:00Z',
        is_active: true,
        created_by: null,
        created_at: '2026-06-15T08:00:00Z',
        updated_at: '2026-06-15T08:00:00Z',
      },
      {
        id: '2',
        campus_id: 'c1',
        edge_id: 'e-expired',
        reason: 'Old closure',
        starts_at: '2026-06-14T08:00:00Z',
        ends_at: '2026-06-15T11:00:00Z',
        is_active: true,
        created_by: null,
        created_at: '2026-06-14T08:00:00Z',
        updated_at: '2026-06-14T08:00:00Z',
      },
      {
        id: '3',
        campus_id: 'c1',
        edge_id: 'e-future',
        reason: 'Scheduled tomorrow',
        starts_at: '2026-06-16T08:00:00Z',
        ends_at: null,
        is_active: true,
        created_by: null,
        created_at: '2026-06-15T08:00:00Z',
        updated_at: '2026-06-15T08:00:00Z',
      },
    ];

    const filtered = filterActiveClosures(sample, now);
    expect(filtered.map((item) => item.edge_id)).toEqual(['e-active']);
  });

  it('merges live published landing photos and requires authorization for university crest', () => {
    const heroOverride: PublicSiteMediaRecord = {
      id: 'sm-1',
      slot_key: 'campusHero',
      title: 'Toru-Orua Senate Walkway',
      caption: 'Verified campus photograph',
      alt_text: 'Main walkway leading to UAT Senate building',
      storage_bucket: 'campus-photos-published',
      storage_path: 'site-media/campusHero/demo.webp',
      photographer_or_source: 'UAT Survey Team',
      usage_authorization: 'Internal academic archive',
      is_authorized: true,
      display_order: 1,
      publication_status: 'published',
      uploaded_by: null,
      created_at: '2026-06-15T00:00:00Z',
      updated_at: '2026-06-15T00:00:00Z',
      publicUrl:
        'https://example.supabase.co/storage/v1/object/public/campus-photos-published/site-media/campusHero/demo.webp',
    };

    const merged = mergeCampusPhotoAsset('campusHero', heroOverride);
    expect(merged.src).toBe(heroOverride.publicUrl);
    expect(merged.title).toBe('Toru-Orua Senate Walkway');

    const unauthCrest: PublicSiteMediaRecord = {
      ...heroOverride,
      slot_key: 'universityCrest',
      is_authorized: false,
    };
    expect(mergeUniversityCrestConfig(unauthCrest).authorized).toBe(false);

    const authCrest: PublicSiteMediaRecord = {
      ...unauthCrest,
      is_authorized: true,
    };
    expect(mergeUniversityCrestConfig(authCrest).authorized).toBe(true);
    expect(mergeUniversityCrestConfig(authCrest).src).toBe(authCrest.publicUrl);
  });
});

describe('Phase 4 AdminLoginPage UI & BrandLogo Safeguards', () => {
  it('renders password visibility toggle and strips stray #places hash on login route', () => {
    window.history.replaceState(null, '', '/admin-nav/login#places');
    render(
      <MemoryRouter initialEntries={['/admin-nav/login#places']}>
        <AdminAuthProvider>
          <AdminLoginPage />
        </AdminAuthProvider>
      </MemoryRouter>,
    );

    const passwordInput = screen.getByLabelText('Password') as HTMLInputElement;
    expect(passwordInput.type).toBe('password');

    const toggleButton = screen.getByRole('button', { name: 'Show password' });
    fireEvent.click(toggleButton);
    expect(passwordInput.type).toBe('text');
    expect(window.location.hash).toBe('');
  });

  it('renders Set New Administrator Password form when recovery query parameter is active', () => {
    window.history.replaceState(null, '', '/admin-nav/login?type=recovery');
    render(
      <MemoryRouter initialEntries={['/admin-nav/login?type=recovery']}>
        <AdminAuthProvider>
          <AdminLoginPage />
        </AdminAuthProvider>
      </MemoryRouter>,
    );

    expect(
      screen.getByRole('heading', { name: 'Set New Administrator Password' }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('New Password (minimum 8 characters)')).toBeInTheDocument();
    expect(screen.getByLabelText('Confirm New Password')).toBeInTheDocument();
    window.history.replaceState(null, '', '/');
  });

  it('keeps BrandLogo SVG fallback and CampusPhotoFrame placeholder safe when unset', () => {
    render(
      <>
        <BrandLogo variant="dark" />
        <CampusPhotoFrame photoKey="campusHero" />
      </>,
    );
    expect(screen.getByText('UAT Navigate')).toBeInTheDocument();
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
    expect(screen.getByText('Campus photograph pending upload')).toBeInTheDocument();
  });

  it('keeps CampusMapProviderCanvas on Standard Map + Campus Only with zero Google script injection when unconfigured', () => {
    render(
      <CampusMapProviderCanvas
        verifiedCenter={{ lat: 5.1004, lng: 6.0652 }}
        markers={[]}
        enabledProviders={['leaflet_osm', 'google_roadmap', 'google_satellite']}
        defaultProviderMode="google_roadmap"
      />,
    );

    const layersBtn = screen.getByRole('button', { name: 'Map layers' });
    expect(layersBtn).toBeInTheDocument();
    fireEvent.click(layersBtn);

    expect(screen.getByRole('button', { name: /Standard Map/i })).toBeEnabled();
    expect(screen.getByRole('button', { name: /Campus Only/i })).toBeEnabled();
    expect(screen.getByRole('button', { name: /Satellite/i })).toBeDisabled();
    expect(screen.getByRole('button', { name: /Hybrid/i })).toBeDisabled();
    expect(screen.getByRole('button', { name: /Terrain/i })).toBeDisabled();
    expect(screen.queryByText(/Google Maps API key is not configured/i)).not.toBeInTheDocument();

    const googleScripts = Array.from(document.querySelectorAll('script')).filter((s) =>
      s.src.includes('maps.googleapis.com'),
    );
    expect(googleScripts).toHaveLength(0);
  });
});

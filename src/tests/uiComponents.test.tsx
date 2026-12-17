import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { DigitalCompassCard } from '../components/field/DigitalCompassCard';
import { OfflineIndicator } from '../components/pwa/OfflineIndicator';
import { AdminFieldSurveyRecorderPage } from '../pages/admin/AdminFieldSurveyRecorderPage';
import { PublicMapPage } from '../pages/public/PublicMapPage';

vi.mock('../context/AdminAuthContext', () => ({
  useAdminAuth: () => ({
    user: { id: 'admin-1', email: 'mapper@uat.edu.ng' },
    membership: {
      id: 'm-1',
      email: 'mapper@uat.edu.ng',
      fullName: 'Campus Mapper',
      role: 'super_admin',
    },
    signOut: vi.fn(),
  }),
}));

vi.mock('../lib/services/adminDataService', () => ({
  fetchAdminReferenceData: vi.fn().mockResolvedValue({
    campuses: [{ id: 'camp-1', name: 'UAT Main Campus', center_lat: null, center_lng: null }],
    faculties: [],
    departments: [],
    categories: [{ id: 'cat-1', name: 'Academic Building' }],
    locations: [],
  }),
  saveLocationAdmin: vi.fn(),
  uploadCampusPhotoAdmin: vi.fn(),
}));

vi.mock('../lib/services/campusDataService', () => ({
  fetchPublicDirectory: vi.fn().mockResolvedValue({
    configured: false,
    campus: null,
    settings: null,
    categories: [],
    faculties: [],
    departments: [],
    locations: [],
    error: null,
  }),
  fetchPublicNavigationGraph: vi.fn().mockResolvedValue({
    configured: false,
    nodes: [],
    edges: [],
    entrances: [],
    activeClosures: [],
    activeClosedEdgeIds: new Set(),
    error: null,
  }),
}));

describe('Field Mapping & Public Navigation UI Components', () => {
  it('renders DigitalCompassCard honestly when sensor permission or orientation events are unavailable', () => {
    render(<DigitalCompassCard gpsCourseDegrees={135} />);
    expect(screen.getByText(/135° SE/)).toBeInTheDocument();
    expect(screen.getByText(/GPS Travel Course/)).toBeInTheDocument();
  });

  it('renders OfflineIndicator only when navigator.onLine is false', () => {
    const spy = vi.spyOn(window.navigator, 'onLine', 'get').mockReturnValue(false);
    render(<OfflineIndicator />);
    expect(screen.getByText(/You are currently offline/i)).toBeInTheDocument();
    spy.mockRestore();
  });

  it('renders PublicMapPage cleanly when database connection is pending without fabricated data', async () => {
    render(
      <MemoryRouter>
        <PublicMapPage />
      </MemoryRouter>,
    );
    expect(
      await screen.findByText(/Supabase connection pending/i),
    ).toBeInTheDocument();
    expect(screen.getByPlaceholderText(/Search UAT campus/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Open walking directions/i }));
    expect(screen.getByText(/1\. Where are you\?/i)).toBeInTheDocument();
    expect(screen.getByText(/2\. Where are you going\?/i)).toBeInTheDocument();
  });

  it('renders AdminFieldSurveyRecorderPage guided mapping preparation and starting place form', async () => {
    render(
      <MemoryRouter>
        <AdminFieldSurveyRecorderPage />
      </MemoryRouter>,
    );
    expect(await screen.findByText(/Ready to map the campus\?/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Get My Location/i })).toBeInTheDocument();
    expect(screen.getByText(/Mark Your Starting Place/i)).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /Save Place & Start Walking/i }),
    ).toBeInTheDocument();
  });
});

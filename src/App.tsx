import { BrowserRouter, Link, Route, Routes } from 'react-router-dom';
import { RequireAdminAuth } from './components/admin/RequireAdminAuth';
import { Footer } from './components/layout/Footer';
import { Header } from './components/layout/Header';
import { OfflineIndicator } from './components/pwa/OfflineIndicator';
import { Container } from './components/ui/Container';
import { AdminAuthProvider } from './context/AdminAuthContext';
import { SiteMediaProvider } from './context/SiteMediaContext';
import { AdminActivityPage } from './pages/admin/AdminActivityPage';
import { AdminCategoriesPage } from './pages/admin/AdminCategoriesPage';
import { AdminCommunityPlacesPage } from './pages/admin/AdminCommunityPlacesPage';
import { AdminDashboardPage } from './pages/admin/AdminDashboardPage';
import { AdminDepartmentsPage } from './pages/admin/AdminDepartmentsPage';
import { AdminFacultiesPage } from './pages/admin/AdminFacultiesPage';
import { AdminFieldMappingHubPage } from './pages/admin/AdminFieldMappingHubPage';
import { AdminFieldSurveyHistoryPage } from './pages/admin/AdminFieldSurveyHistoryPage';
import { AdminFieldSurveyRecorderPage } from './pages/admin/AdminFieldSurveyRecorderPage';
import { AdminGatewaysPage } from './pages/admin/AdminGatewaysPage';
import { AdminHelpPage } from './pages/admin/AdminHelpPage';
import { AdminLocationFormPage } from './pages/admin/AdminLocationFormPage';
import { AdminLocationsPage } from './pages/admin/AdminLocationsPage';
import { AdminLoginPage } from './pages/admin/AdminLoginPage';
import { AdminMapEditorPage } from './pages/admin/AdminMapEditorPage';
import { AdminMediaPage } from './pages/admin/AdminMediaPage';
import { AdminReviewPage } from './pages/admin/AdminReviewPage';
import { AdminRoutesGraphPage } from './pages/admin/AdminRoutesGraphPage';
import { AdminSettingsPage } from './pages/admin/AdminSettingsPage';
import { AdminSurveyReviewPage } from './pages/admin/AdminSurveyReviewPage';
import { AboutPage } from './pages/public/AboutPage';
import { ExploreDirectoryPage } from './pages/public/ExploreDirectoryPage';
import { HelpPage } from './pages/public/HelpPage';
import { HomePage } from './pages/public/HomePage';
import { LocationDetailPage } from './pages/public/LocationDetailPage';
import { PrivacyPage } from './pages/public/PrivacyPage';
import { PublicMapPage } from './pages/public/PublicMapPage';

function NotFoundPage() {
  return (
    <div className="min-h-screen flex flex-col bg-[#F3F7F4] text-[#17231E]">
      <Header />
      <main className="flex-1 flex items-center py-16">
        <Container className="max-w-lg text-center">
          <p className="text-sm font-semibold text-[#39865F]">404</p>
          <h1 className="mt-2 text-2xl font-bold text-[#17231E]">Page Not Found</h1>
          <p className="mt-2 text-sm text-[#43554D]">
            The campus page you requested could not be found.
          </p>
          <div className="mt-6 flex justify-center gap-3">
            <Link
              to="/"
              className="inline-flex min-h-[42px] items-center justify-center rounded-[var(--radius-control)] bg-[#205A3E] px-5 py-2 text-sm font-medium text-white hover:bg-[#184730]"
            >
              Return Home
            </Link>
            <Link
              to="/map"
              className="inline-flex min-h-[42px] items-center justify-center rounded-[var(--radius-control)] border border-[#C3D2C8] bg-white px-5 py-2 text-sm font-medium text-[#17231E]"
            >
              Open Campus Map
            </Link>
          </div>
        </Container>
      </main>
      <Footer />
    </div>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AdminAuthProvider>
        <SiteMediaProvider>
          <OfflineIndicator />
          <Routes>
          {/* Public Campus Navigation Routes */}
          <Route path="/" element={<HomePage />} />
          <Route path="/map" element={<PublicMapPage />} />
          <Route path="/explore" element={<ExploreDirectoryPage />} />
          <Route path="/location/:slug" element={<LocationDetailPage />} />
          <Route path="/about" element={<AboutPage />} />
          <Route path="/help" element={<HelpPage />} />
          <Route path="/privacy" element={<PrivacyPage />} />

          {/* Administrator Authentication */}
          <Route path="/admin-nav/login" element={<AdminLoginPage />} />

          {/* Protected Administrator Portal Routes */}
          <Route
            path="/admin-nav"
            element={
              <RequireAdminAuth>
                <AdminDashboardPage />
              </RequireAdminAuth>
            }
          />
          <Route
            path="/admin-nav/locations"
            element={
              <RequireAdminAuth>
                <AdminLocationsPage />
              </RequireAdminAuth>
            }
          />
          <Route
            path="/admin-nav/locations/new"
            element={
              <RequireAdminAuth>
                <AdminLocationFormPage />
              </RequireAdminAuth>
            }
          />
          <Route
            path="/admin-nav/locations/:id"
            element={
              <RequireAdminAuth>
                <AdminLocationFormPage />
              </RequireAdminAuth>
            }
          />
          <Route
            path="/admin-nav/community-places"
            element={
              <RequireAdminAuth>
                <AdminCommunityPlacesPage />
              </RequireAdminAuth>
            }
          />
          <Route
            path="/admin-nav/gateways"
            element={
              <RequireAdminAuth>
                <AdminGatewaysPage />
              </RequireAdminAuth>
            }
          />
          <Route
            path="/admin-nav/faculties"
            element={
              <RequireAdminAuth>
                <AdminFacultiesPage />
              </RequireAdminAuth>
            }
          />
          <Route
            path="/admin-nav/departments"
            element={
              <RequireAdminAuth>
                <AdminDepartmentsPage />
              </RequireAdminAuth>
            }
          />
          <Route
            path="/admin-nav/categories"
            element={
              <RequireAdminAuth>
                <AdminCategoriesPage />
              </RequireAdminAuth>
            }
          />
          <Route
            path="/admin-nav/map-editor"
            element={
              <RequireAdminAuth>
                <AdminMapEditorPage />
              </RequireAdminAuth>
            }
          />
          <Route
            path="/admin-nav/field-mapping"
            element={
              <RequireAdminAuth>
                <AdminFieldMappingHubPage />
              </RequireAdminAuth>
            }
          />
          <Route
            path="/admin-nav/field-mapping/new"
            element={
              <RequireAdminAuth>
                <AdminFieldSurveyRecorderPage />
              </RequireAdminAuth>
            }
          />
          <Route
            path="/admin-nav/field-mapping/session/:id"
            element={
              <RequireAdminAuth>
                <AdminFieldSurveyRecorderPage />
              </RequireAdminAuth>
            }
          />
          <Route
            path="/admin-nav/field-mapping/history"
            element={
              <RequireAdminAuth>
                <AdminFieldSurveyHistoryPage />
              </RequireAdminAuth>
            }
          />
          <Route
            path="/admin-nav/field-mapping/review/:id"
            element={
              <RequireAdminAuth>
                <AdminSurveyReviewPage />
              </RequireAdminAuth>
            }
          />
          <Route
            path="/admin-nav/routes"
            element={
              <RequireAdminAuth>
                <AdminRoutesGraphPage />
              </RequireAdminAuth>
            }
          />
          <Route
            path="/admin-nav/routes/:id"
            element={
              <RequireAdminAuth>
                <AdminRoutesGraphPage />
              </RequireAdminAuth>
            }
          />
          <Route
            path="/admin-nav/review"
            element={
              <RequireAdminAuth>
                <AdminReviewPage />
              </RequireAdminAuth>
            }
          />
          <Route
            path="/admin-nav/media"
            element={
              <RequireAdminAuth>
                <AdminMediaPage />
              </RequireAdminAuth>
            }
          />
          <Route
            path="/admin-nav/activity"
            element={
              <RequireAdminAuth>
                <AdminActivityPage />
              </RequireAdminAuth>
            }
          />
          <Route
            path="/admin-nav/settings"
            element={
              <RequireAdminAuth>
                <AdminSettingsPage />
              </RequireAdminAuth>
            }
          />
          <Route
            path="/admin-nav/help"
            element={
              <RequireAdminAuth>
                <AdminHelpPage />
              </RequireAdminAuth>
            }
          />

          <Route path="*" element={<NotFoundPage />} />
          </Routes>
        </SiteMediaProvider>
      </AdminAuthProvider>
    </BrowserRouter>
  );
}

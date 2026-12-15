import { Link, useNavigate } from 'react-router-dom';
import {
  Camera,
  CheckCircle2,
  Compass,
  HelpCircle,
  Image as ImageIcon,
  MapPin,
  Sparkles,
} from 'lucide-react';
import { AdminLayout } from '../../components/admin/AdminLayout';
import {
  ADMIN_TOUR_STORAGE_KEY,
  resetTourCompleted,
} from '../../lib/onboarding/tourSteps';

export function AdminHelpPage() {
  const navigate = useNavigate();

  const handleRestartTour = () => {
    resetTourCompleted(ADMIN_TOUR_STORAGE_KEY);
    navigate('/admin-nav?tour=1');
  };

  return (
    <AdminLayout
      title="Help & Campus Mapping Guide"
      subtitle="Plain-English steps for mapping UAT buildings, footpaths, and campus photos"
    >
      <div className="space-y-6 max-w-4xl">
        <section className="rounded-[var(--radius-card)] border border-[#205A3E]/30 bg-white p-6 shadow-[var(--shadow-card)] flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-lg font-bold text-[#17231E]">
              First time mapping the campus?
            </h2>
            <p className="mt-1 text-sm text-[#43554D] leading-relaxed">
              Follow the 8-step interactive tour on the Home page or read the checklist below before heading outdoors.
            </p>
          </div>
          <button
            type="button"
            onClick={handleRestartTour}
            className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-[var(--radius-control)] bg-[#205A3E] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#184730] cursor-pointer"
          >
            <Sparkles className="h-4 w-4" aria-hidden="true" />
            <span>Restart Interactive Tour</span>
          </button>
        </section>

        <section className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white p-5 space-y-2.5">
            <div className="flex items-center gap-2 text-[#205A3E]">
              <Compass className="h-5 w-5" aria-hidden="true" />
              <h3 className="text-base font-bold text-[#17231E]">
                1. Walk &amp; Map in One Flow
              </h3>
            </div>
            <p className="text-sm text-[#43554D] leading-relaxed">
              Stand outside your starting building (such as the Main Gate) in an open outdoor area, tap{' '}
              <strong>Start Campus Mapping</strong>, select or enter the starting place, and tap{' '}
              <strong>Save Place &amp; Start Walking</strong>.
            </p>
            <p className="text-xs text-[#61736B]">
              Keep your phone screen awake while walking along paved walkways or footpaths.
            </p>
          </div>

          <div className="rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white p-5 space-y-2.5">
            <div className="flex items-center gap-2 text-[#39865F]">
              <MapPin className="h-5 w-5" aria-hidden="true" />
              <h3 className="text-base font-bold text-[#17231E]">
                2. Mark Places Along the Way
              </h3>
            </div>
            <p className="text-sm text-[#43554D] leading-relaxed">
              Whenever you reach a faculty, department, lecture hall, or office, tap{' '}
              <strong>Mark This Place</strong>. Your walking path keeps recording smoothly in the background while you add the place and optional photo.
            </p>
          </div>

          <div className="rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white p-5 space-y-2.5">
            <div className="flex items-center gap-2 text-[#39865F]">
              <Camera className="h-5 w-5" aria-hidden="true" />
              <h3 className="text-base font-bold text-[#17231E]">
                3. Camera &amp; Gallery Photos
              </h3>
            </div>
            <p className="text-sm text-[#43554D] leading-relaxed">
              Use <strong>Take Photo</strong> outdoors to snap an entrance picture, or{' '}
              <strong>Choose From Gallery</strong> to select a saved JPEG, PNG, or WebP photo.
              All private camera metadata is removed automatically.
            </p>
          </div>

          <div className="rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white p-5 space-y-2.5">
            <div className="flex items-center gap-2 text-[#205A3E]">
              <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
              <h3 className="text-base font-bold text-[#17231E]">
                4. Review &amp; Publish Safely
              </h3>
            </div>
            <p className="text-sm text-[#43554D] leading-relaxed">
              When you tap <strong>Finish Mapping</strong>, the app prepares each path section between your stops and flags any GPS signal gaps. Reviewers can approve and publish directly from the review screen.
            </p>
          </div>
        </section>

        <section className="rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white p-5 space-y-3">
          <div className="flex items-center gap-2">
            <ImageIcon className="h-5 w-5 text-[#39865F]" aria-hidden="true" />
            <h3 className="text-base font-bold text-[#17231E]">Helpful Next Steps</h3>
          </div>
          <div className="flex flex-wrap gap-2.5">
            <Link
              to="/admin-nav/field-mapping/new"
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-[var(--radius-control)] bg-[#205A3E] px-4 py-2 text-xs font-semibold text-white hover:bg-[#184730]"
            >
              <Compass className="h-4 w-4" aria-hidden="true" />
              <span>Start Campus Mapping</span>
            </Link>
            <Link
              to="/admin-nav/faculties"
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-[var(--radius-control)] border border-[#C3D2C8] bg-white px-4 py-2 text-xs font-semibold text-[#17231E] hover:bg-[#F3F7F4]"
            >
              <HelpCircle className="h-4 w-4 text-[#39865F]" aria-hidden="true" />
              <span>Check Unmapped Faculties</span>
            </Link>
            <Link
              to="/admin-nav/media?tab=landing"
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-[var(--radius-control)] border border-[#C3D2C8] bg-white px-4 py-2 text-xs font-semibold text-[#17231E] hover:bg-[#F3F7F4]"
            >
              <ImageIcon className="h-4 w-4 text-[#39865F]" aria-hidden="true" />
              <span>Update Website Images</span>
            </Link>
          </div>
        </section>
      </div>
    </AdminLayout>
  );
}

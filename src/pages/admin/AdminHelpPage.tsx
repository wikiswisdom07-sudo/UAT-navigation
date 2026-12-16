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

        <section className="rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white p-6 shadow-[var(--shadow-card)] space-y-4">
          <div>
            <h2 className="text-lg font-bold text-[#17231E]">
              10-Step Campus Mapping Quick-Start Guide
            </h2>
            <p className="mt-1 text-xs text-[#43554D]">
              Follow these steps outdoors on your smartphone for clean building pins and connected walking routes.
            </p>
          </div>

          <ol className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 text-xs text-[#43554D]">
            {[
              {
                title: '1. Enable Precise Location Outdoors',
                body: 'Turn on Precise Location in Chrome (Android) or Safari (iPhone) and stand in clear sky away from thick overhangs.',
              },
              {
                title: '2. Open Start Campus Mapping',
                body: 'Sign in to Admin Home and tap Start Campus Mapping, or choose Map This Place next to any unmapped faculty or location.',
              },
              {
                title: '3. Check Device Readiness',
                body: 'Tap Get My Location and wait 1–3 seconds while GPS locks in. Confirm compass, camera, and internet/backup status.',
              },
              {
                title: '4. Mark Starting Place & Take Photo',
                body: 'Choose New Campus Place, Existing Place, or Faculty/Department at the entrance and snap or choose a clear photo.',
              },
              {
                title: '5. Save Place & Start Walking',
                body: 'Tap Save Place & Start Walking. Your GPS path recorder starts immediately and saves locally if data drops.',
              },
              {
                title: '6. Walk Naturally Along Real Paths',
                body: 'Keep your screen awake and walk along paved walkways or footpaths so the red track mirrors real pedestrian paths.',
              },
              {
                title: '7. Tap Mark This Place at Next Building',
                body: 'At each destination, tap Mark This Place without stopping your walk. Let the multi-sample check settle and save.',
              },
              {
                title: '8. Mark Path Junctions Along Crossroads',
                body: 'Open More Options > Mark a Junction at major path forks so routes from different days can connect cleanly.',
              },
              {
                title: '9. Finish Mapping & Inspect Gaps',
                body: 'Tap Finish Mapping at the end of your walk. Review any sections marked with a GPS gap or record missing links separately.',
              },
              {
                title: '10. Approve & Publish to Public Map',
                body: 'Review places, photos, and connections, then click Approve & Publish Campus Map to make routes live.',
              },
            ].map((item) => (
              <li
                key={item.title}
                className="rounded-lg border border-[#DCE5DF] bg-[#F8FAF9] p-3"
              >
                <p className="font-bold text-[#17231E]">{item.title}</p>
                <p className="mt-1 leading-relaxed">{item.body}</p>
              </li>
            ))}
          </ol>
        </section>

        <section className="rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white p-6 shadow-[var(--shadow-card)] space-y-4">
          <div>
            <h2 className="text-lg font-bold text-[#17231E]">
              Field Troubleshooting Cards
            </h2>
            <p className="mt-1 text-xs text-[#43554D]">
              Quick answers for common smartphone situations in the field.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 text-xs">
            {[
              {
                title: 'Weak or Wide GPS (±30 m+)',
                body: 'Move 5–10 m away from tall concrete walls or thick trees, wait 2–3 seconds, and tap Refresh GPS Position. If still wide, save as Draft and refine coordinates on the Review page.',
              },
              {
                title: 'Camera Pause or Upload Retry',
                body: 'Short camera pauses under 90 seconds resume smoothly. If a photo upload fails on weak mobile data, keep walking and tap Retry Photo or add it later in Review.',
              },
              {
                title: 'Internet Drop During Walk',
                body: 'Recorded track points stay buffered in your phone browser storage and upload in batches once mobile data returns.',
              },
              {
                title: 'Updating Existing Locations',
                body: 'Choose Existing Place on Step 2 or Mark This Place. Check "Update existing coordinates with my current GPS position" only if you are standing at a better outdoor entrance.',
              },
              {
                title: 'Marking Junctions & Crossroads',
                body: 'Mark junctions where sidewalks split toward multiple buildings. In Review or Routes & Closures, split existing walkways at confirmed junctions to join networks cleanly.',
              },
              {
                title: 'Route Review & Endpoint Trimming',
                body: 'Open Inspect Individual GPS Points & Trim Endpoints on Review if stationary warm-up points appeared before you began walking.',
              },
              {
                title: 'Missing Paths / GPS Gaps',
                body: 'Sections with GPS signal gaps are blocked from automatic publishing so students never receive broken straight-line directions. Tap Record Missing Section to walk just that link.',
              },
              {
                title: 'Publication Errors or Permissions',
                body: 'Verify only Reviewer or Super Admin accounts are publishing, check your login session, and ensure the location has valid coordinates or a parent building before publishing.',
              },
            ].map((card) => (
              <div
                key={card.title}
                className="rounded-lg border border-[#DCE5DF] bg-[#F8FAF9] p-3.5"
              >
                <p className="font-bold text-[#17231E]">{card.title}</p>
                <p className="mt-1 text-[#43554D] leading-relaxed">{card.body}</p>
              </div>
            ))}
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

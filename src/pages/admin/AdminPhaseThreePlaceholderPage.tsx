import { Link } from 'react-router-dom';
import { Compass, Map, Route } from 'lucide-react';
import { AdminLayout } from '../../components/admin/AdminLayout';

interface AdminPhaseThreePlaceholderPageProps {
  mode: 'field-mapping' | 'routes';
}

export function AdminPhaseThreePlaceholderPage({
  mode,
}: AdminPhaseThreePlaceholderPageProps) {
  const isFieldMapping = mode === 'field-mapping';

  return (
    <AdminLayout
      title={isFieldMapping ? 'Field Mapping Recorder (Phase 3)' : 'Pedestrian Routes (Phase 3)'}
      subtitle="Reserved workspace for upcoming geospatial field survey and pedestrian path routing tools"
    >
      <div className="max-w-2xl rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white p-6 sm:p-8 shadow-[var(--shadow-card)]">
        <div className="flex items-center gap-3 text-[#205A3E]">
          {isFieldMapping ? (
            <Compass className="h-6 w-6 shrink-0" aria-hidden="true" />
          ) : (
            <Route className="h-6 w-6 shrink-0" aria-hidden="true" />
          )}
          <h2 className="text-lg font-bold text-[#17231E]">
            {isFieldMapping
              ? 'Continuous GPS Walking Survey Scheduled for Phase 3'
              : 'Pedestrian Graph & Dijkstra Routing Scheduled for Phase 3'}
          </h2>
        </div>

        <p className="mt-3 text-sm text-[#43554D] leading-relaxed">
          {isFieldMapping
            ? 'Continuous GPS trail recording, waypoint snapping, and field survey sessions will build directly on the verified campus locations and entrances created in Phase 2.'
            : 'Walkable path nodes, weighted pedestrian edges, temporary path closures, and step-by-step campus routing will connect directly to the verified building entrances recorded in Phase 2.'}
        </p>

        <div className="mt-6 flex flex-wrap gap-3">
          <Link
            to="/admin-nav/map-editor"
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-[var(--radius-control)] bg-[#205A3E] px-4 py-2 text-xs font-semibold text-white hover:bg-[#184730]"
          >
            <Map className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Open Phase 2 Map Editor</span>
          </Link>
          <Link
            to="/admin-nav/locations"
            className="inline-flex min-h-[40px] items-center rounded-[var(--radius-control)] border border-[#DCE5DF] px-4 py-2 text-xs font-semibold text-[#17231E] hover:bg-[#F3F7F4]"
          >
            Manage Campus Locations
          </Link>
        </div>
      </div>
    </AdminLayout>
  );
}

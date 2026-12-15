import { useEffect, useState, type ReactNode } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  Activity,
  Building2,
  CheckSquare,
  Compass,
  ExternalLink,
  FolderTree,
  GraduationCap,
  Image as ImageIcon,
  Layers,
  LogOut,
  Map,
  MapPin,
  Menu,
  Route,
  Settings,
  X,
} from 'lucide-react';
import { BrandLogo } from '../../components/ui/BrandLogo';
import { useAdminAuth } from '../../context/AdminAuthContext';

interface AdminNavItem {
  label: string;
  to: string;
  icon: typeof Map;
  end?: boolean;
  phaseThreeBadge?: boolean;
}

const ADMIN_NAV_ITEMS: readonly AdminNavItem[] = [
  { label: 'Dashboard', to: '/admin-nav', icon: Layers, end: true },
  { label: 'Locations', to: '/admin-nav/locations', icon: MapPin },
  { label: 'Map Editor', to: '/admin-nav/map-editor', icon: Map },
  { label: 'Field Mapping', to: '/admin-nav/field-mapping', icon: Compass },
  { label: 'Pedestrian Routes', to: '/admin-nav/routes', icon: Route },
  { label: 'Review Queue', to: '/admin-nav/review', icon: CheckSquare },
  { label: 'Photographs', to: '/admin-nav/media', icon: ImageIcon },
  { label: 'Faculties', to: '/admin-nav/faculties', icon: Building2 },
  { label: 'Departments', to: '/admin-nav/departments', icon: GraduationCap },
  { label: 'Categories', to: '/admin-nav/categories', icon: FolderTree },
  { label: 'Activity Log', to: '/admin-nav/activity', icon: Activity },
  { label: 'Settings', to: '/admin-nav/settings', icon: Settings },
];

function formatRoleLabel(role: string): string {
  switch (role) {
    case 'super_admin':
      return 'Super Administrator';
    case 'reviewer':
      return 'Reviewer';
    case 'campus_mapper':
      return 'Campus Mapper';
    default:
      return role;
  }
}

export function AdminLayout({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
}) {
  const { membership, signOut } = useAdminAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [drawerOpen, setDrawerOpen] = useState(false);

  // Prevent search engines from indexing administrative pages and clear stray public hashes
  useEffect(() => {
    let robotsMeta = document.querySelector<HTMLMetaElement>('meta[name="robots"]');
    if (!robotsMeta) {
      robotsMeta = document.createElement('meta');
      robotsMeta.name = 'robots';
      document.head.appendChild(robotsMeta);
    }
    robotsMeta.content = 'noindex, nofollow';

    if (location.hash) {
      window.history.replaceState(
        window.history.state,
        '',
        `${location.pathname}${location.search}`,
      );
    }

    return () => {
      if (robotsMeta) {
        robotsMeta.content = 'index, follow';
      }
    };
  }, [location.hash, location.pathname, location.search]);

  const handleSignOut = async () => {
    await signOut();
    navigate({ pathname: '/admin-nav/login', hash: '' }, { replace: true });
  };

  const renderNavLinks = (onItemClick?: () => void) => (
    <nav aria-label="Administrator navigation" className="space-y-1">
      {ADMIN_NAV_ITEMS.map((item) => {
        const Icon = item.icon;
        return (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            onClick={onItemClick}
            className={({ isActive }) =>
              `flex min-h-[42px] items-center justify-between gap-2 rounded-[var(--radius-control)] px-3 py-2 text-sm font-medium transition-colors duration-150 ${
                isActive
                  ? 'bg-[#205A3E] text-white'
                  : 'text-[#43554D] hover:bg-[#F3F7F4] hover:text-[#17231E]'
              }`
            }
          >
            <span className="inline-flex items-center gap-2.5 min-w-0">
              <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="truncate">{item.label}</span>
            </span>
          </NavLink>
        );
      })}
    </nav>
  );

  return (
    <div className="min-h-screen flex bg-[#F3F7F4] text-[#17231E]">
      {/* Desktop Left Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 border-r border-[#DCE5DF] bg-white">
        <div className="flex h-16 items-center justify-between border-b border-[#DCE5DF] px-5">
          <Link to="/admin-nav" aria-label="UAT Navigate Admin Dashboard">
            <BrandLogo variant="dark" />
          </Link>
        </div>

        <div className="flex-1 overflow-y-auto px-3 py-4">{renderNavLinks()}</div>

        <div className="border-t border-[#DCE5DF] p-4 space-y-2">
          <Link
            to="/"
            className="flex min-h-[40px] items-center justify-between rounded-[var(--radius-control)] border border-[#DCE5DF] px-3 py-2 text-xs font-medium text-[#17231E] hover:bg-[#F3F7F4]"
          >
            <span>Public Site</span>
            <ExternalLink className="h-3.5 w-3.5 text-[#39865F]" aria-hidden="true" />
          </Link>
        </div>
      </aside>

      {/* Main Content Wrapper */}
      <div className="flex-1 flex flex-col lg:pl-64 min-w-0">
        {/* Top Admin Header */}
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-[#DCE5DF] bg-white px-4 sm:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setDrawerOpen((prev) => !prev)}
              className="inline-flex h-10 w-10 items-center justify-center rounded-[var(--radius-control)] border border-[#DCE5DF] text-[#17231E] lg:hidden cursor-pointer"
              aria-label="Toggle admin menu"
              aria-expanded={drawerOpen}
            >
              {drawerOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>

            <div className="min-w-0">
              <h1 className="text-base sm:text-lg font-bold text-[#17231E] truncate">
                {title}
              </h1>
              {subtitle ? (
                <p className="hidden sm:block text-xs text-[#61736B] truncate">{subtitle}</p>
              ) : null}
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {membership ? (
              <div className="hidden sm:block text-right">
                <p className="text-xs font-semibold text-[#17231E]">
                  {membership.fullName ?? membership.email}
                </p>
                <p className="text-[11px] text-[#39865F]">{formatRoleLabel(membership.role)}</p>
              </div>
            ) : null}

            <button
              type="button"
              onClick={() => void handleSignOut()}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-[var(--radius-control)] border border-[#DCE5DF] bg-white px-3 py-1.5 text-xs font-medium text-[#17231E] hover:border-[#ED2637] hover:text-[#ED2637] cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Sign Out</span>
            </button>
          </div>
        </header>

        {/* Mobile Navigation Drawer */}
        {drawerOpen ? (
          <div className="border-b border-[#DCE5DF] bg-white p-4 lg:hidden">
            {renderNavLinks(() => setDrawerOpen(false))}
            <div className="mt-3 pt-3 border-t border-[#DCE5DF]">
              <Link
                to="/"
                onClick={() => setDrawerOpen(false)}
                className="flex min-h-[42px] items-center justify-between rounded-[var(--radius-control)] border border-[#DCE5DF] px-3 text-sm font-medium text-[#17231E]"
              >
                <span>View Public Website</span>
                <ExternalLink className="h-4 w-4 text-[#39865F]" aria-hidden="true" />
              </Link>
            </div>
          </div>
        ) : null}

        <main className="flex-1 p-4 sm:p-6 lg:p-8">{children}</main>
      </div>
    </div>
  );
}

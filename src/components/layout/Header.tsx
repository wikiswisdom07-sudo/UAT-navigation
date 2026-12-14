import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Menu, X } from 'lucide-react';
import { PWAInstallButton } from '../pwa/PWAInstallButton';
import { BrandLogo } from '../ui/BrandLogo';
import { Button } from '../ui/Button';
import { Container } from '../ui/Container';

interface NavLinkItem {
  label: string;
  to: string;
}

const NAV_LINKS: readonly NavLinkItem[] = [
  { label: 'Explore Map', to: '/map' },
  { label: 'Directory', to: '/explore' },
  { label: 'About', to: '/about' },
  { label: 'Help', to: '/help' },
];

export function Header() {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const handleCloseMenu = () => {
    setMobileMenuOpen(false);
  };

  return (
    <header className="sticky top-0 z-40 border-b border-[#DCE5DF] bg-white">
      <Container>
        <div className="flex h-16 items-center justify-between gap-6">
          {/* Zone 1: Brand Wordmark */}
          <Link
            to="/"
            className="inline-flex items-center rounded-md py-1 whitespace-nowrap shrink-0"
            aria-label="UAT Navigate home"
          >
            <BrandLogo variant="dark" />
          </Link>

          {/* Zone 2: Concise Navigation Links */}
          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-7 text-sm font-medium text-[#43554D]"
          >
            {NAV_LINKS.map((link) => (
              <Link
                key={link.to}
                to={link.to}
                className="py-1 whitespace-nowrap shrink-0 transition-colors duration-150 hover:text-[#205A3E] hover:underline hover:underline-offset-4"
              >
                {link.label}
              </Link>
            ))}
          </nav>

          {/* Zone 3: Install App (if eligible) + Primary Action */}
          <div className="hidden md:flex items-center gap-2.5 shrink-0">
            <PWAInstallButton compact />
            <Link
              to="/map"
              className="inline-flex min-h-[40px] items-center justify-center rounded-[var(--radius-control)] bg-[#205A3E] px-4 py-2 text-sm font-medium text-white whitespace-nowrap shrink-0 transition-colors duration-150 hover:bg-[#184730]"
            >
              Find a Place
            </Link>
          </div>

          {/* Mobile Menu Toggle */}
          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            className="inline-flex h-11 w-11 items-center justify-center rounded-[var(--radius-control)] border border-[#DCE5DF] text-[#17231E] md:hidden hover:bg-[#F3F7F4] transition-colors duration-150 cursor-pointer"
            aria-expanded={mobileMenuOpen}
            aria-controls="mobile-nav-panel"
            aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
          >
            {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>

        {/* Mobile Drawer */}
        {mobileMenuOpen ? (
          <nav
            id="mobile-nav-panel"
            aria-label="Mobile navigation"
            className="border-t border-[#DCE5DF] py-4 md:hidden"
          >
            <div className="flex flex-col gap-1">
              {NAV_LINKS.map((link) => (
                <Link
                  key={link.to}
                  to={link.to}
                  onClick={handleCloseMenu}
                  className="flex min-h-[44px] items-center rounded-[var(--radius-control)] px-3 text-sm font-medium text-[#17231E] hover:bg-[#F3F7F4]"
                >
                  {link.label}
                </Link>
              ))}
              <div className="pt-3 flex flex-col gap-2">
                <PWAInstallButton />
                <Button
                  href="/map"
                  variant="primary"
                  size="md"
                  className="w-full"
                  onClick={handleCloseMenu}
                >
                  Find a Place
                </Button>
              </div>
            </div>
          </nav>
        ) : null}
      </Container>
    </header>
  );
}

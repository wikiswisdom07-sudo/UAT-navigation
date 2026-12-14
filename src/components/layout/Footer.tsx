import { Link } from 'react-router-dom';
import { BrandLogo } from '../ui/BrandLogo';
import { Container } from '../ui/Container';

export function Footer() {
  const currentYear = new Date().getFullYear();

  return (
    <footer className="bg-[#205A3E] text-white">
      <Container className="py-12 lg:py-14">
        <div className="grid grid-cols-1 gap-10 md:grid-cols-12">
          <div className="md:col-span-5 space-y-3.5">
            <Link to="/" className="inline-block rounded-md">
              <BrandLogo variant="light" />
            </Link>
            <p className="text-sm font-semibold text-white">
              Your Campus. Your Direction. · Explore UAT. Find Your Way.
            </p>
            <p className="text-sm text-[#E6EFE9] leading-relaxed max-w-md">
              A campus wayfinding companion built to help students, staff, parents, and visitors
              locate buildings and services across the University of Africa, Toru-Orua.
            </p>
          </div>

          <div className="md:col-span-3 space-y-3">
            <h3 className="text-sm font-semibold text-white">Explore</h3>
            <ul className="space-y-2 text-sm text-[#E6EFE9]">
              <li>
                <Link to="/map" className="hover:text-white hover:underline underline-offset-4">
                  Interactive Campus Map
                </Link>
              </li>
              <li>
                <Link to="/explore" className="hover:text-white hover:underline underline-offset-4">
                  Campus Directory
                </Link>
              </li>
              <li>
                <Link to="/about" className="hover:text-white hover:underline underline-offset-4">
                  About UAT Navigate
                </Link>
              </li>
              <li>
                <Link to="/help" className="hover:text-white hover:underline underline-offset-4">
                  Help &amp; FAQ
                </Link>
              </li>
              <li>
                <Link to="/privacy" className="hover:text-white hover:underline underline-offset-4">
                  Privacy Information
                </Link>
              </li>
            </ul>
          </div>

          <div className="md:col-span-4 space-y-3">
            <h3 className="text-sm font-semibold text-white">Location</h3>
            <p className="text-sm text-[#E6EFE9] leading-relaxed">
              University of Africa, Toru-Orua
              <br />
              Sagbama Local Government Area
              <br />
              Bayelsa State, Nigeria
            </p>
            <p className="pt-1 text-xs text-[#DCE5DF]">
              <Link
                to="/admin-nav"
                className="hover:text-white hover:underline underline-offset-4"
              >
                Staff &amp; Mapper Portal
              </Link>
            </p>
          </div>
        </div>

        <div className="mt-10 pt-6 border-t border-white/15 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between text-xs text-[#DCE5DF]">
          <p>
            &copy; {currentYear} UAT Navigate. Independent campus navigation prototype; not an
            officially endorsed University of Africa service.
          </p>
          <p className="whitespace-nowrap">Toru-Orua, Bayelsa State</p>
        </div>
      </Container>
    </footer>
  );
}

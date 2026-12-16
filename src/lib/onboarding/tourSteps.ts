import type { GuidedTourStep } from '../../components/onboarding/GuidedTourDialog';

export const ADMIN_TOUR_STORAGE_KEY = 'uat_nav_admin_tour_completed_v1';
export const PUBLIC_TOUR_STORAGE_KEY = 'uat_nav_public_tour_completed_v1';

export const ADMIN_GUIDED_TOUR_STEPS: readonly GuidedTourStep[] = [
  {
    id: 'welcome',
    title: 'Welcome to UAT Navigate Admin',
    description:
      'Use this workspace to map buildings, record real walking paths across Toru-Orua, upload campus photos, and publish verified directions for students and visitors.',
  },
  {
    id: 'start-mapping',
    title: 'Start Campus Mapping',
    description:
      'Tap "Start Campus Mapping" when you are ready to walk on campus. The guided mode walks you through marking places, snapping photos, and recording real footpaths in one flow.',
    targetSelector: '[data-tour-target="admin-start-mapping"]',
  },
  {
    id: 'mark-places',
    title: 'Mark Places & Departments',
    description:
      'During your walk, mark your starting place and every building, faculty, or department you reach so visitors can search and find exact entrances.',
    targetSelector: '[data-tour-target="admin-places-link"]',
  },
  {
    id: 'add-photos',
    title: 'Add Photographs Anytime',
    description:
      'Take fresh photos directly with your phone camera or choose saved photos from your gallery. Photos always show an instant preview and stay private until you publish them.',
    targetSelector: '[data-tour-target="admin-media-link"]',
  },
  {
    id: 'review-publish',
    title: 'Review and Publish',
    description:
      'After finishing a walk, review your places and walking paths in one checklist, confirm connections, and publish updates directly to the public campus map.',
    targetSelector: '[data-tour-target="admin-review-link"]',
  },
  {
    id: 'manage-records',
    title: 'Manage Existing Places & Faculties',
    description:
      'Use Places and Faculties & Departments to organize buildings, indoor rooms, and see which academic units still need their campus location captured.',
    targetSelector: '[data-tour-target="admin-faculties-link"]',
  },
  {
    id: 'website-images',
    title: 'Update Website Images',
    description:
      'Switch to Website Images inside Photos & Website Images to upload the landing hero banner, campus showcase photos, or the authorized UAT crest.',
    targetSelector: '[data-tour-target="admin-media-link"]',
  },
  {
    id: 'advanced-tools',
    title: 'Advanced Tools When Needed',
    description:
      'Detailed GIS controls like manual coordinates, footpath closures, survey history, and diagnostics live neatly inside the Advanced Tools drawer in the sidebar.',
    targetSelector: '[data-tour-target="admin-advanced-toggle"]',
  },
];

export const PUBLIC_VISITOR_TOUR_STEPS: readonly GuidedTourStep[] = [
  {
    id: 'welcome',
    title: 'Welcome to UAT Campus Map',
    description:
      'Explore buildings, faculties, departments, and walking paths across Toru-Orua. Tap any marker or search at the top to begin.',
  },
  {
    id: 'search',
    title: 'Search Any Building or Department',
    description:
      'Type the name or abbreviation of any faculty, department, office, or campus service inside the floating search bar.',
    targetSelector: '[data-tour-target="public-search-box"]',
  },
  {
    id: 'categories',
    title: 'Filter Places by Category',
    description:
      'Swipe or tap the category strip beside the search bar to highlight only faculties, departments, libraries, hostels, or services.',
    targetSelector: '[data-tour-target="public-category-strip"]',
  },
  {
    id: 'directions',
    title: 'Get Walking Directions',
    description:
      'Tap the Directions button next to Search to pick "Where are you?" and "Where are you going?" and start guided walking navigation.',
    targetSelector: '[data-tour-target="public-directions-btn"]',
  },
  {
    id: 'layers',
    title: 'Switch Map Views',
    description:
      'Open Layers in the bottom corner to switch between Standard Map, Campus Only view, or optional satellite/terrain layers when enabled.',
    targetSelector: '[data-tour-target="map-layers-btn"]',
  },
  {
    id: 'building-info',
    title: 'Preview Photos & Entrance Help',
    description:
      'Tap any pin on the map to open its preview card with building photos, entrance instructions, walking directions, and shareable links.',
    targetSelector: '[data-tour-target="public-place-card"]',
  },
];

export function hasCompletedTour(storageKey: string): boolean {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return false;
    return window.localStorage.getItem(storageKey) === 'true';
  } catch {
    return false;
  }
}

export function markTourCompleted(storageKey: string): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(storageKey, 'true');
  } catch {
    // Ignore storage restriction errors
  }
}

export function resetTourCompleted(storageKey: string): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.removeItem(storageKey);
  } catch {
    // Ignore storage restriction errors
  }
}

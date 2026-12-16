export type CampusCategoryVisualKey =
  | 'faculty'
  | 'department'
  | 'classroom'
  | 'office'
  | 'library'
  | 'printing'
  | 'health'
  | 'food'
  | 'shop'
  | 'hostel'
  | 'sports'
  | 'gate'
  | 'landmark'
  | 'general';

export interface MarkerVisualSpec {
  key: CampusCategoryVisualKey;
  label: string;
  color: string;
  ringColor: string;
  svgInner: string;
}

const VISUAL_SPECS: Record<CampusCategoryVisualKey, MarkerVisualSpec> = {
  faculty: {
    key: 'faculty',
    label: 'Faculty',
    color: '#205A3E',
    ringColor: 'rgba(32, 90, 62, 0.24)',
    svgInner:
      '<path d="M12 4L3 8.5l9 4.5 9-4.5L12 4zm-6 7.2V16c0 1.8 2.7 3.2 6 3.2s6-1.4 6-3.2v-4.8l-6 3-6-3z" fill="currentColor"/>',
  },
  department: {
    key: 'department',
    label: 'Department',
    color: '#2E6F4E',
    ringColor: 'rgba(46, 111, 78, 0.24)',
    svgInner:
      '<path d="M4 20h16v-2H4v2zm2-4h3v-6H6v6zm5 0h2V7h-2v9zm5 0h3v-4h-3v4z" fill="currentColor"/>',
  },
  classroom: {
    key: 'classroom',
    label: 'Classroom / Hall',
    color: '#39865F',
    ringColor: 'rgba(57, 134, 95, 0.24)',
    svgInner:
      '<path d="M4 5h16a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zm3 13h10v2H7v-2z" fill="currentColor"/>',
  },
  office: {
    key: 'office',
    label: 'Office',
    color: '#17231E',
    ringColor: 'rgba(23, 35, 30, 0.22)',
    svgInner:
      '<path d="M5 20V4h9v4h5v12H5zm3-11h2V7H8v2zm0 4h2v-2H8v2zm4-4h2V7h-2v2zm0 4h2v-2h-2v2zm4 4v-6h-2v6h2z" fill="currentColor"/>',
  },
  library: {
    key: 'library',
    label: 'Library',
    color: '#1D4ED8',
    ringColor: 'rgba(29, 78, 216, 0.24)',
    svgInner:
      '<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H11v16H6.5A2.5 2.5 0 0 0 4 21.5V5.5zm16 0A2.5 2.5 0 0 0 17.5 3H13v16h4.5a2.5 2.5 0 0 1 2.5 2.5V5.5z" fill="currentColor"/>',
  },
  printing: {
    key: 'printing',
    label: 'Printing',
    color: '#334155',
    ringColor: 'rgba(51, 65, 85, 0.24)',
    svgInner:
      '<path d="M7 3h10v4H7V3zm-3 6h16a2 2 0 0 1 2 2v5h-4v4H6v-4H2v-5a2 2 0 0 1 2-2zm4 7v2h8v-2H8z" fill="currentColor"/>',
  },
  health: {
    key: 'health',
    label: 'Health Centre',
    color: '#ED2637',
    ringColor: 'rgba(237, 38, 55, 0.24)',
    svgInner:
      '<path d="M10 4h4v6h6v4h-6v6h-4v-6H4v-4h6V4z" fill="currentColor"/>',
  },
  food: {
    key: 'food',
    label: 'Food / Cafeteria',
    color: '#0F766E',
    ringColor: 'rgba(15, 118, 110, 0.24)',
    svgInner:
      '<path d="M7 3v7a2 2 0 0 0 2 2v9h2v-9a2 2 0 0 0 2-2V3h-2v5H9V3H7zm9 0c-1.7 0-3 1.8-3 4v4h2v10h2V3h-1z" fill="currentColor"/>',
  },
  shop: {
    key: 'shop',
    label: 'Shop / Service',
    color: '#43554D',
    ringColor: 'rgba(67, 85, 77, 0.24)',
    svgInner:
      '<path d="M6 7V6a6 6 0 1 1 12 0v1h2v13H4V7h2zm2 0h8V6a4 4 0 1 0-8 0v1z" fill="currentColor"/>',
  },
  hostel: {
    key: 'hostel',
    label: 'Hostel',
    color: '#2563EB',
    ringColor: 'rgba(37, 99, 235, 0.22)',
    svgInner:
      '<path d="M3 7v11h2v-3h14v3h2v-6a3 3 0 0 0-3-3h-7v4H5V7H3zm4.5 2a2 2 0 1 0 0 4 2 2 0 0 0 0-4z" fill="currentColor"/>',
  },
  sports: {
    key: 'sports',
    label: 'Sports',
    color: '#15803D',
    ringColor: 'rgba(21, 128, 61, 0.24)',
    svgInner:
      '<path d="M6 4h12v3a5 5 0 0 1-4 4.9V15h3v2H7v-2h3v-3.1A5 5 0 0 1 6 7V4z" fill="currentColor"/>',
  },
  gate: {
    key: 'gate',
    label: 'Campus Gate',
    color: '#17231E',
    ringColor: 'rgba(23, 35, 30, 0.24)',
    svgInner:
      '<path d="M4 20V8l8-4 8 4v12h-3v-7H7v7H4zm6 0v-5h4v5h-4z" fill="currentColor"/>',
  },
  landmark: {
    key: 'landmark',
    label: 'Landmark',
    color: '#205A3E',
    ringColor: 'rgba(32, 90, 62, 0.24)',
    svgInner:
      '<path d="M12 3l2.6 5.4 6 .9-4.3 4.2 1 6-5.3-2.8-5.3 2.8 1-6L3.4 9.3l6-.9L12 3z" fill="currentColor"/>',
  },
  general: {
    key: 'general',
    label: 'Campus Place',
    color: '#205A3E',
    ringColor: 'rgba(32, 90, 62, 0.24)',
    svgInner:
      '<circle cx="12" cy="12" r="4.5" fill="currentColor"/>',
  },
};

export function classifyCategoryVisualKey(
  categoryName?: string | null,
  categorySlug?: string | null,
): CampusCategoryVisualKey {
  const combined = `${categorySlug ?? ''} ${categoryName ?? ''}`.toLowerCase();
  if (!combined.trim()) return 'general';
  if (combined.includes('facult')) return 'faculty';
  if (combined.includes('depart')) return 'department';
  if (
    combined.includes('lecture') ||
    combined.includes('class') ||
    combined.includes('hall') ||
    combined.includes('lab') ||
    combined.includes('theatre')
  ) {
    return 'classroom';
  }
  if (
    combined.includes('office') ||
    combined.includes('admin') ||
    combined.includes('senate') ||
    combined.includes('registry') ||
    combined.includes('bursar')
  ) {
    return 'office';
  }
  if (combined.includes('librar')) return 'library';
  if (combined.includes('print') || combined.includes('cyber') || combined.includes('copy')) {
    return 'printing';
  }
  if (
    combined.includes('health') ||
    combined.includes('clinic') ||
    combined.includes('medical') ||
    combined.includes('sick')
  ) {
    return 'health';
  }
  if (
    combined.includes('food') ||
    combined.includes('cafeter') ||
    combined.includes('dining') ||
    combined.includes('canteen')
  ) {
    return 'food';
  }
  if (
    combined.includes('shop') ||
    combined.includes('bookshop') ||
    combined.includes('bank') ||
    combined.includes('atm') ||
    combined.includes('market')
  ) {
    return 'shop';
  }
  if (combined.includes('hostel') || combined.includes('dorm') || combined.includes('hall of residence')) {
    return 'hostel';
  }
  if (combined.includes('sport') || combined.includes('field') || combined.includes('stadium') || combined.includes('pitch')) {
    return 'sports';
  }
  if (combined.includes('gate') || combined.includes('entrance') || combined.includes('transport') || combined.includes('park')) {
    return 'gate';
  }
  if (combined.includes('landmark') || combined.includes('auditorium') || combined.includes('chapel') || combined.includes('mosque')) {
    return 'landmark';
  }
  return 'general';
}

export function getMarkerVisualSpec(
  categoryName?: string | null,
  categorySlug?: string | null,
): MarkerVisualSpec {
  return VISUAL_SPECS[classifyCategoryVisualKey(categoryName, categorySlug)];
}

export function isNearbyExternalLocation(params: {
  categoryName?: string | null;
  categorySlug?: string | null;
  description?: string | null;
  provenance?: string | null;
}): boolean {
  const text = `${params.categorySlug ?? ''} ${params.categoryName ?? ''} ${params.description ?? ''} ${params.provenance ?? ''}`.toLowerCase();
  return (
    text.includes('nearby') ||
    text.includes('off-campus') ||
    text.includes('off campus') ||
    text.includes('surrounding') ||
    text.includes('toru-orua town') ||
    text.includes('external')
  );
}

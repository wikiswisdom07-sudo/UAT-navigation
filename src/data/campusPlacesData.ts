import type {
  AudienceHighlight,
  CampusPlace,
  FaqItem,
  GuideStep,
  PlaceCategoryInfo,
} from '../types/navigation';

export const CAMPUS_PLACES: readonly CampusPlace[] = [
  {
    id: 'main-gate',
    name: 'UAT Main Entrance Gate',
    shortLabel: 'Main Gate',
    category: 'services',
    categoryLabel: 'Campus Entry & Security',
    campusArea: 'South Campus Approach',
    entranceNote: 'Primary security checkpoint and pedestrian entry along the Toru-Orua access road.',
    description:
      'Main arrival point for students, parents, staff, and visitors entering the University of Africa, Toru-Orua.',
    photoKey: 'mainGate',
    mapPoint: { x: 132, y: 396 },
    walkDistanceMeters: 0,
    walkMinutes: 0,
    routeFromGate: [[132, 396]],
  },
  {
    id: 'senate-admin',
    name: 'Senate & Central Administration Building',
    shortLabel: 'Senate Building',
    category: 'administrative',
    categoryLabel: 'Administration',
    campusArea: 'Central Campus',
    entranceNote: 'Main portico faces the central walkway; visitor reception is inside the ground lobby.',
    description:
      'Houses the Registry, Admissions Office, Bursary, and principal university administrative offices.',
    photoKey: 'senateBuilding',
    mapPoint: { x: 356, y: 268 },
    walkDistanceMeters: 340,
    walkMinutes: 4,
    routeFromGate: [
      [132, 396],
      [212, 342],
      [295, 298],
      [356, 268],
    ],
  },
  {
    id: 'university-library',
    name: 'University Central Library',
    shortLabel: 'Central Library',
    category: 'academic',
    categoryLabel: 'Libraries & Study',
    campusArea: 'Central Campus',
    entranceNote: 'Front glass foyer entrance with stepped ramp access along the library courtyard.',
    description:
      'Quiet reading rooms, reference shelves, academic collections, and digital study spaces for students and faculty.',
    photoKey: 'centralLibrary',
    mapPoint: { x: 470, y: 204 },
    walkDistanceMeters: 490,
    walkMinutes: 6,
    routeFromGate: [
      [132, 396],
      [212, 342],
      [295, 298],
      [410, 238],
      [470, 204],
    ],
  },
  {
    id: 'faculty-sciences',
    name: 'Faculty of Basic & Applied Sciences',
    shortLabel: 'Faculty of Sciences',
    category: 'academic',
    categoryLabel: 'Faculties & Departments',
    campusArea: 'North-West Academic Area',
    entranceNote: 'Covered courtyard entrance beside the science laboratory and lecture wing.',
    description:
      'Home to Computer Science, Biological Sciences, Chemistry, Mathematics, and undergraduate teaching laboratories.',
    photoKey: 'facultySciences',
    mapPoint: { x: 256, y: 158 },
    walkDistanceMeters: 420,
    walkMinutes: 5,
    routeFromGate: [
      [132, 396],
      [212, 342],
      [230, 250],
      [256, 158],
    ],
  },
  {
    id: 'lecture-complex',
    name: 'Main Lecture Theatre Complex',
    shortLabel: 'Lecture Theatres',
    category: 'academic',
    categoryLabel: 'Lecture Venues',
    campusArea: 'East Academic Area',
    entranceNote: 'Use the twin side staircases facing the main east pedestrian walkway.',
    description:
      'Tiered lecture halls used for general studies courses, cross-faculty classes, and semester examinations.',
    photoKey: 'lectureComplex',
    mapPoint: { x: 598, y: 274 },
    walkDistanceMeters: 580,
    walkMinutes: 7,
    routeFromGate: [
      [132, 396],
      [212, 342],
      [295, 298],
      [470, 290],
      [598, 274],
    ],
  },
  {
    id: 'ict-centre',
    name: 'ICT & CBT Examination Centre',
    shortLabel: 'ICT Centre',
    category: 'services',
    categoryLabel: 'Digital & Exam Services',
    campusArea: 'Central-East Campus',
    entranceNote: 'Student check-in desk is accessed from the south veranda entrance.',
    description:
      'Campus computing hub for student portal support, course registration assistance, and computer-based tests.',
    photoKey: 'ictCentre',
    mapPoint: { x: 554, y: 138 },
    walkDistanceMeters: 620,
    walkMinutes: 8,
    routeFromGate: [
      [132, 396],
      [212, 342],
      [295, 298],
      [410, 238],
      [470, 204],
      [554, 138],
    ],
  },
  {
    id: 'health-centre',
    name: 'University Health Centre',
    shortLabel: 'Health Centre',
    category: 'student-life',
    categoryLabel: 'Medical & Welfare',
    campusArea: 'West Campus Road',
    entranceNote: 'Direct pedestrian and vehicle bay entrance off the western campus road.',
    description:
      'Campus clinic providing outpatient care, medical clearance for new students, pharmacy services, and first aid.',
    photoKey: 'healthCentre',
    mapPoint: { x: 162, y: 244 },
    walkDistanceMeters: 260,
    walkMinutes: 3,
    routeFromGate: [
      [132, 396],
      [148, 315],
      [162, 244],
    ],
  },
  {
    id: 'student-centre',
    name: 'Student Affairs & Hostel Commons',
    shortLabel: 'Student Commons',
    category: 'student-life',
    categoryLabel: 'Student Life & Hostels',
    campusArea: 'North-East Residential Area',
    entranceNote: 'Accessible plaza approach connecting student dining areas and residential hostels.',
    description:
      'Central gathering point for student affairs support, dining stalls, relaxation lounges, and hostel walkways.',
    photoKey: 'studentCommons',
    mapPoint: { x: 668, y: 172 },
    walkDistanceMeters: 710,
    walkMinutes: 9,
    routeFromGate: [
      [132, 396],
      [212, 342],
      [295, 298],
      [470, 290],
      [598, 274],
      [668, 172],
    ],
  },
];

export const PLACE_CATEGORIES: readonly PlaceCategoryInfo[] = [
  {
    id: 'academic',
    title: 'Faculties, Libraries & Lecture Halls',
    examples: 'Faculty of Sciences · Central Library · Lecture Theatres',
    summary:
      'Find faculty blocks, departmental offices, study rooms, and examination venues across campus.',
    placeCountLabel: '3 key landmarks',
  },
  {
    id: 'administrative',
    title: 'Senate & Administrative Offices',
    examples: 'Senate Building · Registry · Admissions · Bursary',
    summary:
      'Go directly to admissions, clearance counters, and central university offices without guesswork.',
    placeCountLabel: '1 central complex',
  },
  {
    id: 'services',
    title: 'ICT Centre, Gates & Campus Services',
    examples: 'ICT & CBT Hall · Main Entrance Gate · Security Post',
    summary:
      'Locate portal help desks, computer-based test venues, and main campus access points.',
    placeCountLabel: '2 service hubs',
  },
  {
    id: 'student-life',
    title: 'Health Centre, Hostels & Dining',
    examples: 'University Clinic · Student Commons · Residential Halls',
    summary:
      'Reach campus healthcare, dining areas, student affairs offices, and residential zones easily.',
    placeCountLabel: '2 student areas',
  },
];

export const GUIDE_STEPS: readonly GuideStep[] = [
  {
    stepNumber: '01',
    title: 'Search for a building or office',
    summary:
      'Type the name of a faculty, lecture hall, library, or administrative office, or filter by category.',
  },
  {
    stepNumber: '02',
    title: 'Preview your walking path',
    summary:
      'See where the destination sits on the Toru-Orua campus map alongside approximate walking time and distance.',
  },
  {
    stepNumber: '03',
    title: 'Follow clear entrance guidance',
    summary:
      'Check which side of the building to enter and view landmark notes before you walk up to the door.',
  },
];

export const AUDIENCE_HIGHLIGHTS: readonly AudienceHighlight[] = [
  {
    id: 'new-students',
    audience: 'New Students',
    title: 'Clearance and first-week lectures made easier',
    description:
      'Locate Admissions, the Health Centre, ICT registration desks, and lecture halls from day one without constantly asking for directions.',
  },
  {
    id: 'visitors-parents',
    audience: 'Parents & Visitors',
    title: 'Straightforward arrival from the Main Gate',
    description:
      'Know how far key buildings are on foot and find the main visitor entrance of the Senate Building or faculties with confidence.',
  },
  {
    id: 'staff-returning',
    audience: 'Returning Students & Staff',
    title: 'Quick lookup across unfamiliar campus wings',
    description:
      'Check examination halls, cross-faculty lecture venues, and campus services cleanly from your phone while moving between classes.',
  },
];

export const FAQ_ITEMS: readonly FaqItem[] = [
  {
    id: 'who-can-use',
    question: 'Who is UAT Navigate built for?',
    answer:
      'UAT Navigate is designed for newly admitted students, returning students, lecturers, administrative staff, parents, and first-time visitors finding their way around the University of Africa, Toru-Orua.',
  },
  {
    id: 'mobile-friendly',
    question: 'Does UAT Navigate work on mobile phones?',
    answer:
      'Yes. Every search bar, map control, place card, and navigation menu is sized for comfortable touch use on smartphones while walking around campus.',
  },
  {
    id: 'how-accurate',
    question: 'How accurate are the walking routes and campus details?',
    answer:
      'This public preview illustrates campus landmarks, building zones, entrance notes, and approximate walking distances from the Main Gate. Campus locations and footpath details continue to be verified and expanded.',
  },
  {
    id: 'official-affiliation',
    question: 'Is this an official University of Africa, Toru-Orua website?',
    answer:
      'No. UAT Navigate is currently an independent campus navigation prototype created for the University of Africa, Toru-Orua community and is not presented as an officially endorsed university portal unless institutional approval is granted.',
  },
  {
    id: 'campus-photos',
    question: 'Why do some building cards show photo placeholders?',
    answer:
      'UAT Navigate only displays genuine, authorized photographs of University of Africa, Toru-Orua buildings. Where verified campus photos have not yet been supplied, an honest placeholder appears instead of stock or fabricated images.',
  },
];

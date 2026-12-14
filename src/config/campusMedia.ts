import type { CampusPhotoKey } from '../types/navigation';

export interface CampusPhotoAsset {
  /** Path to an approved UAT photograph (e.g. '/media/uat-main-gate.jpg') or null when pending */
  src: string | null;
  alt: string;
  title: string;
  caption: string;
  recommendedFilename: string;
  recommendedDimensions: string;
  sourceNote: string;
}

export interface UniversityCrestConfig {
  /** Set to '/media/uat-crest.png' only when official institutional authorization is granted */
  src: string | null;
  alt: string;
  authorized: boolean;
}

export const UNIVERSITY_CREST_CONFIG: UniversityCrestConfig = {
  src: null,
  alt: 'University of Africa, Toru-Orua official crest',
  authorized: false,
};

/**
 * Configurable registry for genuine University of Africa, Toru-Orua photographs.
 * Add verified photos to `public/media/` (optimized JPEG/WebP for mobile) and set `src`
 * plus `sourceNote` below. No fabricated or third-party campus photos are used.
 */
export const CAMPUS_PHOTO_ASSETS: Record<CampusPhotoKey, CampusPhotoAsset> = {
  campusHero: {
    src: null,
    alt: 'Aerial or main walkway view of the University of Africa, Toru-Orua campus',
    title: 'University of Africa, Toru-Orua',
    caption: 'Main Campus Grounds, Toru-Orua',
    recommendedFilename: 'public/media/uat-campus-overview.webp',
    recommendedDimensions: '1600×1066 px (3:2 or 4:3, < 250 KB)',
    sourceNote: 'Pending verified campus overview photograph from UAT media or field capture.',
  },
  mainGate: {
    src: null,
    alt: 'Main Entrance Gate of the University of Africa, Toru-Orua',
    title: 'Main Entrance Gate',
    caption: 'Primary Toru-Orua Campus Approach',
    recommendedFilename: 'public/media/uat-main-gate.webp',
    recommendedDimensions: '1200×750 px (16:10, < 180 KB)',
    sourceNote: 'Pending verified photograph of the UAT Main Entrance Gate.',
  },
  senateBuilding: {
    src: null,
    alt: 'Senate and Administrative Building at the University of Africa, Toru-Orua',
    title: 'Senate & Central Administration',
    caption: 'Registry, Admissions & Administrative Offices',
    recommendedFilename: 'public/media/uat-senate-building.webp',
    recommendedDimensions: '1200×750 px (16:10, < 180 KB)',
    sourceNote: 'Pending verified photograph of the UAT Senate Building.',
  },
  centralLibrary: {
    src: null,
    alt: 'University Central Library at Toru-Orua',
    title: 'University Central Library',
    caption: 'Reading Halls & Digital Research Resources',
    recommendedFilename: 'public/media/uat-library.webp',
    recommendedDimensions: '1200×750 px (16:10, < 180 KB)',
    sourceNote: 'Pending verified photograph of the UAT Library.',
  },
  facultySciences: {
    src: null,
    alt: 'Faculty of Basic and Applied Sciences building at UAT Toru-Orua',
    title: 'Faculty of Basic & Applied Sciences',
    caption: 'Science Departments & Laboratories',
    recommendedFilename: 'public/media/uat-faculty-sciences.webp',
    recommendedDimensions: '1200×750 px (16:10, < 180 KB)',
    sourceNote: 'Pending verified photograph of the Faculty of Basic & Applied Sciences.',
  },
  lectureComplex: {
    src: null,
    alt: 'Main Lecture Theatre Complex at UAT Toru-Orua',
    title: 'Main Lecture Theatre Complex',
    caption: 'General Studies & Lecture Halls',
    recommendedFilename: 'public/media/uat-lecture-complex.webp',
    recommendedDimensions: '1200×750 px (16:10, < 180 KB)',
    sourceNote: 'Pending verified photograph of the Lecture Theatre Complex.',
  },
  ictCentre: {
    src: null,
    alt: 'Directorate of ICT and CBT Examination Centre at UAT Toru-Orua',
    title: 'ICT & CBT Centre',
    caption: 'Student Portal Support & Computer-Based Testing',
    recommendedFilename: 'public/media/uat-ict-centre.webp',
    recommendedDimensions: '1200×750 px (16:10, < 180 KB)',
    sourceNote: 'Pending verified photograph of the ICT & CBT Centre.',
  },
  healthCentre: {
    src: null,
    alt: 'University Health Centre at UAT Toru-Orua',
    title: 'University Health Centre',
    caption: 'Outpatient Clinic & First-Aid Care',
    recommendedFilename: 'public/media/uat-health-centre.webp',
    recommendedDimensions: '1200×750 px (16:10, < 180 KB)',
    sourceNote: 'Pending verified photograph of the University Health Centre.',
  },
  studentCommons: {
    src: null,
    alt: 'Student Affairs and Hostel Commons area at UAT Toru-Orua',
    title: 'Student Affairs & Hostel Commons',
    caption: 'Dining, Student Lounge & Hostel Access',
    recommendedFilename: 'public/media/uat-student-commons.webp',
    recommendedDimensions: '1200×750 px (16:10, < 180 KB)',
    sourceNote: 'Pending verified photograph of the Student Commons & Hostels.',
  },
};

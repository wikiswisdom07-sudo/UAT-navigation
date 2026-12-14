export type PlaceCategoryId =
  | 'all'
  | 'academic'
  | 'administrative'
  | 'services'
  | 'student-life';

export type CampusPhotoKey =
  | 'campusHero'
  | 'mainGate'
  | 'senateBuilding'
  | 'centralLibrary'
  | 'facultySciences'
  | 'lectureComplex'
  | 'ictCentre'
  | 'healthCentre'
  | 'studentCommons';

export interface CampusPlace {
  id: string;
  name: string;
  shortLabel: string;
  category: Exclude<PlaceCategoryId, 'all'>;
  categoryLabel: string;
  campusArea: string;
  entranceNote: string;
  description: string;
  photoKey: CampusPhotoKey;
  /** Relative layout point on the 800x500 interactive campus overview */
  mapPoint: {
    x: number;
    y: number;
  };
  /** Approximate walking distance in meters from Main Entrance Gate */
  walkDistanceMeters: number;
  /** Approximate walking duration in minutes from Main Entrance Gate */
  walkMinutes: number;
  /** Pedestrian route waypoints from Main Entrance Gate */
  routeFromGate: ReadonlyArray<readonly [number, number]>;
}

export interface PlaceCategoryInfo {
  id: Exclude<PlaceCategoryId, 'all'>;
  title: string;
  examples: string;
  summary: string;
  placeCountLabel: string;
}

export interface GuideStep {
  stepNumber: string;
  title: string;
  summary: string;
}

export interface AudienceHighlight {
  id: string;
  audience: string;
  title: string;
  description: string;
}

export interface FaqItem {
  id: string;
  question: string;
  answer: string;
}

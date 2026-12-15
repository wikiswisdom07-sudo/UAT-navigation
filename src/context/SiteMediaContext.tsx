import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  CAMPUS_PHOTO_ASSETS,
  UNIVERSITY_CREST_CONFIG,
  type CampusPhotoAsset,
  type UniversityCrestConfig,
} from '../config/campusMedia';
import {
  fetchPublicSiteMedia,
  type PublicSiteMediaRecord,
} from '../lib/services/campusDataService';
import type { CampusPhotoKey } from '../types/navigation';

interface SiteMediaContextValue {
  loaded: boolean;
  assetsBySlot: Record<string, PublicSiteMediaRecord>;
  getCampusPhoto: (photoKey: CampusPhotoKey) => CampusPhotoAsset;
  universityCrest: UniversityCrestConfig;
  refreshSiteMedia: () => Promise<void>;
}

const SiteMediaContext = createContext<SiteMediaContextValue | null>(null);

export function mergeCampusPhotoAsset(
  photoKey: CampusPhotoKey,
  override?: PublicSiteMediaRecord,
): CampusPhotoAsset {
  const fallback = CAMPUS_PHOTO_ASSETS[photoKey];
  if (!override) {
    return fallback;
  }

  return {
    ...fallback,
    src: override.publicUrl,
    alt: override.alt_text || fallback.alt,
    title: override.title || fallback.title,
    caption: override.caption ?? fallback.caption,
    sourceNote: override.photographer_or_source ?? fallback.sourceNote,
  };
}

export function mergeUniversityCrestConfig(
  override?: PublicSiteMediaRecord,
): UniversityCrestConfig {
  if (!override || !override.is_authorized || !override.publicUrl) {
    return UNIVERSITY_CREST_CONFIG;
  }

  return {
    src: override.publicUrl,
    alt: override.alt_text || UNIVERSITY_CREST_CONFIG.alt,
    authorized: true,
  };
}

export function SiteMediaProvider({ children }: { children: ReactNode }) {
  const [loaded, setLoaded] = useState(false);
  const [records, setRecords] = useState<PublicSiteMediaRecord[]>([]);

  const refreshSiteMedia = useCallback(async () => {
    const data = await fetchPublicSiteMedia();
    setRecords(data);
    setLoaded(true);
  }, []);

  useEffect(() => {
    void refreshSiteMedia();
  }, [refreshSiteMedia]);

  const assetsBySlot = useMemo(() => {
    const map: Record<string, PublicSiteMediaRecord> = {};
    for (const item of records) {
      map[item.slot_key] = item;
    }
    return map;
  }, [records]);

  const getCampusPhoto = useCallback(
    (photoKey: CampusPhotoKey) => mergeCampusPhotoAsset(photoKey, assetsBySlot[photoKey]),
    [assetsBySlot],
  );

  const universityCrest = useMemo(
    () => mergeUniversityCrestConfig(assetsBySlot.universityCrest),
    [assetsBySlot],
  );

  return (
    <SiteMediaContext.Provider
      value={{
        loaded,
        assetsBySlot,
        getCampusPhoto,
        universityCrest,
        refreshSiteMedia,
      }}
    >
      {children}
    </SiteMediaContext.Provider>
  );
}

export function useSiteMediaOptional(): {
  getCampusPhoto: (photoKey: CampusPhotoKey) => CampusPhotoAsset;
  universityCrest: UniversityCrestConfig;
  refreshSiteMedia: () => Promise<void>;
} {
  const ctx = useContext(SiteMediaContext);
  if (ctx) {
    return ctx;
  }
  return {
    getCampusPhoto: (photoKey) => CAMPUS_PHOTO_ASSETS[photoKey],
    universityCrest: UNIVERSITY_CREST_CONFIG,
    refreshSiteMedia: async () => {},
  };
}

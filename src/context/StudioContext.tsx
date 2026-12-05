import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { apiFetch } from '../api';
import type {
  StudioElementItem,
  StudioIconOverride,
  StudioMenuItem,
  StudioPageItem,
  StudioPublishedState,
  StudioThemeConfig,
} from '../types';

const EMPTY_STUDIO_STATE: StudioPublishedState = {
  theme: {},
  pages: [],
  elements: [],
  icons: {},
  menus: [],
  disabledFeatures: [],
};

interface StudioContextValue {
  published: StudioPublishedState;
  loading: boolean;
  refreshStudio: () => Promise<void>;
  getIconOverride: (iconKey: string) => StudioIconOverride | null;
  isFeatureDisabled: (featureKey: string) => boolean;
  getElementsForPage: (pageKey: string, region?: string) => StudioElementItem[];
  getCustomMenus: (location: string) => StudioMenuItem[];
  getCustomPage: (slug: string) => StudioPageItem | null;
  theme: StudioThemeConfig;
}

const StudioContext = createContext<StudioContextValue>({
  published: EMPTY_STUDIO_STATE,
  loading: false,
  refreshStudio: async () => {},
  getIconOverride: () => null,
  isFeatureDisabled: () => false,
  getElementsForPage: () => [],
  getCustomMenus: () => [],
  getCustomPage: () => null,
  theme: {},
});

export function StudioProvider({ children }: { children: ReactNode }) {
  const [published, setPublished] = useState<StudioPublishedState>(EMPTY_STUDIO_STATE);
  const [loading, setLoading] = useState(true);

  const refreshStudio = useCallback(async () => {
    try {
      const data = await apiFetch<StudioPublishedState>('/api/studio/published');
      setPublished({
        theme: data.theme ?? {},
        pages: Array.isArray(data.pages) ? data.pages : [],
        elements: Array.isArray(data.elements) ? data.elements : [],
        icons: data.icons ?? {},
        menus: Array.isArray(data.menus) ? data.menus : [],
        disabledFeatures: Array.isArray(data.disabledFeatures) ? data.disabledFeatures : [],
      });
    } catch {
      // keep existing published state on transient error
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshStudio();
  }, [refreshStudio]);

  useEffect(() => {
    const root = document.documentElement;
    const t = published.theme;
    if (t.primaryColor) root.style.setProperty('--studio-primary', t.primaryColor);
    else root.style.removeProperty('--studio-primary');
    if (t.accentColor) root.style.setProperty('--studio-accent', t.accentColor);
    else root.style.removeProperty('--studio-accent');
    if (typeof t.cardRadius === 'number') root.style.setProperty('--studio-radius', `${t.cardRadius}px`);
    else root.style.removeProperty('--studio-radius');
  }, [published.theme]);

  const getIconOverride = useCallback(
    (iconKey: string): StudioIconOverride | null => {
      return published.icons[iconKey] ?? null;
    },
    [published.icons]
  );

  const isFeatureDisabled = useCallback(
    (featureKey: string): boolean => {
      return published.disabledFeatures.includes(featureKey);
    },
    [published.disabledFeatures]
  );

  const getElementsForPage = useCallback(
    (pageKey: string, region?: string): StudioElementItem[] => {
      return published.elements
        .filter((el) => el.pageKey === pageKey && (!region || el.region === region))
        .sort((a, b) => a.sortOrder - b.sortOrder);
    },
    [published.elements]
  );

  const getCustomMenus = useCallback(
    (location: string): StudioMenuItem[] => {
      return published.menus
        .filter((m) => m.location === location)
        .sort((a, b) => a.sortOrder - b.sortOrder);
    },
    [published.menus]
  );

  const getCustomPage = useCallback(
    (slug: string): StudioPageItem | null => {
      return published.pages.find((p) => p.slug === slug) ?? null;
    },
    [published.pages]
  );

  return (
    <StudioContext.Provider
      value={{
        published,
        loading,
        refreshStudio,
        getIconOverride,
        isFeatureDisabled,
        getElementsForPage,
        getCustomMenus,
        getCustomPage,
        theme: published.theme,
      }}
    >
      {children}
    </StudioContext.Provider>
  );
}

export function useStudio() {
  return useContext(StudioContext);
}

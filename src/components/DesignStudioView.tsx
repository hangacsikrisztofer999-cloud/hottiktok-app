import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Copy,
  Eye,
  EyeOff,
  FolderOpen,
  GripVertical,
  History,
  Image as ImageIcon,
  Layers,
  LayoutGrid,
  Monitor,
  Palette,
  Plus,
  Redo2,
  RotateCcw,
  Save,
  Search,
  Smartphone,
  Sparkles,
  Tablet,
  Trash2,
  Undo2,
  Upload,
  Wand2,
} from 'lucide-react';
import { apiFetch } from '../api';
import { useStudio } from '../context/StudioContext';
import { ICON_CATALOG, ICON_CATEGORIES } from '../data/iconCatalog';
import { BUILTIN_STUDIO_PAGES } from '../data/studioTemplates';
import type {
  StudioElementItem,
  StudioElementStyles,
  StudioIconStyle,
  StudioMenuItem,
  StudioThemeConfig,
} from '../types';
import { CustomBlockRenderer, STARTER_PAGE_TEMPLATES, STUDIO_ELEMENT_PRESETS } from './CustomBlockRenderer';
import { HoIcon } from './HoIcon';

interface DesignStudioViewProps {
  onBack: () => void;
  onNavigate: (tab: string) => void;
}

interface WorkspacePage {
  id: string;
  slug: string;
  title: string;
  subtitle: string;
  templateKey: string;
  layoutMode: string;
  backgroundStyle: string;
  iconKey: string;
  isVisibleInMenu: boolean;
  requiredRole: string;
  blocksDraft: StudioElementItem[];
  pageStylesDraft: Record<string, unknown>;
  isPublished: boolean;
  updatedAt: string;
}

interface WorkspaceIcon {
  iconKey: string;
  category: string;
  label: string;
  sourceType: 'builtin' | 'custom_svg' | 'image';
  svgMarkup: string;
  imageUrl: string;
  draftStyle: StudioIconStyle;
  publishedStyle: StudioIconStyle;
  hasBackup: boolean;
}

interface WorkspaceMedia {
  id: string;
  title: string;
  category: string;
  fileUrl: string;
  mimeType: string;
  sizeBytes: number;
  createdAt: string;
}

interface WorkspaceVersion {
  id: string;
  versionType: string;
  note: string;
  createdBy: string;
  createdAt: string;
}

type StudioMode = 'canvas' | 'icons' | 'pages' | 'menus' | 'media' | 'theme' | 'versions';
type ViewportDevice = 'desktop' | 'tablet' | 'mobile';

export function DesignStudioView({ onBack, onNavigate }: DesignStudioViewProps) {
  const { refreshStudio } = useStudio();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  // Workspace data
  const [pages, setPages] = useState<WorkspacePage[]>([]);
  const [elements, setElements] = useState<StudioElementItem[]>([]);
  const [icons, setIcons] = useState<WorkspaceIcon[]>([]);
  const [menus, setMenus] = useState<StudioMenuItem[]>([]);
  const [media, setMedia] = useState<WorkspaceMedia[]>([]);
  const [versions, setVersions] = useState<WorkspaceVersion[]>([]);
  const [themeDraft, setThemeDraft] = useState<StudioThemeConfig>({
    primaryColor: '#38BDF8',
    accentColor: '#0EA5E9',
    cardRadius: 18,
    fontScale: 100,
    icon3dEnabled: true,
  });

  // UI state
  const [mode, setMode] = useState<StudioMode>('canvas');
  const [device, setDevice] = useState<ViewportDevice>('desktop');
  const [previewOnly, setPreviewOnly] = useState(false);
  const [autoSave, setAutoSave] = useState(false);
  const [pageSearch, setPageSearch] = useState('');
  const [selectedPageKey, setSelectedPageKey] = useState<string>('home');
  const [selectedCustomPageId, setSelectedCustomPageId] = useState<string | null>(null);
  const [selectedElementId, setSelectedElementId] = useState<string | null>(null);
  const [elementPickerOpen, setElementPickerOpen] = useState(false);
  const [elementCategoryFilter, setElementCategoryFilter] = useState('Mind');

  // Drag & drop
  const [dragId, setDragId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);

  // Undo/Redo stack for active page blocks/elements
  const [undoStack, setUndoStack] = useState<{ elId: string; prev: StudioElementItem }[]>([]);
  const [redoStack, setRedoStack] = useState<{ elId: string; next: StudioElementItem }[]>([]);

  // Icon Studio state
  const [iconCat, setIconCat] = useState<string>('Mind');
  const [iconSearch, setIconSearch] = useState('');
  const [selectedIconKey, setSelectedIconKey] = useState<string>(ICON_CATALOG[0].key);
  const [iconStyleDraft, setIconStyleDraft] = useState<StudioIconStyle>({
    color: '#38BDF8',
    secondaryColor: '#E0F2FE',
    strokeWidth: 1.8,
    borderRadius: 10,
    effect3d: true,
    glow: false,
    animation: 'none',
  });
  const [iconSourceType, setIconSourceType] = useState<'builtin' | 'custom_svg' | 'image'>('builtin');
  const [iconImageUrl, setIconImageUrl] = useState('');
  const [iconSvgMarkup, setIconSvgMarkup] = useState('');
  const iconFileRef = useRef<HTMLInputElement | null>(null);

  // No-Code Page creator modal/form
  const [newPageTitle, setNewPageTitle] = useState('');
  const [newPageSlug, setNewPageSlug] = useState('');
  const [newPageSubtitle, setNewPageSubtitle] = useState('');
  const [newPageTemplate, setNewPageTemplate] = useState('welcome_hub');
  const [newPageLayout, setNewPageLayout] = useState<'stack' | 'grid_2' | 'grid_3'>('stack');
  const [newPageIcon, setNewPageIcon] = useState('nav_custom');

  // Menu builder new item
  const [newMenuLabel, setNewMenuLabel] = useState('');
  const [newMenuTarget, setNewMenuTarget] = useState('portal');
  const [newMenuIcon, setNewMenuIcon] = useState('nav_custom');
  const [newMenuLoc, setNewMenuLoc] = useState<'sidebar' | 'mobile'>('sidebar');

  const mediaFileRef = useRef<HTMLInputElement | null>(null);

  const loadWorkspace = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await apiFetch<{
        pages: WorkspacePage[];
        elements: {
          id: string;
          pageKey: string;
          region: string;
          elementType: string;
          label: string;
          sortOrder: number;
          isVisible: boolean;
          draftConfig: Record<string, unknown>;
          draftStyles: StudioElementStyles;
          isPublished: boolean;
        }[];
        icons: WorkspaceIcon[];
        menus: StudioMenuItem[];
        media: WorkspaceMedia[];
        versions: WorkspaceVersion[];
        themeDraft: StudioThemeConfig;
      }>('/api/owner/studio/workspace');

      setPages(data.pages ?? []);
      setElements(
        (data.elements ?? []).map((e) => ({
          id: e.id,
          pageKey: e.pageKey,
          region: e.region,
          elementType: e.elementType,
          label: e.label,
          sortOrder: e.sortOrder,
          isVisible: e.isVisible,
          isPublished: e.isPublished,
          config: e.draftConfig ?? {},
          styles: e.draftStyles ?? {},
          draftConfig: e.draftConfig ?? {},
          draftStyles: e.draftStyles ?? {},
        }))
      );
      setIcons(data.icons ?? []);
      setMenus(data.menus ?? []);
      setMedia(data.media ?? []);
      setVersions(data.versions ?? []);
      if (data.themeDraft && Object.keys(data.themeDraft).length > 0) {
        setThemeDraft(data.themeDraft);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Nem sikerült betölteni a Szerkesztő Stúdiót.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadWorkspace();
  }, [loadWorkspace]);

  // Sync Icon Studio selection
  useEffect(() => {
    const existing = icons.find((ic) => ic.iconKey === selectedIconKey);
    const catEntry = ICON_CATALOG.find((c) => c.key === selectedIconKey);
    if (existing) {
      setIconStyleDraft({
        color: catEntry?.defaultColor ?? '#38BDF8',
        secondaryColor: catEntry?.defaultSecondary ?? '#E0F2FE',
        strokeWidth: 1.8,
        borderRadius: 10,
        effect3d: true,
        glow: false,
        animation: 'none',
        ...existing.draftStyle,
      });
      setIconSourceType(existing.sourceType);
      setIconImageUrl(existing.imageUrl);
      setIconSvgMarkup(existing.svgMarkup);
    } else {
      setIconStyleDraft({
        color: catEntry?.defaultColor ?? '#38BDF8',
        secondaryColor: catEntry?.defaultSecondary ?? '#E0F2FE',
        strokeWidth: 1.8,
        borderRadius: 10,
        effect3d: true,
        glow: false,
        animation: 'none',
      });
      setIconSourceType('builtin');
      setIconImageUrl('');
      setIconSvgMarkup('');
    }
  }, [selectedIconKey, icons]);

  const activeCustomPage = useMemo(
    () => pages.find((p) => p.id === selectedCustomPageId) ?? null,
    [pages, selectedCustomPageId]
  );

  const activeElements = useMemo(() => {
    if (activeCustomPage) {
      return (activeCustomPage.blocksDraft ?? []).map((b, idx) => ({ ...b, sortOrder: idx }));
    }
    return elements
      .filter((el) => el.pageKey === selectedPageKey)
      .sort((a, b) => a.sortOrder - b.sortOrder);
  }, [activeCustomPage, elements, selectedPageKey]);

  const selectedElement = useMemo(
    () => activeElements.find((el) => el.id === selectedElementId) ?? null,
    [activeElements, selectedElementId]
  );

  const flashNotice = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice(''), 3500);
  };

  // ==================== ELEMENT CRUD & INSPECTOR ====================
  const handleAddElement = async (presetType: string) => {
    const preset = STUDIO_ELEMENT_PRESETS.find((p) => p.type === presetType);
    if (!preset) return;
    setError('');
    setElementPickerOpen(false);

    if (activeCustomPage) {
      const newBlock: StudioElementItem = {
        id: `blk_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        pageKey: `custom:${activeCustomPage.slug}`,
        region: 'main',
        elementType: preset.type,
        label: preset.label,
        sortOrder: activeCustomPage.blocksDraft.length,
        isVisible: true,
        config: { ...preset.defaultConfig },
        styles: { ...preset.defaultStyles },
      };
      const updatedBlocks = [...activeCustomPage.blocksDraft, newBlock];
      setPages((prev) => prev.map((p) => (p.id === activeCustomPage.id ? { ...p, blocksDraft: updatedBlocks } : p)));
      setSelectedElementId(newBlock.id);
      await apiFetch(`/api/owner/studio/pages/${activeCustomPage.id}`, {
        method: 'PUT',
        body: JSON.stringify({ blocksDraft: updatedBlocks }),
      });
      flashNotice(`„${preset.label}” hozzáadva az oldalhoz.`);
      return;
    }

    try {
      const res = await apiFetch<{ id: string; sortOrder: number }>('/api/owner/studio/elements', {
        method: 'POST',
        body: JSON.stringify({
          pageKey: selectedPageKey,
          region: 'main',
          elementType: preset.type,
          label: preset.label,
          draftConfig: preset.defaultConfig,
          draftStyles: preset.defaultStyles,
        }),
      });
      const created: StudioElementItem = {
        id: res.id,
        pageKey: selectedPageKey,
        region: 'main',
        elementType: preset.type,
        label: preset.label,
        sortOrder: res.sortOrder,
        isVisible: true,
        config: { ...preset.defaultConfig },
        styles: { ...preset.defaultStyles },
      };
      setElements((prev) => [...prev, created]);
      setSelectedElementId(res.id);
      flashNotice(`„${preset.label}” elem hozzáadva piszkozatként.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Elem hozzáadása sikertelen.');
    }
  };

  const updateElementLocal = (updated: StudioElementItem, recordUndo = true) => {
    const existing = activeElements.find((e) => e.id === updated.id);
    if (recordUndo && existing) {
      setUndoStack((s) => [...s.slice(-19), { elId: existing.id, prev: structuredClone(existing) }]);
      setRedoStack([]);
    }

    if (activeCustomPage) {
      const nextBlocks = activeCustomPage.blocksDraft.map((b) => (b.id === updated.id ? updated : b));
      setPages((prev) => prev.map((p) => (p.id === activeCustomPage.id ? { ...p, blocksDraft: nextBlocks } : p)));
      return;
    }
    setElements((prev) => prev.map((e) => (e.id === updated.id ? updated : e)));
  };

  const saveSelectedElement = async (targetEl = selectedElement) => {
    if (!targetEl) return;
    setSaving(true);
    setError('');
    try {
      if (activeCustomPage) {
        await apiFetch(`/api/owner/studio/pages/${activeCustomPage.id}`, {
          method: 'PUT',
          body: JSON.stringify({ blocksDraft: activeCustomPage.blocksDraft }),
        });
      } else {
        await apiFetch(`/api/owner/studio/elements/${targetEl.id}`, {
          method: 'PUT',
          body: JSON.stringify({
            label: targetEl.label,
            region: targetEl.region,
            isVisible: targetEl.isVisible,
            draftConfig: targetEl.config,
            draftStyles: targetEl.styles,
          }),
        });
      }
      flashNotice('Változások elmentve piszkozatba.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Mentési hiba.');
    } finally {
      setSaving(false);
    }
  };

  // Optional auto-save effect
  useEffect(() => {
    if (!autoSave || !selectedElement) return;
    const t = setTimeout(() => {
      void saveSelectedElement(selectedElement);
    }, 1100);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoSave, selectedElement?.config, selectedElement?.styles, selectedElement?.label, selectedElement?.isVisible]);

  const handleUndo = () => {
    const last = undoStack[undoStack.length - 1];
    if (!last) return;
    const current = activeElements.find((e) => e.id === last.elId);
    if (current) {
      setRedoStack((r) => [...r, { elId: current.id, next: structuredClone(current) }]);
    }
    setUndoStack((s) => s.slice(0, -1));
    updateElementLocal(last.prev, false);
  };

  const handleRedo = () => {
    const nextItem = redoStack[redoStack.length - 1];
    if (!nextItem) return;
    const current = activeElements.find((e) => e.id === nextItem.elId);
    if (current) {
      setUndoStack((s) => [...s, { elId: current.id, prev: structuredClone(current) }]);
    }
    setRedoStack((r) => r.slice(0, -1));
    updateElementLocal(nextItem.next, false);
  };

  const handleDeleteElement = async (elId: string) => {
    if (activeCustomPage) {
      const nextBlocks = activeCustomPage.blocksDraft.filter((b) => b.id !== elId);
      setPages((prev) => prev.map((p) => (p.id === activeCustomPage.id ? { ...p, blocksDraft: nextBlocks } : p)));
      await apiFetch(`/api/owner/studio/pages/${activeCustomPage.id}`, {
        method: 'PUT',
        body: JSON.stringify({ blocksDraft: nextBlocks }),
      });
      if (selectedElementId === elId) setSelectedElementId(null);
      flashNotice('Blokk törölve.');
      return;
    }
    await apiFetch(`/api/owner/studio/elements/${elId}`, { method: 'DELETE' });
    setElements((prev) => prev.filter((e) => e.id !== elId));
    if (selectedElementId === elId) setSelectedElementId(null);
    flashNotice('Elem törölve.');
  };

  const handleDuplicateElement = async (el: StudioElementItem) => {
    if (activeCustomPage) {
      const copy: StudioElementItem = {
        ...structuredClone(el),
        id: `blk_${Date.now().toString(36)}`,
        label: `${el.label} (másolat)`,
      };
      const nextBlocks = [...activeCustomPage.blocksDraft, copy];
      setPages((prev) => prev.map((p) => (p.id === activeCustomPage.id ? { ...p, blocksDraft: nextBlocks } : p)));
      await apiFetch(`/api/owner/studio/pages/${activeCustomPage.id}`, {
        method: 'PUT',
        body: JSON.stringify({ blocksDraft: nextBlocks }),
      });
      flashNotice('Blokk duplikálva.');
      return;
    }
    const res = await apiFetch<{ id: string; sortOrder: number }>('/api/owner/studio/elements', {
      method: 'POST',
      body: JSON.stringify({
        pageKey: el.pageKey,
        region: el.region,
        elementType: el.elementType,
        label: `${el.label} (másolat)`,
        draftConfig: el.config,
        draftStyles: el.styles,
      }),
    });
    setElements((prev) => [...prev, { ...structuredClone(el), id: res.id, sortOrder: res.sortOrder, label: `${el.label} (másolat)` }]);
    flashNotice('Elem duplikálva.');
  };

  const handleDropReorder = async (targetId: string) => {
    if (!dragId || dragId === targetId) {
      setDragId(null);
      setDragOverId(null);
      return;
    }
    const list = [...activeElements];
    const fromIdx = list.findIndex((i) => i.id === dragId);
    const toIdx = list.findIndex((i) => i.id === targetId);
    if (fromIdx < 0 || toIdx < 0) return;

    const [moved] = list.splice(fromIdx, 1);
    list.splice(toIdx, 0, moved);
    const reindexed = list.map((item, idx) => ({ ...item, sortOrder: idx }));

    setDragId(null);
    setDragOverId(null);

    if (activeCustomPage) {
      setPages((prev) => prev.map((p) => (p.id === activeCustomPage.id ? { ...p, blocksDraft: reindexed } : p)));
      await apiFetch(`/api/owner/studio/pages/${activeCustomPage.id}`, {
        method: 'PUT',
        body: JSON.stringify({ blocksDraft: reindexed }),
      });
    } else {
      setElements((prev) => {
        const others = prev.filter((e) => e.pageKey !== selectedPageKey);
        return [...others, ...reindexed];
      });
      await apiFetch('/api/owner/studio/elements/reorder', {
        method: 'POST',
        body: JSON.stringify({ orderedIds: reindexed.map((i) => i.id) }),
      });
    }
    flashNotice('Sorrend frissítve.');
  };

  // ==================== PUBLISH & ROLLBACK ====================
  const handlePublishAll = async () => {
    setPublishing(true);
    setError('');
    try {
      if (selectedElement) {
        await saveSelectedElement(selectedElement);
      }
      await apiFetch('/api/owner/studio/theme', {
        method: 'PUT',
        body: JSON.stringify({ theme: themeDraft }),
      });
      await apiFetch('/api/owner/studio/publish', {
        method: 'POST',
        body: JSON.stringify({ note: 'Stúdió változások közzétéve' }),
      });
      await Promise.all([loadWorkspace(), refreshStudio()]);
      flashNotice('Minden módosítás élőben közzétéve a teljes alkalmazásban!');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Közzétételi hiba.');
    } finally {
      setPublishing(false);
    }
  };

  const handleRollback = async (versionId: string) => {
    setPublishing(true);
    try {
      await apiFetch(`/api/owner/studio/rollback/${versionId}`, { method: 'POST' });
      await Promise.all([loadWorkspace(), refreshStudio()]);
      flashNotice('Korábbi Stúdió verzió visszaállítva.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Visszaállítás sikertelen.');
    } finally {
      setPublishing(false);
    }
  };

  // ==================== ICON STUDIO ACTIONS ====================
  const handleIconUpload = async (file: File) => {
    const fd = new FormData();
    fd.append('iconFile', file);
    try {
      const res = await apiFetch<{ fileUrl: string; svgMarkup: string }>('/api/owner/studio/icons/upload', {
        method: 'POST',
        body: fd,
      });
      if (res.svgMarkup) {
        setIconSourceType('custom_svg');
        setIconSvgMarkup(res.svgMarkup);
        setIconImageUrl('');
      } else {
        setIconSourceType('image');
        setIconImageUrl(res.fileUrl);
        setIconSvgMarkup('');
      }
      await loadWorkspace();
      flashNotice('Egyedi ikon feltöltve. Kattints az „Alkalmazás élő cseréje” gombra az aktiváláshoz.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ikon feltöltése sikertelen.');
    }
  };

  const handleSaveIcon = async (publishNow: boolean) => {
    const catEntry = ICON_CATALOG.find((c) => c.key === selectedIconKey);
    try {
      await apiFetch(`/api/owner/studio/icons/${encodeURIComponent(selectedIconKey)}`, {
        method: 'PUT',
        body: JSON.stringify({
          category: catEntry?.category ?? 'Egyéb funkciók',
          label: catEntry?.label ?? selectedIconKey,
          sourceType: iconSourceType,
          svgMarkup: iconSvgMarkup,
          imageUrl: iconImageUrl,
          style: iconStyleDraft,
          publishNow,
        }),
      });
      await Promise.all([loadWorkspace(), refreshStudio()]);
      flashNotice(publishNow ? 'Ikon élőben lecserélve az alkalmazásban!' : 'Ikon piszkozat elmentve.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ikon mentési hiba.');
    }
  };

  const handleRestoreIcon = async (modeType: 'previous' | 'default') => {
    try {
      await apiFetch(`/api/owner/studio/icons/${encodeURIComponent(selectedIconKey)}/restore`, {
        method: 'POST',
        body: JSON.stringify({ mode: modeType }),
      });
      await Promise.all([loadWorkspace(), refreshStudio()]);
      flashNotice(modeType === 'default' ? 'Gyári 3D jeges ikon visszaállítva.' : 'Előző ikon visszaállítva.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Visszaállítási hiba.');
    }
  };

  // ==================== PAGE BUILDER ACTIONS ====================
  const handleCreatePage = async () => {
    if (newPageTitle.trim().length < 2) {
      setError('Adj meg egy legalább 2 karakteres oldalcímet.');
      return;
    }
    const tpl = STARTER_PAGE_TEMPLATES.find((t) => t.key === newPageTemplate) ?? STARTER_PAGE_TEMPLATES[0];
    const starterBlocks: StudioElementItem[] = tpl.presetTypes.map((pType, idx) => {
      const preset = STUDIO_ELEMENT_PRESETS.find((p) => p.type === pType) ?? STUDIO_ELEMENT_PRESETS[0];
      return {
        id: `blk_${Date.now().toString(36)}_${idx}`,
        pageKey: `custom:${newPageSlug || newPageTitle}`,
        region: 'main',
        elementType: preset.type,
        label: preset.label,
        sortOrder: idx,
        isVisible: true,
        config: { ...preset.defaultConfig },
        styles: { ...preset.defaultStyles },
      };
    });

    try {
      const res = await apiFetch<{ id: string; slug: string }>('/api/owner/studio/pages', {
        method: 'POST',
        body: JSON.stringify({
          title: newPageTitle.trim(),
          slug: newPageSlug.trim(),
          subtitle: newPageSubtitle.trim(),
          templateKey: tpl.key,
          layoutMode: newPageLayout,
          iconKey: newPageIcon,
          isVisibleInMenu: true,
          blocksDraft: starterBlocks,
          publishNow: false,
        }),
      });
      setNewPageTitle('');
      setNewPageSlug('');
      setNewPageSubtitle('');
      await loadWorkspace();
      setSelectedCustomPageId(res.id);
      setMode('canvas');
      flashNotice(`„${res.slug}” oldal létrehozva és hozzáadva az Alkalmazástérképhez!`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Oldal létrehozása sikertelen.');
    }
  };

  // ==================== MENU & MEDIA ACTIONS ====================
  const handleAddMenu = async () => {
    if (!newMenuLabel.trim()) return;
    try {
      await apiFetch('/api/owner/studio/menus', {
        method: 'POST',
        body: JSON.stringify({
          label: newMenuLabel.trim(),
          iconKey: newMenuIcon,
          targetTab: newMenuTarget.trim() || 'home',
          location: newMenuLoc,
        }),
      });
      setNewMenuLabel('');
      await Promise.all([loadWorkspace(), refreshStudio()]);
      flashNotice('Menüpont hozzáadva.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Menü hozzáadása sikertelen.');
    }
  };

  const handleSaveMenus = async () => {
    try {
      await apiFetch('/api/owner/studio/menus', {
        method: 'PUT',
        body: JSON.stringify({ menus }),
      });
      await refreshStudio();
      flashNotice('Menürendszer mentve.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Menü mentési hiba.');
    }
  };

  const handleUploadMedia = async (file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    fd.append('title', file.name);
    fd.append('category', 'studio');
    try {
      await apiFetch('/api/owner/studio/media', { method: 'POST', body: fd });
      await loadWorkspace();
      flashNotice('Médiafájl feltöltve a Stúdióba.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Média feltöltése sikertelen.');
    }
  };

  const handleDeleteMedia = async (item: WorkspaceMedia, force = false) => {
    try {
      await apiFetch(`/api/owner/studio/media/${item.id}${force ? '?force=1' : ''}`, { method: 'DELETE' });
      await loadWorkspace();
      flashNotice('Médiafájl törölve.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Törlési hiba.';
      if (!force && msg.includes('használatban')) {
        setError(msg);
      } else {
        setError(msg);
      }
    }
  };

  const filteredBuiltinPages = BUILTIN_STUDIO_PAGES.filter(
    (p) => !pageSearch.trim() || p.label.toLowerCase().includes(pageSearch.toLowerCase())
  );
  const filteredCustomPages = pages.filter(
    (p) => !pageSearch.trim() || p.title.toLowerCase().includes(pageSearch.toLowerCase())
  );
  const filteredIcons = ICON_CATALOG.filter((ic) => {
    const matchesCat = iconCat === 'Mind' || ic.category === iconCat;
    const matchesQ = !iconSearch.trim() || ic.label.toLowerCase().includes(iconSearch.toLowerCase());
    return matchesCat && matchesQ;
  });

  const canvasWidthClass =
    device === 'mobile' ? 'max-w-[390px]' : device === 'tablet' ? 'max-w-[768px]' : 'max-w-4xl';

  return (
    <div className="min-h-screen bg-[#EAF3FF] dark:bg-[#050C18] text-slate-900 dark:text-slate-100 pb-24 sm:pb-8">
      {/* Top Studio Bar */}
      <header className="sticky top-0 z-40 border-b border-sky-200/80 dark:border-sky-400/20 bg-white/90 dark:bg-[#081224]/95 backdrop-blur-xl px-4 py-2.5">
        <div className="max-w-[1600px] mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onBack}
              className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl border border-sky-200 dark:border-white/10 hover:bg-sky-50 dark:hover:bg-white/10"
              aria-label="Vissza"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <HoIcon iconKey="owner_studio" size={26} active />
            <div>
              <h1 className="font-display text-base sm:text-lg font-extrabold tracking-tight">
                HóTikTok Szerkesztő Stúdió
              </h1>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Tulajdonosi Vizuális Tervező · Piszkozat & Éles Közzététel
              </p>
            </div>
          </div>

          {/* Mode Tabs */}
          <div className="flex items-center gap-1 overflow-x-auto py-1">
            {(
              [
                { id: 'canvas', label: 'Vászon', icon: Layers },
                { id: 'icons', label: 'Ikon Stúdió', icon: Sparkles },
                { id: 'pages', label: 'Oldalépítő', icon: LayoutGrid },
                { id: 'menus', label: 'Menük', icon: FolderOpen },
                { id: 'media', label: 'Médiatár', icon: ImageIcon },
                { id: 'theme', label: 'Téma & Effekt', icon: Palette },
                { id: 'versions', label: 'Verziók', icon: History },
              ] as const
            ).map((t) => {
              const Icon = t.icon;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setMode(t.id)}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold min-h-[40px] whitespace-nowrap transition-colors ${
                    mode === t.id
                      ? 'bg-sky-500 text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-sky-100/70 dark:hover:bg-white/10'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{t.label}</span>
                </button>
              );
            })}
          </div>

          {/* Action Toolbar */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleUndo}
              disabled={undoStack.length === 0}
              title="Visszavonás"
              className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl border border-sky-200 dark:border-white/10 disabled:opacity-40 hover:bg-sky-50 dark:hover:bg-white/10"
            >
              <Undo2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={handleRedo}
              disabled={redoStack.length === 0}
              title="Ismétlés"
              className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl border border-sky-200 dark:border-white/10 disabled:opacity-40 hover:bg-sky-50 dark:hover:bg-white/10"
            >
              <Redo2 className="w-4 h-4" />
            </button>
            <label className="hidden md:inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1.5 rounded-xl border border-sky-200 dark:border-white/10 cursor-pointer">
              <input
                type="checkbox"
                checked={autoSave}
                onChange={(e) => setAutoSave(e.target.checked)}
                className="accent-sky-500"
              />
              <span>Auto-mentés</span>
            </label>
            <button
              type="button"
              onClick={() => setPreviewOnly((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold min-h-[40px] border ${
                previewOnly
                  ? 'border-sky-400 bg-sky-500/15 text-sky-700 dark:text-sky-200'
                  : 'border-sky-200 dark:border-white/10'
              }`}
            >
              <Eye className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{previewOnly ? 'Szerkesztő mód' : 'Előnézet'}</span>
            </button>
            <button
              type="button"
              onClick={() => void saveSelectedElement()}
              disabled={saving || !selectedElement}
              className="inline-flex items-center gap-1.5 rounded-xl border border-sky-300 dark:border-sky-400/30 bg-white dark:bg-white/5 px-3 py-2 text-xs font-semibold min-h-[40px] disabled:opacity-40"
            >
              <Save className="w-3.5 h-3.5" />
              <span>Mentés</span>
            </button>
            <button
              type="button"
              onClick={() => void handlePublishAll()}
              disabled={publishing}
              className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-sky-500 to-cyan-500 hover:brightness-110 text-white px-4 py-2 text-xs font-bold min-h-[40px] shadow-md disabled:opacity-50"
            >
              <Wand2 className="w-3.5 h-3.5" />
              <span>{publishing ? 'Közzététel...' : 'Közzététel élesbe'}</span>
            </button>
          </div>
        </div>
      </header>

      {(notice || error) && (
        <div className="max-w-[1600px] mx-auto px-4 pt-3">
          {notice && (
            <div className="rounded-xl border border-emerald-400/40 bg-emerald-500/15 px-4 py-2.5 text-xs font-semibold text-emerald-700 dark:text-emerald-200 flex items-center gap-2">
              <Check className="w-4 h-4 shrink-0" />
              <span>{notice}</span>
            </div>
          )}
          {error && (
            <div className="rounded-xl border border-rose-400/40 bg-rose-500/15 px-4 py-2.5 text-xs font-semibold text-rose-700 dark:text-rose-200">
              {error}
            </div>
          )}
        </div>
      )}

      {loading ? (
        <div className="p-12 text-center text-sm text-slate-500 dark:text-slate-400">
          Szerkesztő Stúdió munkaterület betöltése...
        </div>
      ) : (
        <div className="max-w-[1600px] mx-auto p-4">
          {/* ==================== 1. VISUAL 3-PANEL CANVAS MODE ==================== */}
          {mode === 'canvas' && (
            <div className={`grid gap-4 ${previewOnly ? 'grid-cols-1' : 'grid-cols-1 lg:grid-cols-12'}`}>
              {/* Left Rail */}
              {!previewOnly && (
                <aside className="lg:col-span-3 rounded-2xl border border-sky-200/80 dark:border-sky-400/20 bg-white/85 dark:bg-[#0B172B]/85 p-3.5 space-y-4 h-fit">
                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        Oldalak & Célterületek
                      </span>
                    </div>
                    <div className="relative mb-2">
                      <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                      <input
                        type="text"
                        value={pageSearch}
                        onChange={(e) => setPageSearch(e.target.value)}
                        placeholder="Oldal keresése..."
                        className="w-full rounded-xl border border-sky-200 dark:border-white/10 bg-sky-50/70 dark:bg-slate-900/60 pl-8 pr-3 py-2 text-xs outline-none focus:border-sky-400"
                      />
                    </div>
                    <div className="max-h-52 overflow-y-auto space-y-1 pr-1">
                      {filteredBuiltinPages.map((p) => (
                        <button
                          key={p.key}
                          type="button"
                          onClick={() => {
                            setSelectedCustomPageId(null);
                            setSelectedPageKey(p.key);
                            setSelectedElementId(null);
                          }}
                          className={`w-full flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-xs font-medium min-h-[40px] ${
                            !selectedCustomPageId && selectedPageKey === p.key
                              ? 'bg-sky-500/15 text-sky-700 dark:text-sky-200 border border-sky-400/40'
                              : 'hover:bg-sky-50 dark:hover:bg-white/5'
                          }`}
                        >
                          <HoIcon iconKey={p.iconKey} size={16} />
                          <span className="truncate">{p.label}</span>
                        </button>
                      ))}
                      {filteredCustomPages.length > 0 && (
                        <div className="pt-2 pb-1 text-[10px] font-bold uppercase tracking-wider text-sky-600 dark:text-sky-300">
                          Egyedi No-Code Oldalak
                        </div>
                      )}
                      {filteredCustomPages.map((cp) => (
                        <button
                          key={cp.id}
                          type="button"
                          onClick={() => {
                            setSelectedCustomPageId(cp.id);
                            setSelectedElementId(null);
                          }}
                          className={`w-full flex items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left text-xs font-medium min-h-[40px] ${
                            selectedCustomPageId === cp.id
                              ? 'bg-sky-500/15 text-sky-700 dark:text-sky-200 border border-sky-400/40'
                              : 'hover:bg-sky-50 dark:hover:bg-white/5'
                          }`}
                        >
                          <span className="flex items-center gap-2 min-w-0">
                            <HoIcon iconKey={cp.iconKey} size={16} />
                            <span className="truncate">{cp.title}</span>
                          </span>
                          <span className="text-[10px] opacity-70">{cp.isPublished ? 'Éles' : 'Piszkozat'}</span>
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Add element central CTA */}
                  <div className="pt-2 border-t border-sky-200/70 dark:border-white/10">
                    <button
                      type="button"
                      onClick={() => setElementPickerOpen(true)}
                      className="w-full flex items-center justify-center gap-2 rounded-xl bg-sky-500 hover:bg-sky-400 text-white py-2.5 px-3 text-xs font-bold min-h-[44px] shadow-sm"
                    >
                      <Plus className="w-4 h-4" />
                      <span>Új elem hozzáadása</span>
                    </button>
                  </div>

                  {/* Element Manager (húzd és ejtsd / rétegek) */}
                  <div className="space-y-1.5">
                    <div className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      Elemkezelő ({activeElements.length})
                    </div>
                    {activeElements.length === 0 ? (
                      <p className="text-xs text-slate-500 dark:text-slate-400 py-2">
                        Nincs még Stúdió elem ezen az oldalon.
                      </p>
                    ) : (
                      <div className="space-y-1.5 max-h-72 overflow-y-auto pr-1">
                        {activeElements.map((el) => (
                          <div
                            key={el.id}
                            draggable
                            onDragStart={() => setDragId(el.id)}
                            onDragOver={(e) => {
                              e.preventDefault();
                              setDragOverId(el.id);
                            }}
                            onDrop={() => void handleDropReorder(el.id)}
                            onClick={() => setSelectedElementId(el.id)}
                            className={`flex items-center justify-between gap-2 rounded-xl border px-2.5 py-2 text-xs cursor-pointer transition-colors ${
                              dragOverId === el.id ? 'border-t-2 border-t-sky-400' : ''
                            } ${
                              selectedElementId === el.id
                                ? 'border-sky-400 bg-sky-500/15'
                                : 'border-sky-200/70 dark:border-white/10 bg-sky-50/50 dark:bg-white/5'
                            }`}
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <GripVertical className="w-3.5 h-3.5 text-slate-400 cursor-grab shrink-0" />
                              <span className="truncate font-medium">{el.label || el.elementType}</span>
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  updateElementLocal({ ...el, isVisible: !el.isVisible });
                                }}
                                className="p-1 rounded hover:bg-white/20"
                                title="Láthatóság"
                              >
                                {el.isVisible ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5 opacity-50" />}
                              </button>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  void handleDuplicateElement(el);
                                }}
                                className="p-1 rounded hover:bg-white/20"
                                title="Duplikálás"
                              >
                                <Copy className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  void handleDeleteElement(el.id);
                                }}
                                className="p-1 rounded text-rose-500 hover:bg-rose-500/15"
                                title="Törlés"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </aside>
              )}

              {/* Center Live Canvas */}
              <main className={`${previewOnly ? 'w-full' : 'lg:col-span-6'} space-y-3`}>
                <div className="flex items-center justify-between gap-2 rounded-2xl border border-sky-200/80 dark:border-sky-400/20 bg-white/85 dark:bg-[#0B172B]/85 px-4 py-2.5">
                  <div className="text-xs font-semibold truncate">
                    {activeCustomPage
                      ? `Egyedi oldal: ${activeCustomPage.title} (/?page=${activeCustomPage.slug})`
                      : `Beépített oldal kiegészítő blokkjai: ${BUILTIN_STUDIO_PAGES.find((p) => p.key === selectedPageKey)?.label ?? selectedPageKey}`}
                  </div>
                  <div className="flex items-center gap-1">
                    {(
                      [
                        { id: 'desktop', icon: Monitor, label: 'Asztali' },
                        { id: 'tablet', icon: Tablet, label: 'Tablet' },
                        { id: 'mobile', icon: Smartphone, label: 'Mobil' },
                      ] as const
                    ).map((d) => {
                      const Icon = d.icon;
                      return (
                        <button
                          key={d.id}
                          type="button"
                          onClick={() => setDevice(d.id)}
                          title={d.label}
                          className={`p-2 rounded-lg min-w-[36px] min-h-[36px] flex items-center justify-center ${
                            device === d.id ? 'bg-sky-500 text-white' : 'text-slate-500 hover:bg-sky-100 dark:hover:bg-white/10'
                          }`}
                        >
                          <Icon className="w-4 h-4" />
                        </button>
                      );
                    })}
                    {activeCustomPage && (
                      <button
                        type="button"
                        onClick={() => onNavigate(`custom:${activeCustomPage.slug}`)}
                        className="ml-2 text-xs font-semibold text-sky-600 dark:text-sky-300 hover:underline px-2"
                      >
                        Megnyitás élőben
                      </button>
                    )}
                  </div>
                </div>

                <div className={`mx-auto transition-all duration-300 ${canvasWidthClass}`}>
                  <div className="rounded-3xl border border-sky-300/60 dark:border-sky-400/25 bg-gradient-to-b from-[#E6F2FF] to-[#F4F9FF] dark:from-[#081429] dark:to-[#040B16] p-5 min-h-[520px] shadow-xl space-y-4">
                    {activeElements.length === 0 ? (
                      <div className="h-[420px] flex flex-col items-center justify-center text-center p-6 border-2 border-dashed border-sky-300/70 dark:border-sky-400/30 rounded-2xl">
                        <HoIcon iconKey="owner_studio" size={40} active />
                        <h3 className="font-display text-lg font-bold mt-4">Üres szerkesztővászon</h3>
                        <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 max-w-sm">
                          Adj hozzá új elemeket a bal oldali „+ Új elem hozzáadása” gombbal, majd kattints rájuk a testreszabáshoz.
                        </p>
                        <button
                          type="button"
                          onClick={() => setElementPickerOpen(true)}
                          className="mt-4 inline-flex items-center gap-2 rounded-xl bg-sky-500 hover:bg-sky-400 text-white px-4 py-2.5 text-xs font-bold min-h-[44px]"
                        >
                          <Plus className="w-4 h-4" />
                          <span>Első elem hozzáadása</span>
                        </button>
                      </div>
                    ) : (
                      activeElements.map((el) => (
                        <div
                          key={el.id}
                          draggable
                          onDragStart={() => setDragId(el.id)}
                          onDragOver={(e) => {
                            e.preventDefault();
                            setDragOverId(el.id);
                          }}
                          onDrop={() => void handleDropReorder(el.id)}
                          className={`${!el.isVisible ? 'opacity-45' : ''} ${
                            dragOverId === el.id ? 'pt-2 border-t-4 border-sky-400 rounded-t-lg' : ''
                          }`}
                        >
                          <CustomBlockRenderer
                            element={el}
                            selected={selectedElementId === el.id}
                            onSelect={() => setSelectedElementId(el.id)}
                          />
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </main>

              {/* Right Inspector */}
              {!previewOnly && (
                <aside className="lg:col-span-3 rounded-2xl border border-sky-200/80 dark:border-sky-400/20 bg-white/85 dark:bg-[#0B172B]/85 p-4 space-y-4 h-fit">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      Tulajdonság Vizsgáló
                    </span>
                    {selectedElement && (
                      <button
                        type="button"
                        onClick={() => {
                          const preset = STUDIO_ELEMENT_PRESETS.find((p) => p.type === selectedElement.elementType);
                          if (!preset) return;
                          updateElementLocal({
                            ...selectedElement,
                            config: { ...preset.defaultConfig },
                            styles: { ...preset.defaultStyles },
                          });
                        }}
                        className="text-[11px] font-semibold text-sky-600 dark:text-sky-300 hover:underline inline-flex items-center gap-1"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>Alapértelmezett</span>
                      </button>
                    )}
                  </div>

                  {!selectedElement ? (
                    <p className="text-xs text-slate-500 dark:text-slate-400 py-8 text-center">
                      Kattints egy elemre a középső vásznon vagy a bal oldali listában a szerkesztéshez.
                    </p>
                  ) : (
                    <div className="space-y-3 text-xs">
                      <div>
                        <label className="block font-semibold mb-1">Elem neve (belső címke)</label>
                        <input
                          type="text"
                          value={selectedElement.label}
                          onChange={(e) => updateElementLocal({ ...selectedElement, label: e.target.value })}
                          className="w-full rounded-xl border border-sky-200 dark:border-white/10 bg-sky-50/70 dark:bg-slate-900/60 px-3 py-2 outline-none"
                        />
                      </div>

                      {typeof selectedElement.config.title === 'string' && (
                        <div>
                          <label className="block font-semibold mb-1">Cím</label>
                          <input
                            type="text"
                            value={String(selectedElement.config.title)}
                            onChange={(e) =>
                              updateElementLocal({
                                ...selectedElement,
                                config: { ...selectedElement.config, title: e.target.value },
                              })
                            }
                            className="w-full rounded-xl border border-sky-200 dark:border-white/10 bg-sky-50/70 dark:bg-slate-900/60 px-3 py-2 outline-none"
                          />
                        </div>
                      )}

                      {typeof selectedElement.config.subtitle === 'string' && (
                        <div>
                          <label className="block font-semibold mb-1">Alcím</label>
                          <input
                            type="text"
                            value={String(selectedElement.config.subtitle)}
                            onChange={(e) =>
                              updateElementLocal({
                                ...selectedElement,
                                config: { ...selectedElement.config, subtitle: e.target.value },
                              })
                            }
                            className="w-full rounded-xl border border-sky-200 dark:border-white/10 bg-sky-50/70 dark:bg-slate-900/60 px-3 py-2 outline-none"
                          />
                        </div>
                      )}

                      {typeof selectedElement.config.body === 'string' && (
                        <div>
                          <label className="block font-semibold mb-1">Szövegtörzs</label>
                          <textarea
                            rows={3}
                            value={String(selectedElement.config.body)}
                            onChange={(e) =>
                              updateElementLocal({
                                ...selectedElement,
                                config: { ...selectedElement.config, body: e.target.value },
                              })
                            }
                            className="w-full rounded-xl border border-sky-200 dark:border-white/10 bg-sky-50/70 dark:bg-slate-900/60 px-3 py-2 outline-none"
                          />
                        </div>
                      )}

                      {typeof selectedElement.config.label === 'string' && (
                        <div>
                          <label className="block font-semibold mb-1">Gomb / Címke felirat</label>
                          <input
                            type="text"
                            value={String(selectedElement.config.label)}
                            onChange={(e) =>
                              updateElementLocal({
                                ...selectedElement,
                                config: { ...selectedElement.config, label: e.target.value },
                              })
                            }
                            className="w-full rounded-xl border border-sky-200 dark:border-white/10 bg-sky-50/70 dark:bg-slate-900/60 px-3 py-2 outline-none"
                          />
                        </div>
                      )}

                      {typeof selectedElement.config.ctaLabel === 'string' && (
                        <div>
                          <label className="block font-semibold mb-1">CTA Gomb szövege</label>
                          <input
                            type="text"
                            value={String(selectedElement.config.ctaLabel)}
                            onChange={(e) =>
                              updateElementLocal({
                                ...selectedElement,
                                config: { ...selectedElement.config, ctaLabel: e.target.value },
                              })
                            }
                            className="w-full rounded-xl border border-sky-200 dark:border-white/10 bg-sky-50/70 dark:bg-slate-900/60 px-3 py-2 outline-none"
                          />
                        </div>
                      )}

                      {(typeof selectedElement.config.targetTab === 'string' ||
                        typeof selectedElement.config.ctaTab === 'string') && (
                        <div>
                          <label className="block font-semibold mb-1">Cél oldal (navigáció)</label>
                          <select
                            value={String(selectedElement.config.targetTab ?? selectedElement.config.ctaTab ?? 'home')}
                            onChange={(e) => {
                              const nextCfg = { ...selectedElement.config };
                              if ('targetTab' in nextCfg) nextCfg.targetTab = e.target.value;
                              if ('ctaTab' in nextCfg) nextCfg.ctaTab = e.target.value;
                              updateElementLocal({ ...selectedElement, config: nextCfg });
                            }}
                            className="w-full rounded-xl border border-sky-200 dark:border-white/10 bg-sky-50/70 dark:bg-slate-900/60 px-3 py-2"
                          >
                            <option value="home">Főoldal</option>
                            <option value="portal">HóVilág Portál</option>
                            <option value="community">HóMessenger & Közösség</option>
                            <option value="contest">Heti Verseny</option>
                            <option value="stickers">Matrica Stúdió</option>
                            <option value="world">HóVilág Birodalom</option>
                            <option value="friends">Barátságkereső</option>
                            <option value="economy">HóÉrme Bolt</option>
                            <option value="privacy">Bizalmi Központ</option>
                            {pages.map((cp) => (
                              <option key={cp.id} value={`custom:${cp.slug}`}>
                                Egyedi: {cp.title}
                              </option>
                            ))}
                          </select>
                        </div>
                      )}

                      {typeof selectedElement.config.iconKey === 'string' && (
                        <div>
                          <label className="block font-semibold mb-1">3D Ikon</label>
                          <select
                            value={String(selectedElement.config.iconKey)}
                            onChange={(e) =>
                              updateElementLocal({
                                ...selectedElement,
                                config: { ...selectedElement.config, iconKey: e.target.value },
                              })
                            }
                            className="w-full rounded-xl border border-sky-200 dark:border-white/10 bg-sky-50/70 dark:bg-slate-900/60 px-3 py-2"
                          >
                            {ICON_CATALOG.map((ic) => (
                              <option key={ic.key} value={ic.key}>
                                {ic.label}
                              </option>
                            ))}
                          </select>
                        </div>
                      )}

                      {typeof selectedElement.config.imageUrl === 'string' && (
                        <div>
                          <label className="block font-semibold mb-1">Kép URL (Médiatárból vagy /uploads/...)</label>
                          <input
                            type="text"
                            value={String(selectedElement.config.imageUrl)}
                            onChange={(e) =>
                              updateElementLocal({
                                ...selectedElement,
                                config: { ...selectedElement.config, imageUrl: e.target.value },
                              })
                            }
                            className="w-full rounded-xl border border-sky-200 dark:border-white/10 bg-sky-50/70 dark:bg-slate-900/60 px-3 py-2 outline-none"
                          />
                        </div>
                      )}

                      <div className="pt-2 border-t border-sky-200/70 dark:border-white/10 grid grid-cols-2 gap-2.5">
                        <div>
                          <label className="block font-semibold mb-1">Háttérszín</label>
                          <input
                            type="color"
                            value={selectedElement.styles.bgColor || '#0B172B'}
                            onChange={(e) =>
                              updateElementLocal({
                                ...selectedElement,
                                styles: { ...selectedElement.styles, bgColor: e.target.value },
                              })
                            }
                            className="w-full h-9 rounded-lg border border-sky-200 dark:border-white/10 cursor-pointer"
                          />
                        </div>
                        <div>
                          <label className="block font-semibold mb-1">Szövegszín</label>
                          <input
                            type="color"
                            value={selectedElement.styles.textColor || '#F8FAFC'}
                            onChange={(e) =>
                              updateElementLocal({
                                ...selectedElement,
                                styles: { ...selectedElement.styles, textColor: e.target.value },
                              })
                            }
                            className="w-full h-9 rounded-lg border border-sky-200 dark:border-white/10 cursor-pointer"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2.5">
                        <div>
                          <label className="block font-semibold mb-1">
                            Lekerekítés ({selectedElement.styles.borderRadius ?? 18}px)
                          </label>
                          <input
                            type="range"
                            min={0}
                            max={36}
                            value={selectedElement.styles.borderRadius ?? 18}
                            onChange={(e) =>
                              updateElementLocal({
                                ...selectedElement,
                                styles: { ...selectedElement.styles, borderRadius: Number(e.target.value) },
                              })
                            }
                            className="w-full accent-sky-500"
                          />
                        </div>
                        <div>
                          <label className="block font-semibold mb-1">
                            Belső térköz ({selectedElement.styles.padding ?? 18}px)
                          </label>
                          <input
                            type="range"
                            min={4}
                            max={40}
                            value={selectedElement.styles.padding ?? 18}
                            onChange={(e) =>
                              updateElementLocal({
                                ...selectedElement,
                                styles: { ...selectedElement.styles, padding: Number(e.target.value) },
                              })
                            }
                            className="w-full accent-sky-500"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2.5">
                        <div>
                          <label className="block font-semibold mb-1">Árnyék</label>
                          <select
                            value={selectedElement.styles.shadow ?? 'soft'}
                            onChange={(e) =>
                              updateElementLocal({
                                ...selectedElement,
                                styles: { ...selectedElement.styles, shadow: e.target.value as StudioElementStyles['shadow'] },
                              })
                            }
                            className="w-full rounded-xl border border-sky-200 dark:border-white/10 bg-sky-50/70 dark:bg-slate-900/60 px-2.5 py-2"
                          >
                            <option value="none">Nincs</option>
                            <option value="soft">Lágy</option>
                            <option value="glow">Jeges Ragyogás</option>
                            <option value="ice3d">3D Kristály</option>
                          </select>
                        </div>
                        <div>
                          <label className="block font-semibold mb-1">Animáció</label>
                          <select
                            value={selectedElement.styles.animation ?? 'none'}
                            onChange={(e) =>
                              updateElementLocal({
                                ...selectedElement,
                                styles: { ...selectedElement.styles, animation: e.target.value as StudioElementStyles['animation'] },
                              })
                            }
                            className="w-full rounded-xl border border-sky-200 dark:border-white/10 bg-sky-50/70 dark:bg-slate-900/60 px-2.5 py-2"
                          >
                            <option value="none">Nincs</option>
                            <option value="float">Lebegés</option>
                            <option value="pulse_glow">Pulzáló fény</option>
                          </select>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => void saveSelectedElement()}
                        className="w-full rounded-xl bg-sky-500 hover:bg-sky-400 text-white py-2.5 font-bold min-h-[44px]"
                      >
                        Elem mentése piszkozatba
                      </button>
                    </div>
                  )}
                </aside>
              )}
            </div>
          )}

          {/* ==================== 2. ICON STUDIO (12 CATEGORIES + UPLOAD + LIVE REPLACE) ==================== */}
          {mode === 'icons' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              <div className="lg:col-span-7 rounded-2xl border border-sky-200/80 dark:border-sky-400/20 bg-white/85 dark:bg-[#0B172B]/85 p-4 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-display text-lg font-bold">Ikon Stúdió — 12 Kategória</h2>
                  <input
                    type="text"
                    value={iconSearch}
                    onChange={(e) => setIconSearch(e.target.value)}
                    placeholder="Ikon keresése..."
                    className="rounded-xl border border-sky-200 dark:border-white/10 bg-sky-50/70 dark:bg-slate-900/60 px-3 py-2 text-xs outline-none"
                  />
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {['Mind', ...ICON_CATEGORIES].map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setIconCat(cat)}
                      className={`rounded-xl px-2.5 py-1.5 text-[11px] font-semibold min-h-[34px] ${
                        iconCat === cat
                          ? 'bg-sky-500 text-white'
                          : 'bg-sky-50 dark:bg-white/5 text-slate-600 dark:text-slate-300 hover:bg-sky-100 dark:hover:bg-white/10'
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5 max-h-[520px] overflow-y-auto pr-1">
                  {filteredIcons.map((ic) => {
                    const isModified = icons.some((o) => o.iconKey === ic.key);
                    return (
                      <button
                        key={ic.key}
                        type="button"
                        onClick={() => setSelectedIconKey(ic.key)}
                        className={`flex flex-col items-center gap-2 rounded-2xl border p-3 text-center transition-all min-h-[92px] ${
                          selectedIconKey === ic.key
                            ? 'border-sky-400 bg-sky-500/15 shadow-sm'
                            : 'border-sky-200/70 dark:border-white/10 bg-sky-50/50 dark:bg-white/5 hover:border-sky-300'
                        }`}
                      >
                        <HoIcon iconKey={ic.key} size={26} active={selectedIconKey === ic.key} />
                        <span className="text-[11px] font-semibold leading-tight">{ic.label}</span>
                        {isModified && <span className="text-[10px] text-sky-600 dark:text-sky-300 font-bold">Testreszabott</span>}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="lg:col-span-5 rounded-2xl border border-sky-200/80 dark:border-sky-400/20 bg-white/85 dark:bg-[#0B172B]/85 p-5 space-y-4 h-fit">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="font-display font-bold text-base">
                      {ICON_CATALOG.find((c) => c.key === selectedIconKey)?.label ?? selectedIconKey}
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 font-mono">{selectedIconKey}</p>
                  </div>
                  <HoIcon
                    iconKey={selectedIconKey}
                    size={38}
                    overrideStyle={iconStyleDraft}
                    overrideImageUrl={iconImageUrl}
                    overrideSvgMarkup={iconSvgMarkup}
                    overrideSourceType={iconSourceType}
                    active
                  />
                </div>

                {/* Custom SVG / PNG Upload */}
                <div className="rounded-xl border border-sky-200/70 dark:border-white/10 bg-sky-50/60 dark:bg-white/5 p-3 space-y-2">
                  <div className="text-xs font-semibold">Saját PNG / WEBP / SVG feltöltése</div>
                  <input
                    ref={iconFileRef}
                    type="file"
                    accept="image/png,image/webp,image/jpeg,image/svg+xml"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void handleIconUpload(f);
                    }}
                  />
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => iconFileRef.current?.click()}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-sky-500 hover:bg-sky-400 text-white px-3 py-2 text-xs font-semibold min-h-[40px]"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>Ikon fájl feltöltése</span>
                    </button>
                    {iconSourceType !== 'builtin' && (
                      <button
                        type="button"
                        onClick={() => {
                          setIconSourceType('builtin');
                          setIconImageUrl('');
                          setIconSvgMarkup('');
                        }}
                        className="rounded-xl border border-sky-300 dark:border-white/15 px-3 py-2 text-xs font-semibold min-h-[40px]"
                      >
                        Vissza 3D vektorra
                      </button>
                    )}
                  </div>
                </div>

                {/* Style sliders */}
                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div>
                    <label className="block font-semibold mb-1">Fő szín</label>
                    <input
                      type="color"
                      value={iconStyleDraft.color || '#38BDF8'}
                      onChange={(e) => setIconStyleDraft((s) => ({ ...s, color: e.target.value }))}
                      className="w-full h-9 rounded-lg cursor-pointer"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">Másodlagos fény</label>
                    <input
                      type="color"
                      value={iconStyleDraft.secondaryColor || '#E0F2FE'}
                      onChange={(e) => setIconStyleDraft((s) => ({ ...s, secondaryColor: e.target.value }))}
                      className="w-full h-9 rounded-lg cursor-pointer"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">Vonalvastagság ({iconStyleDraft.strokeWidth ?? 1.8})</label>
                    <input
                      type="range"
                      min={1}
                      max={3}
                      step={0.1}
                      value={iconStyleDraft.strokeWidth ?? 1.8}
                      onChange={(e) => setIconStyleDraft((s) => ({ ...s, strokeWidth: Number(e.target.value) }))}
                      className="w-full accent-sky-500"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">Lekerekítés ({iconStyleDraft.borderRadius ?? 10}px)</label>
                    <input
                      type="range"
                      min={0}
                      max={22}
                      value={iconStyleDraft.borderRadius ?? 10}
                      onChange={(e) => setIconStyleDraft((s) => ({ ...s, borderRadius: Number(e.target.value) }))}
                      className="w-full accent-sky-500"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap gap-3 text-xs">
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={iconStyleDraft.effect3d !== false}
                      onChange={(e) => setIconStyleDraft((s) => ({ ...s, effect3d: e.target.checked }))}
                      className="accent-sky-500"
                    />
                    <span>3D Kristály mélység</span>
                  </label>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(iconStyleDraft.glow)}
                      onChange={(e) => setIconStyleDraft((s) => ({ ...s, glow: e.target.checked }))}
                      className="accent-sky-500"
                    />
                    <span>Jeges ragyogás</span>
                  </label>
                  <select
                    value={iconStyleDraft.animation ?? 'none'}
                    onChange={(e) =>
                      setIconStyleDraft((s) => ({ ...s, animation: e.target.value as StudioIconStyle['animation'] }))
                    }
                    className="rounded-lg border border-sky-200 dark:border-white/10 bg-sky-50 dark:bg-slate-900 px-2 py-1"
                  >
                    <option value="none">Nincs animáció</option>
                    <option value="float">Lebegés</option>
                    <option value="pulse">Pulzálás</option>
                    <option value="spin_slow">Lassú forgás</option>
                  </select>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => void handleSaveIcon(true)}
                    className="rounded-xl bg-sky-500 hover:bg-sky-400 text-white py-2.5 px-3 text-xs font-bold min-h-[44px]"
                  >
                    Alkalmazás élő cseréje
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleSaveIcon(false)}
                    className="rounded-xl border border-sky-300 dark:border-white/15 py-2.5 px-3 text-xs font-semibold min-h-[44px]"
                  >
                    Mentés piszkozatként
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleRestoreIcon('previous')}
                    className="rounded-xl border border-sky-200 dark:border-white/10 py-2 px-3 text-xs font-medium min-h-[40px]"
                  >
                    Előző ikon visszaállítása
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleRestoreIcon('default')}
                    className="rounded-xl border border-amber-300/60 dark:border-amber-400/25 text-amber-700 dark:text-amber-300 py-2 px-3 text-xs font-medium min-h-[40px]"
                  >
                    Alapértelmezett 3D visszaállítás
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* ==================== 3. NO-CODE PAGE BUILDER (7 STARTER TEMPLATES) ==================== */}
          {mode === 'pages' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              <div className="lg:col-span-5 rounded-2xl border border-sky-200/80 dark:border-sky-400/20 bg-white/85 dark:bg-[#0B172B]/85 p-5 space-y-4">
                <h2 className="font-display text-lg font-bold">Új Oldal Létrehozása (7 Sablon)</h2>
                <div className="space-y-3 text-xs">
                  <div>
                    <label className="block font-semibold mb-1">Oldal címe</label>
                    <input
                      type="text"
                      value={newPageTitle}
                      onChange={(e) => setNewPageTitle(e.target.value)}
                      placeholder="pl. Téli Karnevál Információk"
                      className="w-full rounded-xl border border-sky-200 dark:border-white/10 bg-sky-50/70 dark:bg-slate-900/60 px-3 py-2.5 outline-none"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="block font-semibold mb-1">URL azonosító (opcionális)</label>
                      <input
                        type="text"
                        value={newPageSlug}
                        onChange={(e) => setNewPageSlug(e.target.value)}
                        placeholder="teli-karneval"
                        className="w-full rounded-xl border border-sky-200 dark:border-white/10 bg-sky-50/70 dark:bg-slate-900/60 px-3 py-2.5 outline-none"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold mb-1">Elrendezés</label>
                      <select
                        value={newPageLayout}
                        onChange={(e) => setNewPageLayout(e.target.value as 'stack' | 'grid_2' | 'grid_3')}
                        className="w-full rounded-xl border border-sky-200 dark:border-white/10 bg-sky-50/70 dark:bg-slate-900/60 px-3 py-2.5"
                      >
                        <option value="stack">Egymás alatti sávok</option>
                        <option value="grid_2">2 oszlopos rács</option>
                        <option value="grid_3">3 oszlopos rács</option>
                      </select>
                    </div>
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">Alcím</label>
                    <input
                      type="text"
                      value={newPageSubtitle}
                      onChange={(e) => setNewPageSubtitle(e.target.value)}
                      placeholder="Rövid leírás az oldalról..."
                      className="w-full rounded-xl border border-sky-200 dark:border-white/10 bg-sky-50/70 dark:bg-slate-900/60 px-3 py-2.5 outline-none"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">Ikon</label>
                    <select
                      value={newPageIcon}
                      onChange={(e) => setNewPageIcon(e.target.value)}
                      className="w-full rounded-xl border border-sky-200 dark:border-white/10 bg-sky-50/70 dark:bg-slate-900/60 px-3 py-2.5"
                    >
                      {ICON_CATALOG.map((ic) => (
                        <option key={ic.key} value={ic.key}>
                          {ic.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block font-semibold mb-1.5">Kezdő sablon kiválasztása</label>
                    <div className="grid grid-cols-1 gap-2 max-h-60 overflow-y-auto pr-1">
                      {STARTER_PAGE_TEMPLATES.map((tpl) => (
                        <button
                          key={tpl.key}
                          type="button"
                          onClick={() => setNewPageTemplate(tpl.key)}
                          className={`flex items-center gap-3 rounded-xl border p-2.5 text-left ${
                            newPageTemplate === tpl.key
                              ? 'border-sky-400 bg-sky-500/15'
                              : 'border-sky-200/70 dark:border-white/10 hover:bg-sky-50 dark:hover:bg-white/5'
                          }`}
                        >
                          <HoIcon iconKey={tpl.iconKey} size={20} />
                          <div>
                            <div className="font-bold">{tpl.title}</div>
                            <div className="text-[11px] opacity-75">{tpl.subtitle}</div>
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleCreatePage()}
                    className="w-full rounded-xl bg-sky-500 hover:bg-sky-400 text-white py-3 font-bold min-h-[44px]"
                  >
                    Oldal létrehozása és megnyitása a vásznon
                  </button>
                </div>
              </div>

              <div className="lg:col-span-7 rounded-2xl border border-sky-200/80 dark:border-sky-400/20 bg-white/85 dark:bg-[#0B172B]/85 p-5 space-y-3">
                <h2 className="font-display text-lg font-bold">Létrehozott Egyedi Oldalak ({pages.length})</h2>
                {pages.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400 py-8 text-center">
                    Még nincs egyedi oldal létrehozva. Válassz egy sablont a bal oldalon!
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {pages.map((p) => (
                      <div
                        key={p.id}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-sky-200/70 dark:border-white/10 bg-sky-50/50 dark:bg-white/5 p-3.5"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <HoIcon iconKey={p.iconKey} size={22} />
                          <div className="min-w-0">
                            <div className="font-bold text-sm truncate">{p.title}</div>
                            <div className="text-xs text-slate-500 dark:text-slate-400">
                              /?page={p.slug} · {p.blocksDraft.length} blokk · {p.isPublished ? 'Éles' : 'Piszkozat'}
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedCustomPageId(p.id);
                              setMode('canvas');
                            }}
                            className="rounded-xl bg-sky-500 text-white px-3 py-2 text-xs font-semibold min-h-[38px]"
                          >
                            Szerkesztés
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              await apiFetch(`/api/owner/studio/pages/${p.id}`, { method: 'DELETE' });
                              await Promise.all([loadWorkspace(), refreshStudio()]);
                              flashNotice('Egyedi oldal törölve.');
                            }}
                            className="rounded-xl border border-rose-300/60 text-rose-500 px-3 py-2 text-xs font-semibold min-h-[38px]"
                          >
                            Törlés
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ==================== 4. MENU BUILDER ==================== */}
          {mode === 'menus' && (
            <div className="rounded-2xl border border-sky-200/80 dark:border-sky-400/20 bg-white/85 dark:bg-[#0B172B]/85 p-5 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-lg font-bold">Menü- és Navigáció-kezelő</h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Adj hozzá új egyedi menüpontokat az oldalsávba vagy mobil sávba, és szabd testre a feliratokat.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleSaveMenus()}
                  className="rounded-xl bg-sky-500 hover:bg-sky-400 text-white px-4 py-2 text-xs font-bold min-h-[42px]"
                >
                  Menüsorrend mentése
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-5 gap-2.5 rounded-xl border border-sky-200/70 dark:border-white/10 bg-sky-50/60 dark:bg-white/5 p-3 text-xs">
                <input
                  type="text"
                  value={newMenuLabel}
                  onChange={(e) => setNewMenuLabel(e.target.value)}
                  placeholder="Menüpont neve"
                  className="rounded-xl border border-sky-200 dark:border-white/10 bg-white dark:bg-slate-900 px-3 py-2"
                />
                <input
                  type="text"
                  value={newMenuTarget}
                  onChange={(e) => setNewMenuTarget(e.target.value)}
                  placeholder="Cél (pl. contest vagy custom:slug)"
                  className="rounded-xl border border-sky-200 dark:border-white/10 bg-white dark:bg-slate-900 px-3 py-2"
                />
                <select
                  value={newMenuIcon}
                  onChange={(e) => setNewMenuIcon(e.target.value)}
                  className="rounded-xl border border-sky-200 dark:border-white/10 bg-white dark:bg-slate-900 px-3 py-2"
                >
                  {ICON_CATALOG.map((ic) => (
                    <option key={ic.key} value={ic.key}>
                      {ic.label}
                    </option>
                  ))}
                </select>
                <select
                  value={newMenuLoc}
                  onChange={(e) => setNewMenuLoc(e.target.value as 'sidebar' | 'mobile')}
                  className="rounded-xl border border-sky-200 dark:border-white/10 bg-white dark:bg-slate-900 px-3 py-2"
                >
                  <option value="sidebar">Oldalsáv</option>
                  <option value="mobile">Mobil alsó sáv</option>
                </select>
                <button
                  type="button"
                  onClick={() => void handleAddMenu()}
                  className="rounded-xl bg-sky-500 hover:bg-sky-400 text-white font-bold px-3 py-2 min-h-[40px]"
                >
                  + Menüpont hozzáadása
                </button>
              </div>

              <div className="space-y-2">
                {menus.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400 py-6 text-center">
                    Még nincs egyedi menüpont. Az alapértelmezett navigáció aktív.
                  </p>
                ) : (
                  menus.map((m, idx) => (
                    <div
                      key={m.id}
                      className="grid grid-cols-1 sm:grid-cols-6 gap-2 items-center rounded-xl border border-sky-200/70 dark:border-white/10 p-3 text-xs"
                    >
                      <div className="flex items-center gap-2">
                        <HoIcon iconKey={m.iconKey} size={18} />
                        <input
                          type="text"
                          value={m.label}
                          onChange={(e) =>
                            setMenus((prev) => prev.map((it, i) => (i === idx ? { ...it, label: e.target.value } : it)))
                          }
                          className="w-full rounded-lg border border-sky-200 dark:border-white/10 bg-sky-50 dark:bg-slate-900 px-2.5 py-1.5"
                        />
                      </div>
                      <input
                        type="text"
                        value={m.targetTab}
                        onChange={(e) =>
                          setMenus((prev) => prev.map((it, i) => (i === idx ? { ...it, targetTab: e.target.value } : it)))
                        }
                        className="rounded-lg border border-sky-200 dark:border-white/10 bg-sky-50 dark:bg-slate-900 px-2.5 py-1.5"
                      />
                      <select
                        value={m.iconKey}
                        onChange={(e) =>
                          setMenus((prev) => prev.map((it, i) => (i === idx ? { ...it, iconKey: e.target.value } : it)))
                        }
                        className="rounded-lg border border-sky-200 dark:border-white/10 bg-sky-50 dark:bg-slate-900 px-2.5 py-1.5"
                      >
                        {ICON_CATALOG.map((ic) => (
                          <option key={ic.key} value={ic.key}>
                            {ic.label}
                          </option>
                        ))}
                      </select>
                      <input
                        type="text"
                        value={m.badgeText}
                        placeholder="Jelvény (pl. ÚJ)"
                        onChange={(e) =>
                          setMenus((prev) => prev.map((it, i) => (i === idx ? { ...it, badgeText: e.target.value } : it)))
                        }
                        className="rounded-lg border border-sky-200 dark:border-white/10 bg-sky-50 dark:bg-slate-900 px-2.5 py-1.5"
                      />
                      <label className="inline-flex items-center gap-1.5">
                        <input
                          type="checkbox"
                          checked={m.isVisible !== false}
                          onChange={(e) =>
                            setMenus((prev) => prev.map((it, i) => (i === idx ? { ...it, isVisible: e.target.checked } : it)))
                          }
                        />
                        <span>Látható</span>
                      </label>
                      <button
                        type="button"
                        onClick={async () => {
                          await apiFetch(`/api/owner/studio/menus/${m.id}`, { method: 'DELETE' });
                          await Promise.all([loadWorkspace(), refreshStudio()]);
                        }}
                        className="text-rose-500 font-semibold hover:underline text-right"
                      >
                        Törlés
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* ==================== 5. MEDIA MANAGER (REF-CHECKED DELETE) ==================== */}
          {mode === 'media' && (
            <div className="rounded-2xl border border-sky-200/80 dark:border-sky-400/20 bg-white/85 dark:bg-[#0B172B]/85 p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-lg font-bold">Stúdió Médiatár</h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Feltöltött képek, ikonok és hátterek központi tára. Törlés előtt hivatkozásellenőrzés fut.
                  </p>
                </div>
                <input
                  ref={mediaFileRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleUploadMedia(f);
                  }}
                />
                <button
                  type="button"
                  onClick={() => mediaFileRef.current?.click()}
                  className="inline-flex items-center gap-2 rounded-xl bg-sky-500 hover:bg-sky-400 text-white px-4 py-2.5 text-xs font-bold min-h-[44px]"
                >
                  <Upload className="w-4 h-4" />
                  <span>Új kép feltöltése</span>
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 gap-3">
                {media.map((m) => (
                  <div
                    key={m.id}
                    className="rounded-2xl border border-sky-200/70 dark:border-white/10 bg-sky-50/50 dark:bg-white/5 p-2.5 flex flex-col justify-between gap-2"
                  >
                    <img src={m.fileUrl} alt={m.title} className="w-full h-28 object-contain rounded-xl bg-white/40 dark:bg-black/30" />
                    <div className="text-[11px] font-semibold truncate">{m.title}</div>
                    <div className="flex items-center justify-between gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard?.writeText(m.fileUrl);
                          flashNotice(`URL vágólapra másolva: ${m.fileUrl}`);
                        }}
                        className="text-[11px] text-sky-600 dark:text-sky-300 font-semibold hover:underline"
                      >
                        URL másolása
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteMedia(m, false)}
                        className="text-[11px] text-rose-500 font-semibold hover:underline"
                      >
                        Törlés
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* ==================== 6. THEME & ANIMATION CENTER ==================== */}
          {mode === 'theme' && (
            <div className="rounded-2xl border border-sky-200/80 dark:border-sky-400/20 bg-white/85 dark:bg-[#0B172B]/85 p-5 max-w-2xl space-y-4 text-xs">
              <h2 className="font-display text-lg font-bold">Globális Téma & Animációs Központ</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block font-semibold mb-1">Elsődleges jeges kék</label>
                  <input
                    type="color"
                    value={themeDraft.primaryColor || '#38BDF8'}
                    onChange={(e) => setThemeDraft((t) => ({ ...t, primaryColor: e.target.value }))}
                    className="w-full h-10 rounded-xl cursor-pointer"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Kiemelő szín</label>
                  <input
                    type="color"
                    value={themeDraft.accentColor || '#0EA5E9'}
                    onChange={(e) => setThemeDraft((t) => ({ ...t, accentColor: e.target.value }))}
                    className="w-full h-10 rounded-xl cursor-pointer"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Kártya lekerekítés ({themeDraft.cardRadius ?? 18}px)</label>
                  <input
                    type="range"
                    min={8}
                    max={32}
                    value={themeDraft.cardRadius ?? 18}
                    onChange={(e) => setThemeDraft((t) => ({ ...t, cardRadius: Number(e.target.value) }))}
                    className="w-full accent-sky-500"
                  />
                </div>
                <div className="flex items-center gap-2 pt-5">
                  <input
                    id="icon3d"
                    type="checkbox"
                    checked={themeDraft.icon3dEnabled !== false}
                    onChange={(e) => setThemeDraft((t) => ({ ...t, icon3dEnabled: e.target.checked }))}
                    className="accent-sky-500"
                  />
                  <label htmlFor="icon3d" className="font-semibold cursor-pointer">
                    3D jeges ikonok engedélyezése alapértelmezettként
                  </label>
                </div>
              </div>
              <button
                type="button"
                onClick={async () => {
                  await apiFetch('/api/owner/studio/theme', {
                    method: 'PUT',
                    body: JSON.stringify({ theme: themeDraft, publishNow: true }),
                  });
                  await refreshStudio();
                  flashNotice('Globális téma élőben alkalmazva!');
                }}
                className="rounded-xl bg-sky-500 hover:bg-sky-400 text-white px-5 py-2.5 font-bold min-h-[44px]"
              >
                Téma mentése és publikálása
              </button>
            </div>
          )}

          {/* ==================== 7. VERSION HISTORY & ROLLBACK ==================== */}
          {mode === 'versions' && (
            <div className="rounded-2xl border border-sky-200/80 dark:border-sky-400/20 bg-white/85 dark:bg-[#0B172B]/85 p-5 space-y-3">
              <h2 className="font-display text-lg font-bold">Stúdió Verziótörténet & Visszaállítás</h2>
              {versions.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400 py-6">
                  Még nincs közzétett Stúdió verzió. A „Közzététel élesbe” gomb minden alkalommal visszaállítható mentést készít.
                </p>
              ) : (
                <div className="space-y-2">
                  {versions.map((v) => (
                    <div
                      key={v.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-sky-200/70 dark:border-white/10 p-3 text-xs"
                    >
                      <div>
                        <div className="font-bold">{v.note}</div>
                        <div className="text-slate-500 dark:text-slate-400">
                          {v.versionType} · {v.createdBy} · {new Date(v.createdAt).toLocaleString('hu-HU')}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleRollback(v.id)}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-sky-300 dark:border-sky-400/30 px-3 py-2 font-semibold hover:bg-sky-50 dark:hover:bg-sky-500/10 min-h-[40px]"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Visszaállítás erre a verzióra</span>
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Element Picker Modal */}
      {elementPickerOpen && (
        <div
          className="fixed inset-0 z-[110] flex items-center justify-center bg-slate-950/70 backdrop-blur-sm p-4"
          onClick={() => setElementPickerOpen(false)}
        >
          <div
            className="w-full max-w-3xl max-h-[85vh] overflow-y-auto rounded-2xl border border-sky-200 dark:border-sky-400/30 bg-white dark:bg-[#0B172B] p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold">Új elem hozzáadása ({STUDIO_ELEMENT_PRESETS.length} típus)</h3>
              <button
                type="button"
                onClick={() => setElementPickerOpen(false)}
                className="rounded-xl px-3 py-1.5 text-xs font-semibold border border-sky-200 dark:border-white/10"
              >
                Bezárás
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {['Mind', ...Array.from(new Set(STUDIO_ELEMENT_PRESETS.map((p) => p.category)))].map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setElementCategoryFilter(cat)}
                  className={`rounded-xl px-3 py-1.5 text-xs font-semibold ${
                    elementCategoryFilter === cat
                      ? 'bg-sky-500 text-white'
                      : 'bg-sky-50 dark:bg-white/5 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {STUDIO_ELEMENT_PRESETS.filter(
                (p) => elementCategoryFilter === 'Mind' || p.category === elementCategoryFilter
              ).map((preset) => (
                <button
                  key={preset.type}
                  type="button"
                  onClick={() => void handleAddElement(preset.type)}
                  className="flex items-start gap-3 rounded-2xl border border-sky-200/80 dark:border-white/10 bg-sky-50/50 dark:bg-white/5 hover:border-sky-400 p-3.5 text-left transition-colors"
                >
                  <HoIcon iconKey={preset.iconKey} size={24} />
                  <div>
                    <div className="font-bold text-sm">{preset.label}</div>
                    <div className="text-[11px] text-sky-600 dark:text-sky-300 font-semibold">{preset.category}</div>
                    <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">{preset.description}</p>
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

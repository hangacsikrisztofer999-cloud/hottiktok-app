import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import type { Response } from 'express';
import multer from 'multer';
import { db, getSetting, setSetting, studioDir } from '../db.ts';
import {
  isSafeHttpOrUploadUrl,
  logAdminAction,
  requireOwner,
  safeUnlinkUpload,
  sanitizeSvgMarkup,
} from '../security.ts';
import type { AuthedRequest } from '../security.ts';

const ALLOWED_STUDIO_MIME = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'image/svg+xml',
]);

const studioUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, studioDir),
    filename: (_req, file, cb) => {
      const extMap: Record<string, string> = {
        'image/png': '.png',
        'image/jpeg': '.jpg',
        'image/webp': '.webp',
        'image/gif': '.gif',
        'image/svg+xml': '.svg',
      };
      const ext = extMap[file.mimetype] || '.png';
      cb(null, `st_${crypto.randomUUID()}${ext}`);
    },
  }),
  limits: { fileSize: 8 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (ALLOWED_STUDIO_MIME.has(file.mimetype)) cb(null, true);
    else cb(new Error('Csak PNG, JPG, WEBP, GIF vagy SVG fájl tölthető fel a Stúdióba.'));
  },
});

function safeParseJson<T>(raw: unknown, fallback: T): T {
  if (typeof raw !== 'string' || !raw.trim()) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function sanitizeSlug(raw: string): string {
  return raw
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9-_]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
}

function buildStudioSnapshot() {
  const pages = db.prepare('SELECT * FROM studio_pages ORDER BY created_at ASC').all();
  const elements = db.prepare('SELECT * FROM studio_elements ORDER BY page_key ASC, sort_order ASC').all();
  const icons = db.prepare('SELECT * FROM studio_icons ORDER BY icon_key ASC').all();
  const menus = db.prepare('SELECT * FROM studio_menus ORDER BY sort_order ASC').all();
  const themeDraft = safeParseJson(getSetting('studio_draft_theme_json'), {});
  const themePublished = safeParseJson(getSetting('studio_published_theme_json'), {});
  return { pages, elements, icons, menus, themeDraft, themePublished };
}

export function createStudioRouter() {
  const router = Router();

  // ==================== PUBLIC PUBLISHED STUDIO STATE ====================
  router.get('/studio/published', (_req, res: Response) => {
    const pagesRows = db
      .prepare('SELECT * FROM studio_pages WHERE is_published = 1 ORDER BY created_at ASC')
      .all() as Record<string, unknown>[];

    const elementsRows = db
      .prepare('SELECT * FROM studio_elements WHERE is_published = 1 AND is_visible = 1 ORDER BY sort_order ASC')
      .all() as Record<string, unknown>[];

    const iconsRows = db
      .prepare('SELECT * FROM studio_icons WHERE is_published = 1')
      .all() as Record<string, unknown>[];

    const menusRows = db
      .prepare('SELECT * FROM studio_menus WHERE is_published = 1 AND is_visible = 1 ORDER BY sort_order ASC')
      .all() as Record<string, unknown>[];

    const featureRows = db
      .prepare('SELECT feature_key, status, required_role FROM app_features_registry')
      .all() as { feature_key: string; status: string; required_role: string }[];

    const publishedTheme = safeParseJson<Record<string, unknown>>(getSetting('studio_published_theme_json'), {});

    const iconsMap: Record<string, Record<string, unknown>> = {};
    for (const ic of iconsRows) {
      iconsMap[String(ic.icon_key)] = {
        iconKey: String(ic.icon_key),
        category: String(ic.category),
        label: String(ic.label),
        sourceType: String(ic.source_type),
        svgMarkup: String(ic.svg_markup ?? ''),
        imageUrl: String(ic.image_url ?? ''),
        style: safeParseJson(ic.published_style_json, {}),
      };
    }

    const disabledFeatures = featureRows.filter((f) => f.status === 'disabled').map((f) => f.feature_key);

    res.json({
      theme: publishedTheme,
      pages: pagesRows.map((p) => ({
        id: String(p.id),
        slug: String(p.slug),
        title: String(p.title),
        subtitle: String(p.subtitle ?? ''),
        templateKey: String(p.template_key ?? 'blank'),
        layoutMode: String(p.layout_mode ?? 'stack'),
        backgroundStyle: String(p.background_style ?? 'winter_frost'),
        iconKey: String(p.icon_key ?? 'nav_custom'),
        isVisibleInMenu: Number(p.is_visible_in_menu ?? 1) === 1,
        requiredRole: String(p.required_role ?? 'all'),
        blocks: safeParseJson(p.blocks_published_json, []),
        pageStyles: safeParseJson(p.page_styles_published_json, {}),
      })),
      elements: elementsRows.map((e) => ({
        id: String(e.id),
        pageKey: String(e.page_key),
        region: String(e.region ?? 'main'),
        elementType: String(e.element_type),
        label: String(e.label ?? ''),
        sortOrder: Number(e.sort_order ?? 0),
        config: safeParseJson(e.published_config_json ?? e.draft_config_json, {}),
        styles: safeParseJson(e.published_styles_json ?? e.draft_styles_json, {}),
      })),
      icons: iconsMap,
      menus: menusRows.map((m) => ({
        id: String(m.id),
        location: String(m.location),
        label: String(m.label),
        iconKey: String(m.icon_key),
        targetTab: String(m.target_tab),
        badgeText: String(m.badge_text ?? ''),
        requiredRole: String(m.required_role ?? 'all'),
        sortOrder: Number(m.sort_order ?? 0),
        isCustom: Number(m.is_custom ?? 0) === 1,
      })),
      disabledFeatures,
    });
  });

  // ==================== OWNER-ONLY APP MAP (TELJES ALKALMAZÁSTÉRKÉP) ====================
  router.get('/owner/app-map', requireOwner, (_req: AuthedRequest, res: Response) => {
    const features = db
      .prepare('SELECT * FROM app_features_registry ORDER BY sort_order ASC, name ASC')
      .all() as Record<string, unknown>[];

    const customPages = db
      .prepare('SELECT * FROM studio_pages ORDER BY created_at DESC')
      .all() as Record<string, unknown>[];

    const featureItems = features.map((f) => ({
      featureKey: String(f.feature_key),
      name: String(f.name),
      category: String(f.category),
      location: String(f.location),
      description: String(f.description ?? ''),
      status: String(f.status ?? 'active'),
      requiredRole: String(f.required_role ?? 'all'),
      targetTab: String(f.target_tab ?? ''),
      iconKey: String(f.icon_key ?? 'nav_home'),
      connectedKeys: safeParseJson<string[]>(f.connected_keys_json, []),
      isBuiltin: Number(f.is_builtin ?? 1) === 1,
      updatedAt: String(f.updated_at),
    }));

    const existingKeys = new Set(featureItems.map((i) => i.featureKey));
    for (const cp of customPages) {
      const fk = `custom_${String(cp.slug)}`;
      if (!existingKeys.has(fk)) {
        featureItems.push({
          featureKey: fk,
          name: String(cp.title),
          category: 'Egyedi Stúdió oldalak',
          location: `/?page=${String(cp.slug)}`,
          description: String(cp.subtitle || 'A Szerkesztő Stúdióban létrehozott egyedi oldal.'),
          status: Number(cp.is_published) === 1 ? 'active' : 'in_dev',
          requiredRole: String(cp.required_role ?? 'all'),
          targetTab: `custom:${String(cp.slug)}`,
          iconKey: String(cp.icon_key ?? 'nav_custom'),
          connectedKeys: ['design_studio', 'portal_hub'],
          isBuiltin: false,
          updatedAt: String(cp.updated_at),
        });
      }
    }

    const summary = {
      total: featureItems.length,
      active: featureItems.filter((i) => i.status === 'active').length,
      disabled: featureItems.filter((i) => i.status === 'disabled').length,
      inDev: featureItems.filter((i) => i.status === 'in_dev').length,
      error: featureItems.filter((i) => i.status === 'error').length,
    };

    res.json({ features: featureItems, summary });
  });

  router.post('/owner/app-map/:key/status', requireOwner, (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const key = String(req.params.key);
    const status = ['active', 'disabled', 'in_dev', 'error'].includes(String(req.body.status))
      ? String(req.body.status)
      : 'active';
    const description =
      typeof req.body.description === 'string' ? req.body.description.trim().slice(0, 300) : undefined;
    const requiredRole =
      typeof req.body.requiredRole === 'string' ? req.body.requiredRole.trim().slice(0, 30) : undefined;

    const existing = db.prepare('SELECT * FROM app_features_registry WHERE feature_key = ?').get(key) as
      | Record<string, unknown>
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'A térképen lévő funkció nem található.' });
      return;
    }

    const now = new Date().toISOString();
    db.prepare(
      `UPDATE app_features_registry
       SET status = ?, description = COALESCE(?, description), required_role = COALESCE(?, required_role), updated_at = ?
       WHERE feature_key = ?`
    ).run(status, description ?? null, requiredRole ?? null, now, key);

    // Sync corresponding platform setting toggle when applicable
    const toggleMap: Record<string, string> = {
      shop: 'shop_enabled',
      sticker_studio: 'feature_stickers_enabled',
      weekly_contest: 'feature_weekly_contest_enabled',
      voice_rooms: 'feature_voice_enabled',
    };
    if (toggleMap[key]) {
      setSetting(toggleMap[key], status === 'disabled' ? '0' : '1');
    }

    logAdminAction(actor, 'APP_MAP_FEATURE_UPDATED', 'feature', key, `Állapot: ${status}`);
    res.json({ ok: true, featureKey: key, status });
  });

  router.post('/owner/features/:key/toggle', requireOwner, (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const key = String(req.params.key);
    const enabled = Boolean(req.body.enabled);
    const now = new Date().toISOString();

    const row = db.prepare('SELECT feature_key FROM app_features_registry WHERE feature_key = ?').get(key);
    if (row) {
      db.prepare('UPDATE app_features_registry SET status = ?, updated_at = ? WHERE feature_key = ?').run(
        enabled ? 'active' : 'disabled',
        now,
        key
      );
    }

    const settingMap: Record<string, string> = {
      shop: 'shop_enabled',
      coin_purchase: 'coin_purchase_enabled',
      coin_gifting: 'coin_gifting_enabled',
      registration: 'registration_enabled',
      calls: 'feature_calls_enabled',
      voice: 'feature_voice_enabled',
      groups: 'feature_groups_enabled',
      ads: 'feature_ads_enabled',
      promos: 'feature_promos_enabled',
      subscriptions: 'feature_subscriptions_enabled',
      premium: 'feature_premium_enabled',
      creator_support: 'creator_support_enabled',
      stickers: 'feature_stickers_enabled',
      weekly_contest: 'feature_weekly_contest_enabled',
    };
    if (settingMap[key]) {
      setSetting(settingMap[key], enabled ? '1' : '0');
    }

    logAdminAction(actor, 'FEATURE_TOGGLED', 'feature', key, `${key} -> ${enabled ? 'BE' : 'KI'}`);
    res.json({ ok: true, key, enabled });
  });

  // ==================== OWNER DESIGN STUDIO WORKSPACE ====================
  router.get('/owner/studio/workspace', requireOwner, (_req: AuthedRequest, res: Response) => {
    const pages = db.prepare('SELECT * FROM studio_pages ORDER BY created_at DESC').all() as Record<string, unknown>[];
    const elements = db
      .prepare('SELECT * FROM studio_elements ORDER BY page_key ASC, sort_order ASC')
      .all() as Record<string, unknown>[];
    const icons = db.prepare('SELECT * FROM studio_icons ORDER BY icon_key ASC').all() as Record<string, unknown>[];
    const menus = db.prepare('SELECT * FROM studio_menus ORDER BY sort_order ASC').all() as Record<string, unknown>[];
    const media = db.prepare('SELECT * FROM studio_media ORDER BY created_at DESC').all() as Record<string, unknown>[];
    const versions = db
      .prepare('SELECT id, version_type, note, created_by, created_at FROM studio_versions ORDER BY created_at DESC LIMIT 30')
      .all() as Record<string, unknown>[];

    res.json({
      pages: pages.map((p) => ({
        id: String(p.id),
        slug: String(p.slug),
        title: String(p.title),
        subtitle: String(p.subtitle ?? ''),
        templateKey: String(p.template_key ?? 'blank'),
        layoutMode: String(p.layout_mode ?? 'stack'),
        backgroundStyle: String(p.background_style ?? 'winter_frost'),
        iconKey: String(p.icon_key ?? 'nav_custom'),
        isVisibleInMenu: Number(p.is_visible_in_menu ?? 1) === 1,
        requiredRole: String(p.required_role ?? 'all'),
        blocksDraft: safeParseJson(p.blocks_draft_json, []),
        blocksPublished: safeParseJson(p.blocks_published_json, []),
        pageStylesDraft: safeParseJson(p.page_styles_draft_json, {}),
        pageStylesPublished: safeParseJson(p.page_styles_published_json, {}),
        isPublished: Number(p.is_published ?? 0) === 1,
        createdAt: String(p.created_at),
        updatedAt: String(p.updated_at),
      })),
      elements: elements.map((e) => ({
        id: String(e.id),
        pageKey: String(e.page_key),
        region: String(e.region ?? 'main'),
        elementType: String(e.element_type),
        label: String(e.label ?? ''),
        sortOrder: Number(e.sort_order ?? 0),
        isVisible: Number(e.is_visible ?? 1) === 1,
        draftConfig: safeParseJson(e.draft_config_json, {}),
        publishedConfig: e.published_config_json ? safeParseJson(e.published_config_json, null) : null,
        draftStyles: safeParseJson(e.draft_styles_json, {}),
        publishedStyles: e.published_styles_json ? safeParseJson(e.published_styles_json, null) : null,
        isPublished: Number(e.is_published ?? 0) === 1,
        updatedAt: String(e.updated_at),
      })),
      icons: icons.map((ic) => ({
        iconKey: String(ic.icon_key),
        category: String(ic.category),
        label: String(ic.label),
        sourceType: String(ic.source_type),
        svgMarkup: String(ic.svg_markup ?? ''),
        imageUrl: String(ic.image_url ?? ''),
        draftStyle: safeParseJson(ic.draft_style_json, {}),
        publishedStyle: safeParseJson(ic.published_style_json, {}),
        hasBackup: Boolean(ic.previous_backup_json && ic.previous_backup_json !== '{}'),
        isPublished: Number(ic.is_published ?? 1) === 1,
        updatedAt: String(ic.updated_at),
      })),
      menus: menus.map((m) => ({
        id: String(m.id),
        location: String(m.location),
        label: String(m.label),
        iconKey: String(m.icon_key),
        targetTab: String(m.target_tab),
        badgeText: String(m.badge_text ?? ''),
        requiredRole: String(m.required_role ?? 'all'),
        sortOrder: Number(m.sort_order ?? 0),
        isVisible: Number(m.is_visible ?? 1) === 1,
        isCustom: Number(m.is_custom ?? 0) === 1,
        isPublished: Number(m.is_published ?? 1) === 1,
      })),
      media: media.map((m) => ({
        id: String(m.id),
        title: String(m.title),
        category: String(m.category),
        fileUrl: String(m.file_url),
        mimeType: String(m.mime_type),
        sizeBytes: Number(m.size_bytes ?? 0),
        createdAt: String(m.created_at),
      })),
      versions: versions.map((v) => ({
        id: String(v.id),
        versionType: String(v.version_type),
        note: String(v.note),
        createdBy: String(v.created_by),
        createdAt: String(v.created_at),
      })),
      themeDraft: safeParseJson(getSetting('studio_draft_theme_json'), safeParseJson(getSetting('studio_published_theme_json'), {})),
      themePublished: safeParseJson(getSetting('studio_published_theme_json'), {}),
    });
  });

  // No-Code Page Builder CRUD
  router.post('/owner/studio/pages', requireOwner, (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const title = typeof req.body.title === 'string' ? req.body.title.trim().slice(0, 80) : '';
    const rawSlug = typeof req.body.slug === 'string' && req.body.slug.trim() ? req.body.slug : title;
    const slug = sanitizeSlug(rawSlug) || `oldal-${Date.now().toString(36)}`;
    const subtitle = typeof req.body.subtitle === 'string' ? req.body.subtitle.trim().slice(0, 200) : '';
    const templateKey = typeof req.body.templateKey === 'string' ? req.body.templateKey.trim().slice(0, 40) : 'blank';
    const layoutMode = typeof req.body.layoutMode === 'string' ? req.body.layoutMode.trim().slice(0, 30) : 'stack';
    const backgroundStyle =
      typeof req.body.backgroundStyle === 'string' ? req.body.backgroundStyle.trim().slice(0, 40) : 'winter_frost';
    const iconKey = typeof req.body.iconKey === 'string' ? req.body.iconKey.trim().slice(0, 60) : 'nav_custom';
    const isVisibleInMenu = req.body.isVisibleInMenu !== false ? 1 : 0;
    const requiredRole = typeof req.body.requiredRole === 'string' ? req.body.requiredRole.trim().slice(0, 30) : 'all';
    const blocksDraft = Array.isArray(req.body.blocksDraft) ? req.body.blocksDraft : [];
    const pageStylesDraft = typeof req.body.pageStylesDraft === 'object' && req.body.pageStylesDraft ? req.body.pageStylesDraft : {};
    const publishNow = Boolean(req.body.publishNow);

    if (title.length < 2) {
      res.status(400).json({ error: 'Adj meg egy legalább 2 karakteres oldalcímet.' });
      return;
    }

    const exists = db.prepare('SELECT id FROM studio_pages WHERE slug = ?').get(slug);
    if (exists) {
      res.status(409).json({ error: `A(z) "${slug}" azonosítójú oldal már létezik.` });
      return;
    }

    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const blocksJson = JSON.stringify(blocksDraft);
    const stylesJson = JSON.stringify(pageStylesDraft);

    db.prepare(
      `INSERT INTO studio_pages (
         id, slug, title, subtitle, template_key, layout_mode, background_style, icon_key,
         is_visible_in_menu, required_role, blocks_draft_json, blocks_published_json,
         page_styles_draft_json, page_styles_published_json, is_published, created_by, created_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      slug,
      title,
      subtitle,
      templateKey,
      layoutMode,
      backgroundStyle,
      iconKey,
      isVisibleInMenu,
      requiredRole,
      blocksJson,
      publishNow ? blocksJson : '[]',
      stylesJson,
      publishNow ? stylesJson : '{}',
      publishNow ? 1 : 0,
      actor.id,
      now,
      now
    );

    // Auto-register in App Map so newly added pages appear automatically
    db.prepare(
      `INSERT INTO app_features_registry (feature_key, name, category, location, description, status, required_role, target_tab, icon_key, connected_keys_json, is_builtin, sort_order, updated_at)
       VALUES (?, ?, 'Egyedi Stúdió oldalak', ?, ?, ?, ?, ?, ?, ?, 0, 100, ?)
       ON CONFLICT(feature_key) DO UPDATE SET name = excluded.name, status = excluded.status, required_role = excluded.required_role, icon_key = excluded.icon_key, updated_at = excluded.updated_at`
    ).run(
      `custom_${slug}`,
      title,
      `/?page=${slug}`,
      subtitle || 'No-Code Oldalépítővel létrehozott egyedi oldal.',
      publishNow ? 'active' : 'in_dev',
      requiredRole,
      `custom:${slug}`,
      iconKey,
      JSON.stringify(['design_studio', 'portal_hub']),
      now
    );

    if (isVisibleInMenu === 1) {
      db.prepare(
        `INSERT INTO studio_menus (id, location, label, icon_key, target_tab, badge_text, required_role, sort_order, is_visible, is_custom, is_published, updated_at)
         VALUES (?, 'sidebar', ?, ?, ?, '', ?, 80, 1, 1, ?, ?)`
      ).run(crypto.randomUUID(), title, iconKey, `custom:${slug}`, requiredRole, publishNow ? 1 : 0, now);
    }

    logAdminAction(actor, 'STUDIO_PAGE_CREATED', 'studio_page', id, `${title} (/${slug})`);
    res.status(201).json({ id, slug });
  });

  router.put('/owner/studio/pages/:id', requireOwner, (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const id = String(req.params.id);
    const existing = db.prepare('SELECT * FROM studio_pages WHERE id = ?').get(id) as Record<string, unknown> | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Az egyedi oldal nem található.' });
      return;
    }

    const title = typeof req.body.title === 'string' && req.body.title.trim() ? req.body.title.trim().slice(0, 80) : String(existing.title);
    const subtitle = typeof req.body.subtitle === 'string' ? req.body.subtitle.trim().slice(0, 200) : String(existing.subtitle ?? '');
    const layoutMode = typeof req.body.layoutMode === 'string' ? req.body.layoutMode.trim().slice(0, 30) : String(existing.layout_mode);
    const backgroundStyle =
      typeof req.body.backgroundStyle === 'string' ? req.body.backgroundStyle.trim().slice(0, 40) : String(existing.background_style);
    const iconKey = typeof req.body.iconKey === 'string' ? req.body.iconKey.trim().slice(0, 60) : String(existing.icon_key);
    const isVisibleInMenu =
      typeof req.body.isVisibleInMenu === 'boolean' ? (req.body.isVisibleInMenu ? 1 : 0) : Number(existing.is_visible_in_menu ?? 1);
    const requiredRole = typeof req.body.requiredRole === 'string' ? req.body.requiredRole.trim().slice(0, 30) : String(existing.required_role);
    const blocksDraftJson = Array.isArray(req.body.blocksDraft) ? JSON.stringify(req.body.blocksDraft) : String(existing.blocks_draft_json);
    const stylesDraftJson =
      typeof req.body.pageStylesDraft === 'object' && req.body.pageStylesDraft
        ? JSON.stringify(req.body.pageStylesDraft)
        : String(existing.page_styles_draft_json);
    const publishNow = Boolean(req.body.publishNow);
    const now = new Date().toISOString();

    db.prepare(
      `UPDATE studio_pages
       SET title = ?, subtitle = ?, layout_mode = ?, background_style = ?, icon_key = ?,
           is_visible_in_menu = ?, required_role = ?, blocks_draft_json = ?, page_styles_draft_json = ?,
           blocks_published_json = CASE WHEN ? = 1 THEN ? ELSE blocks_published_json END,
           page_styles_published_json = CASE WHEN ? = 1 THEN ? ELSE page_styles_published_json END,
           is_published = CASE WHEN ? = 1 THEN 1 ELSE is_published END,
           updated_at = ?
       WHERE id = ?`
    ).run(
      title,
      subtitle,
      layoutMode,
      backgroundStyle,
      iconKey,
      isVisibleInMenu,
      requiredRole,
      blocksDraftJson,
      stylesDraftJson,
      publishNow ? 1 : 0,
      blocksDraftJson,
      publishNow ? 1 : 0,
      stylesDraftJson,
      publishNow ? 1 : 0,
      now,
      id
    );

    const slug = String(existing.slug);
    db.prepare(
      `UPDATE app_features_registry
       SET name = ?, description = ?, required_role = ?, icon_key = ?,
           status = CASE WHEN ? = 1 THEN 'active' ELSE status END, updated_at = ?
       WHERE feature_key = ?`
    ).run(title, subtitle || 'No-Code egyedi oldal.', requiredRole, iconKey, publishNow ? 1 : 0, now, `custom_${slug}`);

    if (publishNow) {
      db.prepare('UPDATE studio_menus SET label = ?, icon_key = ?, is_visible = ?, is_published = 1, updated_at = ? WHERE target_tab = ?').run(
        title,
        iconKey,
        isVisibleInMenu,
        now,
        `custom:${slug}`
      );
    }

    logAdminAction(actor, 'STUDIO_PAGE_UPDATED', 'studio_page', id, `${title}${publishNow ? ' (publikálva)' : ' (piszkozat)'}`);
    res.json({ ok: true });
  });

  router.delete('/owner/studio/pages/:id', requireOwner, (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const id = String(req.params.id);
    const existing = db.prepare('SELECT slug, title FROM studio_pages WHERE id = ?').get(id) as
      | { slug: string; title: string }
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Az oldal nem található.' });
      return;
    }
    db.prepare('DELETE FROM studio_pages WHERE id = ?').run(id);
    db.prepare('DELETE FROM studio_menus WHERE target_tab = ?').run(`custom:${existing.slug}`);
    db.prepare('DELETE FROM app_features_registry WHERE feature_key = ?').run(`custom_${existing.slug}`);
    logAdminAction(actor, 'STUDIO_PAGE_DELETED', 'studio_page', id, existing.title);
    res.json({ ok: true });
  });

  // Studio Elements (Built-in page overlays + custom blocks)
  router.post('/owner/studio/elements', requireOwner, (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const pageKey = typeof req.body.pageKey === 'string' ? req.body.pageKey.trim().slice(0, 60) : 'home';
    const region = typeof req.body.region === 'string' ? req.body.region.trim().slice(0, 40) : 'main';
    const elementType = typeof req.body.elementType === 'string' ? req.body.elementType.trim().slice(0, 50) : 'hero_banner';
    const label = typeof req.body.label === 'string' ? req.body.label.trim().slice(0, 80) : 'Új téli elem';
    const draftConfig = typeof req.body.draftConfig === 'object' && req.body.draftConfig ? req.body.draftConfig : {};
    const draftStyles = typeof req.body.draftStyles === 'object' && req.body.draftStyles ? req.body.draftStyles : {};
    const publishNow = Boolean(req.body.publishNow);

    const maxRow = db
      .prepare('SELECT COALESCE(MAX(sort_order), -1) as m FROM studio_elements WHERE page_key = ?')
      .get(pageKey) as { m: number };
    const sortOrder = Number.isFinite(Number(req.body.sortOrder)) ? Number(req.body.sortOrder) : Number(maxRow.m) + 1;

    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const cfgJson = JSON.stringify(draftConfig);
    const styJson = JSON.stringify(draftStyles);

    db.prepare(
      `INSERT INTO studio_elements (
         id, page_key, region, element_type, label, sort_order, is_visible,
         draft_config_json, published_config_json, draft_styles_json, published_styles_json,
         is_published, updated_by, created_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      pageKey,
      region,
      elementType,
      label,
      sortOrder,
      cfgJson,
      publishNow ? cfgJson : null,
      styJson,
      publishNow ? styJson : null,
      publishNow ? 1 : 0,
      actor.id,
      now,
      now
    );

    logAdminAction(actor, 'STUDIO_ELEMENT_CREATED', 'studio_element', id, `${pageKey} / ${elementType}`);
    res.status(201).json({ id, sortOrder });
  });

  router.put('/owner/studio/elements/:id', requireOwner, (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const id = String(req.params.id);
    const existing = db.prepare('SELECT * FROM studio_elements WHERE id = ?').get(id) as Record<string, unknown> | undefined;
    if (!existing) {
      res.status(404).json({ error: 'A Stúdió elem nem található.' });
      return;
    }

    const label = typeof req.body.label === 'string' ? req.body.label.trim().slice(0, 80) : String(existing.label);
    const region = typeof req.body.region === 'string' ? req.body.region.trim().slice(0, 40) : String(existing.region);
    const isVisible = typeof req.body.isVisible === 'boolean' ? (req.body.isVisible ? 1 : 0) : Number(existing.is_visible);
    const sortOrder = Number.isFinite(Number(req.body.sortOrder)) ? Number(req.body.sortOrder) : Number(existing.sort_order);
    const cfgJson =
      typeof req.body.draftConfig === 'object' && req.body.draftConfig
        ? JSON.stringify(req.body.draftConfig)
        : String(existing.draft_config_json);
    const styJson =
      typeof req.body.draftStyles === 'object' && req.body.draftStyles
        ? JSON.stringify(req.body.draftStyles)
        : String(existing.draft_styles_json);
    const publishNow = Boolean(req.body.publishNow);
    const now = new Date().toISOString();

    db.prepare(
      `UPDATE studio_elements
       SET label = ?, region = ?, is_visible = ?, sort_order = ?, draft_config_json = ?, draft_styles_json = ?,
           published_config_json = CASE WHEN ? = 1 THEN ? ELSE published_config_json END,
           published_styles_json = CASE WHEN ? = 1 THEN ? ELSE published_styles_json END,
           is_published = CASE WHEN ? = 1 THEN 1 ELSE is_published END,
           updated_by = ?, updated_at = ?
       WHERE id = ?`
    ).run(
      label,
      region,
      isVisible,
      sortOrder,
      cfgJson,
      styJson,
      publishNow ? 1 : 0,
      cfgJson,
      publishNow ? 1 : 0,
      styJson,
      publishNow ? 1 : 0,
      actor.id,
      now,
      id
    );

    res.json({ ok: true });
  });

  router.post('/owner/studio/elements/reorder', requireOwner, (req: AuthedRequest, res: Response) => {
    const orderedIds = Array.isArray(req.body.orderedIds) ? req.body.orderedIds.map((v: unknown) => String(v)) : [];
    const now = new Date().toISOString();
    const stmt = db.prepare('UPDATE studio_elements SET sort_order = ?, updated_at = ? WHERE id = ?');
    orderedIds.forEach((elId: string, idx: number) => {
      stmt.run(idx, now, elId);
    });
    res.json({ ok: true, count: orderedIds.length });
  });

  router.delete('/owner/studio/elements/:id', requireOwner, (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const id = String(req.params.id);
    db.prepare('DELETE FROM studio_elements WHERE id = ?').run(id);
    logAdminAction(actor, 'STUDIO_ELEMENT_DELETED', 'studio_element', id, 'Elem eltávolítva');
    res.json({ ok: true });
  });

  // ==================== ICON STUDIO & CUSTOM ICON UPLOAD ====================
  router.post('/owner/studio/icons/upload', requireOwner, studioUpload.single('iconFile'), (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    if (!req.file) {
      res.status(400).json({ error: 'Válassz ki egy PNG, JPG, WEBP vagy SVG ikont.' });
      return;
    }

    const fileUrl = `/uploads/studio/${req.file.filename}`;
    let svgMarkup = '';
    if (req.file.mimetype === 'image/svg+xml') {
      const raw = fs.readFileSync(req.file.path, 'utf8');
      svgMarkup = sanitizeSvgMarkup(raw);
      if (!svgMarkup) {
        safeUnlinkUpload(fileUrl);
        res.status(400).json({ error: 'Érvénytelen SVG fájl.' });
        return;
      }
      fs.writeFileSync(req.file.path, svgMarkup, 'utf8');
    }

    const mediaId = crypto.randomUUID();
    const now = new Date().toISOString();
    db.prepare(
      'INSERT INTO studio_media (id, title, category, file_url, mime_type, size_bytes, uploaded_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
    ).run(mediaId, req.file.originalname.slice(0, 80), 'icons', fileUrl, req.file.mimetype, req.file.size, actor.id, now);

    res.status(201).json({ fileUrl, svgMarkup, mediaId });
  });

  router.put('/owner/studio/icons/:iconKey', requireOwner, (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const iconKey = String(req.params.iconKey).trim().slice(0, 80);
    const category = typeof req.body.category === 'string' ? req.body.category.trim().slice(0, 50) : 'Egyéb funkciók';
    const label = typeof req.body.label === 'string' ? req.body.label.trim().slice(0, 80) : iconKey;
    const sourceType = ['builtin', 'custom_svg', 'image'].includes(String(req.body.sourceType))
      ? String(req.body.sourceType)
      : 'builtin';
    const svgMarkup = typeof req.body.svgMarkup === 'string' ? sanitizeSvgMarkup(req.body.svgMarkup) : '';
    const imageUrl = typeof req.body.imageUrl === 'string' ? req.body.imageUrl.trim().slice(0, 300) : '';
    if (imageUrl && !isSafeHttpOrUploadUrl(imageUrl)) {
      res.status(400).json({ error: 'Érvénytelen kép URL.' });
      return;
    }

    const styleObj = typeof req.body.style === 'object' && req.body.style ? req.body.style : {};
    const styleJson = JSON.stringify(styleObj);
    const publishNow = req.body.publishNow !== false;
    const now = new Date().toISOString();

    const existing = db.prepare('SELECT * FROM studio_icons WHERE icon_key = ?').get(iconKey) as
      | Record<string, unknown>
      | undefined;
    const backupJson = existing
      ? JSON.stringify({
          sourceType: existing.source_type,
          svgMarkup: existing.svg_markup,
          imageUrl: existing.image_url,
          style: safeParseJson(existing.published_style_json, {}),
        })
      : '{}';

    db.prepare(
      `INSERT INTO studio_icons (
         icon_key, category, label, source_type, svg_markup, image_url,
         draft_style_json, published_style_json, previous_backup_json, is_published, updated_by, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(icon_key) DO UPDATE SET
         category = excluded.category,
         label = excluded.label,
         source_type = excluded.source_type,
         svg_markup = excluded.svg_markup,
         image_url = excluded.image_url,
         draft_style_json = excluded.draft_style_json,
         published_style_json = CASE WHEN ? = 1 THEN excluded.published_style_json ELSE studio_icons.published_style_json END,
         previous_backup_json = ?,
         is_published = CASE WHEN ? = 1 THEN 1 ELSE studio_icons.is_published END,
         updated_by = excluded.updated_by,
         updated_at = excluded.updated_at`
    ).run(
      iconKey,
      category,
      label,
      sourceType,
      svgMarkup,
      imageUrl,
      styleJson,
      publishNow ? styleJson : '{}',
      backupJson,
      publishNow ? 1 : 0,
      actor.id,
      now,
      publishNow ? 1 : 0,
      backupJson,
      publishNow ? 1 : 0
    );

    logAdminAction(actor, 'STUDIO_ICON_SAVED', 'studio_icon', iconKey, `${label} (${sourceType})`);
    res.json({ ok: true, iconKey });
  });

  router.post('/owner/studio/icons/:iconKey/restore', requireOwner, (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const iconKey = String(req.params.iconKey);
    const mode = req.body.mode === 'default' ? 'default' : 'previous';
    const existing = db.prepare('SELECT * FROM studio_icons WHERE icon_key = ?').get(iconKey) as
      | Record<string, unknown>
      | undefined;

    if (!existing) {
      res.json({ ok: true, resetToDefault: true });
      return;
    }

    if (mode === 'default') {
      db.prepare('DELETE FROM studio_icons WHERE icon_key = ?').run(iconKey);
      logAdminAction(actor, 'STUDIO_ICON_RESET_DEFAULT', 'studio_icon', iconKey, 'Gyári 3D jeges ikon visszaállítva');
      res.json({ ok: true, resetToDefault: true });
      return;
    }

    const prev = safeParseJson<{
      sourceType?: string;
      svgMarkup?: string;
      imageUrl?: string;
      style?: Record<string, unknown>;
    } | null>(existing.previous_backup_json, null);

    if (!prev || !prev.sourceType) {
      db.prepare('DELETE FROM studio_icons WHERE icon_key = ?').run(iconKey);
      res.json({ ok: true, resetToDefault: true });
      return;
    }

    const sty = JSON.stringify(prev.style ?? {});
    db.prepare(
      `UPDATE studio_icons
       SET source_type = ?, svg_markup = ?, image_url = ?, draft_style_json = ?, published_style_json = ?, is_published = 1, updated_by = ?, updated_at = ?
       WHERE icon_key = ?`
    ).run(prev.sourceType, prev.svgMarkup ?? '', prev.imageUrl ?? '', sty, sty, actor.id, new Date().toISOString(), iconKey);

    logAdminAction(actor, 'STUDIO_ICON_RESTORED_PREVIOUS', 'studio_icon', iconKey, 'Előző ikon visszaállítva');
    res.json({ ok: true });
  });

  // ==================== MENU & NAVIGATION BUILDER ====================
  router.post('/owner/studio/menus', requireOwner, (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const label = typeof req.body.label === 'string' ? req.body.label.trim().slice(0, 48) : '';
    const iconKey = typeof req.body.iconKey === 'string' ? req.body.iconKey.trim().slice(0, 60) : 'nav_custom';
    const targetTab = typeof req.body.targetTab === 'string' ? req.body.targetTab.trim().slice(0, 80) : '';
    const location = req.body.location === 'mobile' ? 'mobile' : 'sidebar';
    const requiredRole = typeof req.body.requiredRole === 'string' ? req.body.requiredRole.trim().slice(0, 30) : 'all';
    const badgeText = typeof req.body.badgeText === 'string' ? req.body.badgeText.trim().slice(0, 16) : '';

    if (!label || !targetTab) {
      res.status(400).json({ error: 'Add meg a menüpont nevét és céloldalát.' });
      return;
    }
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const maxRow = db.prepare('SELECT COALESCE(MAX(sort_order), 0) as m FROM studio_menus').get() as { m: number };

    db.prepare(
      `INSERT INTO studio_menus (id, location, label, icon_key, target_tab, badge_text, required_role, sort_order, is_visible, is_custom, is_published, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, 1, 1, ?)`
    ).run(id, location, label, iconKey, targetTab, badgeText, requiredRole, Number(maxRow.m) + 1, now);

    logAdminAction(actor, 'STUDIO_MENU_ADDED', 'studio_menu', id, `${label} -> ${targetTab}`);
    res.status(201).json({ id });
  });

  router.put('/owner/studio/menus', requireOwner, (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const items = Array.isArray(req.body.menus) ? req.body.menus : [];
    const now = new Date().toISOString();
    const stmt = db.prepare(
      `UPDATE studio_menus
       SET label = ?, icon_key = ?, target_tab = ?, badge_text = ?, required_role = ?, sort_order = ?, is_visible = ?, is_published = 1, updated_at = ?
       WHERE id = ?`
    );
    for (let i = 0; i < items.length; i++) {
      const m = items[i] as Record<string, unknown>;
      if (!m.id) continue;
      stmt.run(
        String(m.label ?? '').slice(0, 48),
        String(m.iconKey ?? 'nav_custom').slice(0, 60),
        String(m.targetTab ?? 'home').slice(0, 80),
        String(m.badgeText ?? '').slice(0, 16),
        String(m.requiredRole ?? 'all').slice(0, 30),
        i,
        m.isVisible !== false ? 1 : 0,
        now,
        String(m.id)
      );
    }
    logAdminAction(actor, 'STUDIO_MENUS_SAVED', 'studio_menu', null, `${items.length} menüpont frissítve`);
    res.json({ ok: true });
  });

  router.delete('/owner/studio/menus/:id', requireOwner, (req: AuthedRequest, res: Response) => {
    db.prepare('DELETE FROM studio_menus WHERE id = ?').run(String(req.params.id));
    res.json({ ok: true });
  });

  // ==================== MEDIA LIBRARY ====================
  router.post('/owner/studio/media', requireOwner, studioUpload.single('file'), (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    if (!req.file) {
      res.status(400).json({ error: 'Válassz ki egy képfájlt.' });
      return;
    }
    const fileUrl = `/uploads/studio/${req.file.filename}`;
    if (req.file.mimetype === 'image/svg+xml') {
      const raw = fs.readFileSync(req.file.path, 'utf8');
      const cleaned = sanitizeSvgMarkup(raw);
      if (!cleaned) {
        safeUnlinkUpload(fileUrl);
        res.status(400).json({ error: 'Érvénytelen SVG fájl.' });
        return;
      }
      fs.writeFileSync(req.file.path, cleaned, 'utf8');
    }

    const id = crypto.randomUUID();
    const title = typeof req.body.title === 'string' && req.body.title.trim() ? req.body.title.trim().slice(0, 80) : req.file.originalname.slice(0, 80);
    const category = typeof req.body.category === 'string' ? req.body.category.trim().slice(0, 40) : 'general';
    const now = new Date().toISOString();

    db.prepare(
      'INSERT INTO studio_media (id, title, category, file_url, mime_type, size_bytes, uploaded_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
    ).run(id, title, category, fileUrl, req.file.mimetype, req.file.size, actor.id, now);

    res.status(201).json({ id, title, category, fileUrl, mimeType: req.file.mimetype, sizeBytes: req.file.size, createdAt: now });
  });

  router.delete('/owner/studio/media/:id', requireOwner, (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const id = String(req.params.id);
    const item = db.prepare('SELECT file_url, title FROM studio_media WHERE id = ?').get(id) as
      | { file_url: string; title: string }
      | undefined;
    if (!item) {
      res.status(404).json({ error: 'A médiafájl nem található.' });
      return;
    }

    // Reference check before destructive delete
    const inIcons = db.prepare('SELECT icon_key FROM studio_icons WHERE image_url = ? LIMIT 1').get(item.file_url);
    const inElements = db
      .prepare('SELECT id FROM studio_elements WHERE draft_config_json LIKE ? OR published_config_json LIKE ? LIMIT 1')
      .get(`%${item.file_url}%`, `%${item.file_url}%`);
    const inPages = db
      .prepare('SELECT id FROM studio_pages WHERE blocks_draft_json LIKE ? OR blocks_published_json LIKE ? LIMIT 1')
      .get(`%${item.file_url}%`, `%${item.file_url}%`);

    if ((inIcons || inElements || inPages) && req.query.force !== '1') {
      res.status(409).json({
        error: 'Ez a médiafájl jelenleg használatban van egy ikonban, elemben vagy egyedi oldalon. Ha biztosan törlöd, küldd újra force=1 jelzővel.',
        inUse: true,
      });
      return;
    }

    safeUnlinkUpload(item.file_url);
    db.prepare('DELETE FROM studio_media WHERE id = ?').run(id);
    logAdminAction(actor, 'STUDIO_MEDIA_DELETED', 'studio_media', id, item.title);
    res.json({ ok: true });
  });

  // ==================== DRAFT THEME, LIVE PUBLISH & VERSION ROLLBACK ====================
  router.put('/owner/studio/theme', requireOwner, (req: AuthedRequest, res: Response) => {
    const theme = typeof req.body.theme === 'object' && req.body.theme ? req.body.theme : {};
    setSetting('studio_draft_theme_json', JSON.stringify(theme));
    if (req.body.publishNow === true) {
      setSetting('studio_published_theme_json', JSON.stringify(theme));
    }
    res.json({ ok: true, theme });
  });

  router.post('/owner/studio/publish', requireOwner, (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const note = typeof req.body.note === 'string' ? req.body.note.trim().slice(0, 160) : 'Stúdió változások publikálása';
    const now = new Date().toISOString();

    // Save pre-publish snapshot
    const snapshot = buildStudioSnapshot();
    const versionId = crypto.randomUUID();
    db.prepare(
      'INSERT INTO studio_versions (id, version_type, note, snapshot_json, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(versionId, 'publish', note, JSON.stringify(snapshot), actor.username, now);

    // Promote draft theme, pages, elements, icons, menus to live
    const draftTheme = getSetting('studio_draft_theme_json');
    if (draftTheme) {
      setSetting('studio_published_theme_json', draftTheme);
    }

    db.prepare(
      `UPDATE studio_pages
       SET blocks_published_json = blocks_draft_json, page_styles_published_json = page_styles_draft_json, is_published = 1, updated_at = ?`
    ).run(now);
    db.prepare(
      `UPDATE studio_elements
       SET published_config_json = draft_config_json, published_styles_json = draft_styles_json, is_published = 1, updated_at = ?`
    ).run(now);
    db.prepare(
      `UPDATE studio_icons
       SET published_style_json = draft_style_json, is_published = 1, updated_at = ?`
    ).run(now);
    db.prepare('UPDATE studio_menus SET is_published = 1, updated_at = ?').run(now);
    db.prepare(
      `UPDATE app_features_registry SET status = 'active', updated_at = ? WHERE is_builtin = 0 AND status = 'in_dev'`
    ).run(now);

    logAdminAction(actor, 'STUDIO_PUBLISHED', 'studio', versionId, note);
    res.json({ ok: true, versionId, publishedAt: now });
  });

  router.post('/owner/studio/rollback/:versionId', requireOwner, (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const versionId = String(req.params.versionId);
    const v = db.prepare('SELECT * FROM studio_versions WHERE id = ?').get(versionId) as
      | Record<string, unknown>
      | undefined;
    if (!v) {
      res.status(404).json({ error: 'A kiválasztott Stúdió verzió nem található.' });
      return;
    }

    const snap = safeParseJson<{
      pages?: Record<string, unknown>[];
      elements?: Record<string, unknown>[];
      icons?: Record<string, unknown>[];
      menus?: Record<string, unknown>[];
      themeDraft?: Record<string, unknown>;
      themePublished?: Record<string, unknown>;
    }>(v.snapshot_json, {});

    const now = new Date().toISOString();
    // Save safety backup of current state before rollback
    db.prepare(
      'INSERT INTO studio_versions (id, version_type, note, snapshot_json, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(crypto.randomUUID(), 'pre_rollback', `Automatikus mentés visszaállítás előtt`, JSON.stringify(buildStudioSnapshot()), actor.username, now);

    db.exec('BEGIN TRANSACTION;');
    try {
      if (Array.isArray(snap.pages)) {
        db.prepare('DELETE FROM studio_pages').run();
        const insP = db.prepare(
          `INSERT INTO studio_pages (id, slug, title, subtitle, template_key, layout_mode, background_style, icon_key, is_visible_in_menu, required_role, blocks_draft_json, blocks_published_json, page_styles_draft_json, page_styles_published_json, is_published, created_by, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        );
        for (const p of snap.pages) {
          insP.run(
            String(p.id), String(p.slug), String(p.title), String(p.subtitle ?? ''),
            String(p.template_key ?? 'blank'), String(p.layout_mode ?? 'stack'), String(p.background_style ?? 'winter_frost'),
            String(p.icon_key ?? 'nav_custom'), Number(p.is_visible_in_menu ?? 1), String(p.required_role ?? 'all'),
            String(p.blocks_draft_json ?? '[]'), String(p.blocks_published_json ?? '[]'),
            String(p.page_styles_draft_json ?? '{}'), String(p.page_styles_published_json ?? '{}'),
            Number(p.is_published ?? 0), String(p.created_by ?? actor.id), String(p.created_at ?? now), now
          );
        }
      }
      if (Array.isArray(snap.elements)) {
        db.prepare('DELETE FROM studio_elements').run();
        const insE = db.prepare(
          `INSERT INTO studio_elements (id, page_key, region, element_type, label, sort_order, is_visible, draft_config_json, published_config_json, draft_styles_json, published_styles_json, is_published, updated_by, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        );
        for (const e of snap.elements) {
          insE.run(
            String(e.id), String(e.page_key), String(e.region ?? 'main'), String(e.element_type),
            String(e.label ?? ''), Number(e.sort_order ?? 0), Number(e.is_visible ?? 1),
            String(e.draft_config_json ?? '{}'), e.published_config_json ? String(e.published_config_json) : null,
            String(e.draft_styles_json ?? '{}'), e.published_styles_json ? String(e.published_styles_json) : null,
            Number(e.is_published ?? 0), actor.id, String(e.created_at ?? now), now
          );
        }
      }
      if (Array.isArray(snap.icons)) {
        db.prepare('DELETE FROM studio_icons').run();
        const insI = db.prepare(
          `INSERT INTO studio_icons (icon_key, category, label, source_type, svg_markup, image_url, draft_style_json, published_style_json, previous_backup_json, is_published, updated_by, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        );
        for (const ic of snap.icons) {
          insI.run(
            String(ic.icon_key), String(ic.category), String(ic.label), String(ic.source_type ?? 'builtin'),
            String(ic.svg_markup ?? ''), String(ic.image_url ?? ''), String(ic.draft_style_json ?? '{}'),
            String(ic.published_style_json ?? '{}'), String(ic.previous_backup_json ?? '{}'),
            Number(ic.is_published ?? 1), actor.id, now
          );
        }
      }
      if (snap.themeDraft) setSetting('studio_draft_theme_json', JSON.stringify(snap.themeDraft));
      if (snap.themePublished) setSetting('studio_published_theme_json', JSON.stringify(snap.themePublished));
      db.exec('COMMIT;');
    } catch (err) {
      db.exec('ROLLBACK;');
      res.status(500).json({ error: err instanceof Error ? err.message : 'Visszaállítási hiba.' });
      return;
    }

    logAdminAction(actor, 'STUDIO_ROLLBACK', 'studio', versionId, `Verzió visszaállítva (${String(v.note)})`);
    res.json({ ok: true });
  });

  // Unused unused import guard
  void path.basename;

  return router;
}

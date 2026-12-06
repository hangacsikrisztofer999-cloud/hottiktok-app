import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { v2 as cloudinary } from 'cloudinary';
import { uploadsRoot } from './db.ts';

const cloudName = process.env.CLOUDINARY_CLOUD_NAME?.trim();
const apiKey = process.env.CLOUDINARY_API_KEY?.trim();
const apiSecret = process.env.CLOUDINARY_API_SECRET?.trim();

export const isCloudStorageEnabled = Boolean(cloudName && apiKey && apiSecret);

if (isCloudStorageEnabled) {
  cloudinary.config({ cloud_name: cloudName, api_key: apiKey, api_secret: apiSecret, secure: true });
}

export type UploadFolder =
  | 'avatars'
  | 'covers'
  | 'videos'
  | 'thumbnails'
  | 'chat'
  | 'community'
  | 'podcasts'
  | 'voice-rooms'
  | 'studio'
  | 'stickers';

const folderMap: Record<UploadFolder, string> = {
  avatars: 'avatars',
  covers: 'covers',
  videos: 'videos',
  thumbnails: 'thumbnails',
  chat: 'chat',
  community: 'community',
  podcasts: 'podcasts',
  'voice-rooms': 'voice-rooms',
  studio: 'studio',
  stickers: 'stickers',
};

function extFromNameOrMime(originalName: string, mimetype: string): string {
  const m = originalName.match(/\.[a-zA-Z0-9]+$/);
  if (m) return m[0].toLowerCase();
  // fallback by mime
  const map: Record<string, string> = {
    'image/jpeg': '.jpg',
    'image/png': '.png',
    'image/webp': '.webp',
    'image/gif': '.gif',
    'video/mp4': '.mp4',
    'video/webm': '.webm',
    'video/quicktime': '.mov',
    'video/ogg': '.ogv',
    'audio/webm': '.webm',
    'audio/ogg': '.ogg',
    'audio/mpeg': '.mp3',
  };
  return map[mimetype] || '';
}

/**
 * Stores a file buffer either in Cloudinary (when env vars are set) or on local disk.
 * Returns the public URL to access the file.
 */
export async function uploadFile(
  buffer: Buffer,
  folder: UploadFolder,
  originalName = '',
  mimetype = ''
): Promise<string> {
  const ext = extFromNameOrMime(originalName, mimetype);
  const baseName = crypto.randomUUID();
  const filename = `${baseName}${ext}`;

  if (isCloudStorageEnabled) {
    const publicId = `hotiktok/${folderMap[folder]}/${baseName}`;
    const resourceType = mimetype.startsWith('video/') ? 'video' : mimetype.startsWith('audio/') ? 'video' : 'image';
    const result: any = await new Promise((resolve, reject) => {
      const stream = cloudinary.uploader.upload_stream(
        { folder: `hotiktok/${folderMap[folder]}`, public_id: baseName, resource_type: resourceType, overwrite: false },
        (err, res) => (err ? reject(err) : resolve(res))
      );
      stream.end(buffer);
    });
    return result.secure_url as string;
  }

  // local disk fallback
  const dir = path.join(uploadsRoot, folderMap[folder]);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  const fullPath = path.join(dir, filename);
  fs.writeFileSync(fullPath, buffer);
  return `/uploads/${folderMap[folder]}/${filename}`;
}

/**
 * Deletes a previously uploaded file (cloud or local).
 */
export async function deleteUpload(publicUrl: string): Promise<void> {
  if (!publicUrl) return;
  if (isCloudStorageEnabled && /cloudinary\.com/.test(publicUrl)) {
    try {
      // extract public_id from url: .../hotiktok/<folder>/<id>.<ext>
      const m = publicUrl.match(/\/hotiktok\/([^?#]+?)(?:\.[a-zA-Z0-9]+)?(?:[?#].*)?$/);
      if (m) {
        const publicId = `hotiktok/${m[1]}`;
        const resourceType = /\.(mp4|webm|mov|ogv|mp3|ogg|webm)$/i.test(publicUrl) ? 'video' : 'image';
        await cloudinary.uploader.destroy(publicId, { resource_type: resourceType });
      }
    } catch {
      // ignore
    }
    return;
  }
  if (publicUrl.startsWith('/uploads/')) {
    const relPath = publicUrl.replace(/^\/uploads\//, '');
    const resolved = path.resolve(uploadsRoot, relPath);
    if (resolved.startsWith(uploadsRoot + path.sep)) {
      try {
        if (fs.existsSync(resolved)) fs.unlinkSync(resolved);
      } catch {
        // ignore
      }
    }
  }
}

// synchronous helper for places that cannot await (best-effort local delete only)
export function deleteUploadSync(publicUrl: string): void {
  if (!publicUrl || !publicUrl.startsWith('/uploads/')) return;
  const relPath = publicUrl.replace(/^\/uploads\//, '');
  const resolved = path.resolve(uploadsRoot, relPath);
  if (resolved.startsWith(uploadsRoot + path.sep)) {
    try {
      if (fs.existsSync(resolved)) fs.unlinkSync(resolved);
    } catch {
      // ignore
    }
  }
}

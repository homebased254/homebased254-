/**
 * MEDIA STORAGE ENGINE
 * Efficient, serverless-friendly storage pipeline backed by Neon PostgreSQL `media_files`,
 * in-memory runtime cache, and base64 Data URL fallback.
 */

import { neon } from '@neondatabase/serverless';
import { cloudStore } from './cloudStore.ts';

export interface UploadResult {
  success: boolean;
  url: string;
  provider: 'neon_media' | 'local_state' | 'data_cdn';
  filename: string;
  sizeBytes: number;
  mimeType: string;
  publicId?: string;
  error?: string;
}

// In-memory runtime cache for media stream acceleration
const memoryMediaCache = new Map<string, { buffer: Buffer; mimeType: string; filename: string }>();

function getNeonUrl(): string | null {
  const url = process.env.DATABASE_URL || process.env.POSTGRES_URL || process.env.NEON_DATABASE_URL;
  if (url && typeof url === 'string' && (url.startsWith('postgres://') || url.startsWith('postgresql://'))) {
    return url;
  }
  return null;
}

export async function getCachedMediaFile(
  fileId: string
): Promise<{ buffer: Buffer; mimeType: string; filename: string } | null> {
  // 1. Check in-memory fast cache
  const inMem = memoryMediaCache.get(fileId);
  if (inMem) return inMem;

  // 2. Check persistent mediaAssets in state
  const cloudState = cloudStore.getCachedState();
  if (cloudState?.mediaAssets && cloudState.mediaAssets[fileId]) {
    const asset = cloudState.mediaAssets[fileId];
    const buffer = Buffer.from(asset.bufferBase64, 'base64');
    memoryMediaCache.set(fileId, {
      buffer,
      mimeType: asset.mimeType,
      filename: asset.filename
    });
    return { buffer, mimeType: asset.mimeType, filename: asset.filename };
  }

  // 3. Query Neon PostgreSQL `media_files` table (stores existing & incoming technician/site photos)
  const neonUrl = getNeonUrl();
  if (neonUrl) {
    try {
      const sql = neon(neonUrl);
      const rows = await sql`
        SELECT file_name, mime_type, data_bytes
        FROM media_files
        WHERE id = ${fileId}
        LIMIT 1
      `;
      if (Array.isArray(rows) && rows.length > 0 && rows[0].data_bytes) {
        const rawBytes = rows[0].data_bytes;
        const buffer = Buffer.isBuffer(rawBytes)
          ? rawBytes
          : rawBytes instanceof Uint8Array
            ? Buffer.from(rawBytes)
            : typeof rawBytes === 'string' && rawBytes.startsWith('\\x')
              ? Buffer.from(rawBytes.slice(2), 'hex')
              : Buffer.from(String(rawBytes), 'base64');
        const mimeType = String(rows[0].mime_type || 'application/octet-stream');
        const filename = String(rows[0].file_name || fileId);
        const result = { buffer, mimeType, filename };
        memoryMediaCache.set(fileId, result);
        return result;
      }
    } catch (err: any) {
      console.warn('Neon media_files lookup notice:', err?.message || err);
    }
  }

  return null;
}

/**
 * Uploads media (photos / videos) to storage, persisting binary into Neon `media_files` when available.
 */
export async function uploadMediaToCloudStorage(
  dataUrl: string,
  filename?: string,
  category?: string
): Promise<UploadResult> {
  const matches = dataUrl.match(/^data:([A-Za-z0-9-+\/]+);base64,(.+)$/);
  if (!matches || matches.length !== 3) {
    throw new Error('Invalid base64 Data URL format');
  }

  const mimeType = matches[1];
  const base64Data = matches[2];
  const buffer = Buffer.from(base64Data, 'base64');

  let ext = 'jpg';
  if (mimeType.includes('png')) ext = 'png';
  else if (mimeType.includes('webp')) ext = 'webp';
  else if (mimeType.includes('mp4')) ext = 'mp4';
  else if (mimeType.includes('webm')) ext = 'webm';
  else if (mimeType.includes('gif')) ext = 'gif';

  const cleanName = (filename || category || 'media').replace(/[^a-zA-Z0-9_-]/g, '_').toLowerCase();
  const fileId = `med_${Date.now()}_${cleanName}.${ext}`;
  const finalFileName = `${cleanName}.${ext}`;

  // Cache in memory for instant high-speed streaming
  memoryMediaCache.set(fileId, {
    buffer,
    mimeType,
    filename: finalFileName
  });

  // Persist to Neon `media_files` table when DATABASE_URL is connected
  let savedToNeon = false;
  const neonUrl = getNeonUrl();
  if (neonUrl) {
    try {
      const sql = neon(neonUrl);
      await sql`
        INSERT INTO media_files (id, file_name, mime_type, file_size_bytes, data_bytes, uploaded_by, user_role, metadata)
        VALUES (${fileId}, ${finalFileName}, ${mimeType}, ${buffer.length}, ${buffer}, ${category || 'upload'}, 'user', ${JSON.stringify({ category: category || 'general' })}::jsonb)
        ON CONFLICT (id) DO NOTHING
      `;
      savedToNeon = true;
    } catch (err: any) {
      console.warn('Neon media_files insert notice:', err?.message || err);
    }
  }

  if (!savedToNeon) {
    const cloudState = cloudStore.getCachedState();
    if (cloudState) {
      if (!cloudState.mediaAssets) cloudState.mediaAssets = {};
      cloudState.mediaAssets[fileId] = {
        bufferBase64: base64Data,
        mimeType,
        filename: finalFileName,
        createdAt: Date.now()
      };
      cloudStore.saveState(cloudState).catch(() => {});
    }
  }

  const isDataUrlPreferred = !savedToNeon && buffer.length <= 1500000;
  const publicUrl = isDataUrlPreferred ? dataUrl : `/api/media/file/${fileId}`;

  return {
    success: true,
    url: publicUrl,
    provider: savedToNeon ? 'neon_media' : (isDataUrlPreferred ? 'data_cdn' : 'local_state'),
    filename: finalFileName,
    sizeBytes: buffer.length,
    mimeType,
    publicId: fileId
  };
}

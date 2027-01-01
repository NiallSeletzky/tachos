#!/usr/bin/env node
// Zero-dependency Node 22 encrypted VPS backup uploader for Google Drive.
// Target default folder: 02_PRIVATE_VAULTS/05_Encrypted_VPS_Backups (1WQajnPcgSQUpDyUJiNwkzOOvrD-bJGln).
//
// HARD SECURITY INVARIANT:
//   - Refuses to upload any file that is NOT explicitly encrypted (.enc, .age, or .gpg).
//   - Never prints private keys, access tokens, or backup passphrases.

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const DEFAULT_BACKUP_DRIVE_FOLDER_ID = '1WQajnPcgSQUpDyUJiNwkzOOvrD-bJGln';
const GOOGLE_OAUTH_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const GOOGLE_DRIVE_UPLOAD_URL = 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,size,createdTime';
const GOOGLE_DRIVE_FILES_URL = 'https://www.googleapis.com/drive/v3/files';
const ENCRYPTED_EXT_RE = /\.(enc|age|gpg)$/i;

function base64Url(input) {
  return Buffer.from(input)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

export function isEncryptedBackupFile(filePath = '') {
  const base = path.basename(String(filePath || '').trim());
  return Boolean(base) && ENCRYPTED_EXT_RE.test(base);
}

export function buildServiceAccountJwt(saCredentials, { nowSec = Math.floor(Date.now() / 1000) } = {}) {
  if (!saCredentials?.client_email || !saCredentials?.private_key) {
    throw new Error('Invalid Google Service Account JSON (missing client_email or private_key).');
  }
  const header = base64Url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const payload = base64Url(
    JSON.stringify({
      iss: saCredentials.client_email,
      scope: 'https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/drive',
      aud: saCredentials.token_uri || GOOGLE_OAUTH_TOKEN_URL,
      iat: nowSec,
      exp: nowSec + 3600
    })
  );
  const signingInput = `${header}.${payload}`;
  const signature = crypto.sign('RSA-SHA256', Buffer.from(signingInput), saCredentials.private_key);
  return `${signingInput}.${base64Url(signature)}`;
}

async function mintAccessToken({ saCredentials = null, oauthCredentials = null } = {}, fetchImpl = globalThis.fetch) {
  if (oauthCredentials?.clientId && oauthCredentials?.clientSecret && oauthCredentials?.refreshToken) {
    const res = await fetchImpl(GOOGLE_OAUTH_TOKEN_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: oauthCredentials.clientId,
        client_secret: oauthCredentials.clientSecret,
        refresh_token: oauthCredentials.refreshToken,
        grant_type: 'refresh_token'
      }).toString()
    });
    const data = await res.json();
    if (!res.ok || !data?.access_token) {
      throw new Error(`Google OAuth refresh failed (HTTP ${res.status}): ${data?.error_description || data?.error || 'unknown error'}`);
    }
    return data.access_token;
  }

  const assertion = buildServiceAccountJwt(saCredentials);
  const res = await fetchImpl(saCredentials.token_uri || GOOGLE_OAUTH_TOKEN_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion
    }).toString()
  });
  const data = await res.json();
  if (!res.ok || !data?.access_token) {
    throw new Error(`Google OAuth token exchange failed (HTTP ${res.status}): ${data?.error_description || data?.error || 'unknown error'}`);
  }
  return data.access_token;
}

export async function uploadEncryptedBackup({
  filePath,
  folderId = DEFAULT_BACKUP_DRIVE_FOLDER_ID,
  saCredentials = null,
  oauthCredentials = null,
  fetchImpl = globalThis.fetch,
  retentionDays = 14
} = {}) {
  const cleanPath = String(filePath || '').trim();
  if (!isEncryptedBackupFile(cleanPath)) {
    throw new Error(
      `Refusing to upload unencrypted backup "${path.basename(cleanPath)}". File must end with .enc, .age, or .gpg.`
    );
  }
  if (!fs.existsSync(cleanPath)) {
    throw new Error(`Encrypted backup file not found: ${cleanPath}`);
  }
  const cleanFolder = String(folderId || DEFAULT_BACKUP_DRIVE_FOLDER_ID).trim();
  if (!/^[A-Za-z0-9_-]{10,120}$/.test(cleanFolder)) {
    throw new Error('Invalid Google Drive backup folder ID.');
  }

  const accessToken = await mintAccessToken({ saCredentials, oauthCredentials }, fetchImpl);
  const filename = path.basename(cleanPath);
  const fileBytes = fs.readFileSync(cleanPath);
  const boundary = `tachos_backup_${crypto.randomBytes(12).toString('hex')}`;
  const metadata = JSON.stringify({
    name: filename,
    parents: [cleanFolder],
    mimeType: 'application/octet-stream'
  });

  const head = Buffer.from(
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadata}\r\n--${boundary}\r\nContent-Type: application/octet-stream\r\n\r\n`,
    'utf8'
  );
  const tail = Buffer.from(`\r\n--${boundary}--\r\n`, 'utf8');
  const body = Buffer.concat([head, fileBytes, tail]);

  const uploadRes = await fetchImpl(GOOGLE_DRIVE_UPLOAD_URL, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${accessToken}`,
      'content-type': `multipart/related; boundary=${boundary}`,
      'content-length': String(body.length)
    },
    body
  });
  const uploaded = await uploadRes.json();
  if (!uploadRes.ok || !uploaded?.id) {
    throw new Error(`Drive backup upload failed (HTTP ${uploadRes.status}): ${uploaded?.error?.message || 'unknown error'}`);
  }

  let pruned = 0;
  if (Number.isFinite(retentionDays) && retentionDays > 0) {
    const cutoffIso = new Date(Date.now() - retentionDays * 86400 * 1000).toISOString();
    const q = `'${cleanFolder}' in parents and trashed = false and createdTime < '${cutoffIso}'`;
    const listUrl = `${GOOGLE_DRIVE_FILES_URL}?q=${encodeURIComponent(q)}&fields=files(id,name,createdTime)&pageSize=50`;
    const listRes = await fetchImpl(listUrl, {
      headers: { authorization: `Bearer ${accessToken}` }
    });
    if (listRes.ok) {
      const listData = await listRes.json();
      for (const oldFile of listData?.files || []) {
        if (!isEncryptedBackupFile(oldFile.name)) continue;
        const delRes = await fetchImpl(`${GOOGLE_DRIVE_FILES_URL}/${encodeURIComponent(oldFile.id)}`, {
          method: 'DELETE',
          headers: { authorization: `Bearer ${accessToken}` }
        });
        if (delRes.ok) pruned += 1;
      }
    }
  }

  return {
    ok: true,
    id: uploaded.id,
    name: uploaded.name || filename,
    sizeBytes: fileBytes.length,
    folderId: cleanFolder,
    prunedOldBackups: pruned
  };
}

async function main() {
  const filePath = process.argv[2];
  const saFile = String(process.env.GOOGLE_DRIVE_SERVICE_ACCOUNT_FILE || '/srv/ai/env/gdrive-sa.json').trim();
  const folderId = String(process.env.BACKUP_DRIVE_FOLDER_ID || DEFAULT_BACKUP_DRIVE_FOLDER_ID).trim();
  const retentionDays = Number(process.env.BACKUP_RETENTION_DAYS || 14);
  const clientId = String(process.env.FLUX_DRIVE_BRIDGE_CLIENT_ID || process.env.GOOGLE_DRIVE_CLIENT_ID || '').trim();
  const clientSecret = String(process.env.FLUX_DRIVE_BRIDGE_CLIENT_SECRET || process.env.GOOGLE_DRIVE_CLIENT_SECRET || '').trim();
  const refreshToken = String(process.env.FLUX_DRIVE_BRIDGE_REFRESH_TOKEN || process.env.GOOGLE_DRIVE_REFRESH_TOKEN || '').trim();

  if (!filePath) {
    console.error('Usage: upload-backup-drive.mjs <encrypted-archive-path>');
    process.exit(2);
  }
  if (clientId && clientSecret && refreshToken) {
    const result = await uploadEncryptedBackup({
      filePath,
      folderId,
      oauthCredentials: { clientId, clientSecret, refreshToken },
      retentionDays
    });
    console.log(JSON.stringify(result));
    return;
  }
  if (!fs.existsSync(saFile)) {
    console.error(`No Flux–Drive Bridge OAuth credentials and no Service account JSON at ${saFile}; skipping off-box Drive upload.`);
    process.exit(0);
  }
  const saCredentials = JSON.parse(fs.readFileSync(saFile, 'utf8'));
  const result = await uploadEncryptedBackup({ filePath, folderId, saCredentials, retentionDays });
  console.log(JSON.stringify(result));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(`[ERROR] ${err.message}`);
    process.exit(1);
  });
}

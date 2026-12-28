import { pickReadableFilename, sanitizeDownloadFilename } from '../shared/downloadResolver';
import type { AgentAction } from '../shared/types';
import { isExtensionRuntime, resolveDownloadItems } from './bridge';

interface ExtendedDirectoryHandle extends FileSystemDirectoryHandle {
  queryPermission?: (descriptor: { mode: 'read' | 'readwrite' }) => Promise<'granted' | 'denied' | 'prompt'>;
  requestPermission?: (descriptor: { mode: 'read' | 'readwrite' }) => Promise<'granted' | 'denied' | 'prompt'>;
}

export interface DownloadSaveOptions {
  mode: 'directory' | 'save_as' | 'browser_default';
  directoryHandle?: FileSystemDirectoryHandle;
}

export interface DownloadProgressEvent {
  done: number;
  total: number;
  currentName: string;
}

export const MAX_BATCH_DOWNLOAD_ITEMS = 25;

const DB_NAME = 'prismside_local_fs_v1';
const STORE_NAME = 'handles';
const DIR_KEY = 'download_dir';

function openHandleDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE_NAME)) {
        req.result.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('IndexedDB 打开失败'));
  });
}

async function readSavedDirectoryHandle(): Promise<ExtendedDirectoryHandle | null> {
  let db: IDBDatabase | null = null;
  try {
    db = await openHandleDb();
    return await new Promise((resolve) => {
      const tx = db!.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(DIR_KEY);
      req.onsuccess = () => resolve((req.result as ExtendedDirectoryHandle) || null);
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  } finally {
    db?.close();
  }
}

async function writeSavedDirectoryHandle(handle: ExtendedDirectoryHandle | null): Promise<void> {
  const db = await openHandleDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      if (handle) {
        tx.objectStore(STORE_NAME).put(handle, DIR_KEY);
      } else {
        tx.objectStore(STORE_NAME).delete(DIR_KEY);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('保存文件夹句柄失败'));
    });
  } finally {
    db.close();
  }
}

export async function getSavedDownloadDirInfo(): Promise<{
  name: string;
  granted: boolean;
} | null> {
  const handle = await readSavedDirectoryHandle();
  if (!handle) return null;
  let granted = false;
  try {
    const perm = await handle.queryPermission?.({ mode: 'readwrite' });
    granted = perm === 'granted';
  } catch {
    granted = false;
  }
  return { name: handle.name, granted };
}

/**
 * Non-interactive check: returns the saved directory handle ONLY if readwrite permission is already granted.
 */
export async function getGrantedSavedDirectoryHandle(): Promise<FileSystemDirectoryHandle | null> {
  const handle = await readSavedDirectoryHandle();
  if (!handle) return null;
  try {
    const perm = await handle.queryPermission?.({ mode: 'readwrite' });
    return perm === 'granted' ? handle : null;
  } catch {
    return null;
  }
}

/**
 * Interactive authorization (must be invoked inside a user click gesture):
 * Grants write permission on the previously remembered directory handle.
 */
export async function authorizeSavedDirectory(): Promise<{
  ok: boolean;
  name?: string;
  handle?: FileSystemDirectoryHandle;
  error?: string;
}> {
  const handle = await readSavedDirectoryHandle();
  if (!handle) {
    return { ok: false, error: '尚未选择保存文件夹' };
  }
  try {
    let perm = await handle.queryPermission?.({ mode: 'readwrite' });
    if (perm !== 'granted' && handle.requestPermission) {
      perm = await handle.requestPermission({ mode: 'readwrite' });
    }
    if (perm === 'granted') {
      return { ok: true, name: handle.name, handle };
    }
    return { ok: false, error: `未授予写入「${handle.name}」的权限，请重新选择文件夹` };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : `无法访问文件夹「${handle.name}」，请重新选择`,
    };
  }
}

/**
 * Must be triggered directly by a user click. Starts picker in Desktop so user can pick e.g. `桌面\课件`.
 */
export async function pickLocalDownloadDirectory(): Promise<{
  ok: boolean;
  name?: string;
  handle?: FileSystemDirectoryHandle;
  cancelled?: boolean;
  error?: string;
}> {
  const picker = (
    window as unknown as {
      showDirectoryPicker?: (opts?: {
        id?: string;
        mode?: 'read' | 'readwrite';
        startIn?: string;
      }) => Promise<ExtendedDirectoryHandle>;
    }
  ).showDirectoryPicker;

  if (typeof picker !== 'function') {
    return { ok: false, error: '当前浏览器环境不支持本地文件夹选择器' };
  }

  try {
    const handle = await picker({
      id: 'prismside-downloads',
      mode: 'readwrite',
      startIn: 'desktop',
    });
    await writeSavedDirectoryHandle(handle);
    return { ok: true, name: handle.name, handle };
  } catch (err) {
    const e = err as { name?: string; message?: string };
    if (e?.name === 'AbortError') {
      return {
        ok: false,
        cancelled: true,
        error:
          '未选择文件夹（若刚点选了裸「桌面」根目录被浏览器拦截，请在桌面新建一个文件夹如「桌面\\课件」再选中，单文件也可直接点「另存为…」存到桌面）',
      };
    }
    if (e?.name === 'SecurityError') {
      return {
        ok: false,
        error:
          '浏览器安全策略不允许批量写入裸「桌面」根目录，请在桌面新建子文件夹（如「课件」）再选；单个文件可直接点「另存为…」存到桌面',
      };
    }
    return { ok: false, error: e?.message || '选择文件夹失败' };
  }
}

export async function clearLocalDownloadDirectory(): Promise<void> {
  await writeSavedDirectoryHandle(null);
}

/**
 * Summarizes a `download_file` action for the inline Download Destination Card.
 */
export function summarizeDownloadAction(action: AgentAction): {
  count: number;
  previewNames: string[];
  subfolder?: string;
} {
  const rawItems: Array<{ url: string; filename?: string }> = [];
  if (Array.isArray(action.items) && action.items.length > 0) {
    for (const it of action.items) {
      if (it?.url?.trim()) rawItems.push({ url: it.url.trim(), filename: it.filename?.trim() });
    }
  } else {
    const urls = [
      ...(Array.isArray(action.urls) ? action.urls : []),
      ...(action.url ? [action.url] : []),
    ]
      .map((u) => u.trim())
      .filter(Boolean);
    for (let i = 0; i < urls.length; i++) {
      rawItems.push({
        url: urls[i],
        filename: urls.length === 1 ? action.filename?.trim() : undefined,
      });
    }
  }

  const previewNames = rawItems.slice(0, 3).map((item, idx) => {
    if (item.filename) return sanitizeDownloadFilename(item.filename, `文件 ${idx + 1}`);
    try {
      const u = new URL(item.url);
      const last = decodeURIComponent(u.pathname.split('/').filter(Boolean).pop() || '');
      if (last && !/^(view|download|index)\.(php|aspx?|jsp)$/i.test(last)) {
        return last.slice(0, 48);
      }
      return `${u.hostname} 资源 #${idx + 1}`;
    } catch {
      return `文件 #${idx + 1}`;
    }
  });

  return {
    count: rawItems.length,
    previewNames,
    subfolder: action.subfolder?.trim() || undefined,
  };
}

function sanitizeSubfolderSegment(raw?: string): string {
  if (!raw) return '';
  return sanitizeDownloadFilename(raw.replace(/\./g, ''), '', 64).trim();
}

async function resolveUniqueFileHandle(
  dir: FileSystemDirectoryHandle,
  filename: string,
): Promise<{ handle: FileSystemFileHandle; finalName: string }> {
  const dot = filename.lastIndexOf('.');
  const stem = dot > 0 ? filename.slice(0, dot) : filename;
  const ext = dot > 0 ? filename.slice(dot) : '';

  for (let i = 0; i < 50; i++) {
    const candidate = i === 0 ? filename : sanitizeDownloadFilename(`${stem} (${i})${ext}`, filename);
    try {
      await dir.getFileHandle(candidate, { create: false });
      // File already exists, try next numbered suffix
    } catch (err) {
      const errName = (err as { name?: string })?.name;
      if (errName && errName !== 'NotFoundError') {
        throw err;
      }
      const handle = await dir.getFileHandle(candidate, { create: true });
      return { handle, finalName: candidate };
    }
  }
  const fallback = sanitizeDownloadFilename(`${stem}_${Date.now().toString(36)}${ext}`, filename);
  const handle = await dir.getFileHandle(fallback, { create: true });
  return { handle, finalName: fallback };
}

function waitForChromeDownloadResult(
  dlId: number,
  fallbackLocation: string,
  timeoutMs: number,
  blobUrlToRevoke?: string,
): Promise<{ ok: boolean; location: string; cancelled?: boolean; error?: string }> {
  return new Promise((resolve) => {
    let settled = false;
    const revokeLater = () => {
      if (blobUrlToRevoke) {
        window.setTimeout(() => URL.revokeObjectURL(blobUrlToRevoke), 3000);
      }
    };
    const finish = (
      res: { ok: boolean; location: string; cancelled?: boolean; error?: string },
      keepListenerForBlob = false,
    ) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      if (!keepListenerForBlob) {
        chrome.downloads.onChanged?.removeListener(onChanged);
        revokeLater();
      }
      resolve(res);
    };

    const inspectAndFinish = (state: string, errorCode?: string) => {
      if (state === 'complete') {
        chrome.downloads
          .search({ id: dlId })
          .then((items) => {
            const realPath = items?.[0]?.filename?.trim();
            finish({ ok: true, location: realPath || fallbackLocation });
          })
          .catch(() => finish({ ok: true, location: fallbackLocation }));
        return;
      }
      if (state === 'interrupted') {
        const isCancel = /cancel/i.test(errorCode || '');
        finish({
          ok: false,
          location: fallbackLocation,
          cancelled: isCancel,
          error: isCancel ? '用户取消了保存' : `下载中断（${errorCode || '未知原因'}）`,
        });
      }
    };

    const onChanged = (delta: chrome.downloads.DownloadDelta) => {
      if (delta.id !== dlId) return;
      const nextState = delta.state?.current;
      if (nextState === 'complete' || nextState === 'interrupted') {
        if (settled) {
          chrome.downloads.onChanged?.removeListener(onChanged);
          revokeLater();
          return;
        }
        inspectAndFinish(nextState, delta.error?.current);
      }
    };

    const timer = window.setTimeout(() => {
      chrome.downloads
        .search({ id: dlId })
        .then((items) => {
          const item = items?.[0];
          if (item?.state === 'complete') {
            finish({ ok: true, location: item.filename || fallbackLocation });
          } else if (item?.state === 'interrupted') {
            inspectAndFinish('interrupted', item.error);
          } else {
            // Still in progress (e.g. user left Save As dialog open): keep blobUrl alive until onChanged fires!
            finish(
              {
                ok: false,
                location: fallbackLocation,
                error: '等待保存超时（若另存为窗口仍打开，保存仍可继续完成）',
              },
              Boolean(blobUrlToRevoke),
            );
          }
        })
        .catch(() =>
          finish({ ok: false, location: fallbackLocation, error: '无法确认浏览器下载最终状态' }),
        );
    }, timeoutMs);

    chrome.downloads.onChanged?.addListener(onChanged);

    // Handle ultra-fast blob downloads that already completed before listener attached
    chrome.downloads
      .search({ id: dlId })
      .then((items) => {
        const item = items?.[0];
        if (item && (item.state === 'complete' || item.state === 'interrupted')) {
          inspectAndFinish(item.state, item.error);
        }
      })
      .catch(() => {});
  });
}

async function triggerBlobBrowserDownload(
  blob: Blob,
  filename: string,
  subfolder: string | undefined,
  saveAs: boolean,
): Promise<{ ok: boolean; location: string; cancelled?: boolean; error?: string }> {
  const cleanName = sanitizeDownloadFilename(filename, 'download.pdf');
  const cleanSub = !saveAs ? sanitizeSubfolderSegment(subfolder) : '';
  const relativePath = cleanSub ? `${cleanSub}/${cleanName}` : cleanName;
  const blobUrl = URL.createObjectURL(blob);

  // Using blob: URL completely bypasses IDM Integration Module (IDM only hooks http/https URLs!)
  if (isExtensionRuntime() && chrome.downloads?.download) {
    try {
      const dlId = await chrome.downloads.download({
        url: blobUrl,
        filename: relativePath,
        conflictAction: 'uniquify',
        saveAs,
      });
      const fallbackLoc = saveAs ? `自选位置/${cleanName}` : `浏览器默认下载/${relativePath}`;
      return await waitForChromeDownloadResult(
        dlId,
        fallbackLoc,
        saveAs ? 300_000 : 30_000,
        blobUrl,
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (saveAs && /cancel/i.test(msg)) {
        URL.revokeObjectURL(blobUrl);
        return { ok: false, location: cleanName, cancelled: true, error: '用户取消了另存为' };
      }
      if (saveAs) {
        URL.revokeObjectURL(blobUrl);
        return { ok: false, location: cleanName, error: msg };
      }
      // For silent default mode, fall through to anchor download
    }
  }

  // Anchor fallback (also 100% bypasses IDM)
  try {
    const a = document.createElement('a');
    a.href = blobUrl;
    a.download = cleanName;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(blobUrl), 60_000);
    return { ok: true, location: `浏览器默认下载/${cleanName}` };
  } catch (err) {
    URL.revokeObjectURL(blobUrl);
    return { ok: false, location: cleanName, error: err instanceof Error ? err.message : String(err) };
  }
}

async function saveBlobWithOptions(
  blob: Blob,
  filename: string,
  subfolder: string | undefined,
  saveOpts?: DownloadSaveOptions,
): Promise<{
  ok: boolean;
  method: 'directory' | 'save_as' | 'browser_blob';
  location: string;
  fallbackNote?: string;
  error?: string;
}> {
  const cleanName = sanitizeDownloadFilename(filename, 'download.pdf');
  const mode = saveOpts?.mode || 'directory';

  if (mode === 'save_as') {
    const res = await triggerBlobBrowserDownload(blob, cleanName, undefined, true);
    return { ...res, method: 'save_as' };
  }

  let dirFailureReason = '';
  if (mode === 'directory') {
    const targetRoot = saveOpts?.directoryHandle || (await getGrantedSavedDirectoryHandle());
    if (targetRoot) {
      let writable: FileSystemWritableFileStream | null = null;
      try {
        let targetDir: FileSystemDirectoryHandle = targetRoot;
        const cleanSub = sanitizeSubfolderSegment(subfolder);
        const shouldNestSub =
          Boolean(cleanSub) && targetRoot.name.trim().toLowerCase() !== cleanSub.trim().toLowerCase();
        if (shouldNestSub) {
          targetDir = await targetRoot.getDirectoryHandle(cleanSub, { create: true });
        }
        const { handle, finalName } = await resolveUniqueFileHandle(targetDir, cleanName);
        writable = await handle.createWritable();
        await writable.write(blob);
        await writable.close();
        writable = null;
        const loc = shouldNestSub ? `${targetRoot.name}/${cleanSub}/${finalName}` : `${targetRoot.name}/${finalName}`;
        return { ok: true, method: 'directory', location: loc };
      } catch (err) {
        if (writable) {
          await writable.abort().catch(() => {});
        }
        dirFailureReason = err instanceof Error ? err.message : String(err);
      }
    } else {
      dirFailureReason = '未获得目录写入权限';
    }
  }

  const browserRes = await triggerBlobBrowserDownload(blob, cleanName, subfolder, false);
  return {
    ...browserRes,
    method: 'browser_blob',
    fallbackNote: dirFailureReason ? `直存目录失败(${dirFailureReason})，已改存 Edge 默认下载` : undefined,
  };
}

async function isHtmlPayload(blob: Blob, contentType: string, filenameHint?: string): Promise<boolean> {
  if (/\.html?$/i.test(filenameHint || '')) return false;
  if (contentType.includes('text/html') || contentType.includes('application/xhtml')) return true;
  if (!contentType || contentType.includes('text/plain') || contentType.includes('octet-stream')) {
    try {
      const head = await blob.slice(0, 512).text();
      if (/^\s*(?:<!doctype\s+html|<html\b)/i.test(head)) return true;
    } catch {
      // ignore sniff failure
    }
  }
  return false;
}

/**
 * Executes `download_file` in Side Panel so we can:
 * 1) Resolve Moodle/LMS wrapper pages into real PDF/file URLs via background worker;
 * 2) Fetch file bytes in-memory with logged-in cookies and save via:
 *    - user's chosen local directory (`FileSystemDirectoryHandle`),
 *    - native Windows "Save As" dialog (`saveAs: true` on `blob:` URL — works directly on bare Desktop!), or
 *    - silent Edge `blob:` default download —
 *    completely bypassing IDM hijacking and assigning clean human-readable filenames!
 */
export async function executeIdmFreeDownloadAction(
  action: AgentAction,
  focusedTabId?: number,
  saveOpts?: DownloadSaveOptions,
  runtimeOpts?: {
    signal?: AbortSignal;
    onProgress?: (info: DownloadProgressEvent) => void;
  },
): Promise<{ ok: boolean; result: string; focusedTabId?: number }> {
  const targetTabId = action.tabId ?? focusedTabId;
  const rawItems: Array<{ url: string; filename?: string }> = [];

  if (Array.isArray(action.items) && action.items.length > 0) {
    for (const it of action.items) {
      if (it?.url?.trim()) rawItems.push({ url: it.url.trim(), filename: it.filename?.trim() });
    }
  } else {
    const urls = [
      ...(Array.isArray(action.urls) ? action.urls : []),
      ...(action.url ? [action.url] : []),
    ]
      .map((u) => u.trim())
      .filter(Boolean);
    for (let i = 0; i < urls.length; i++) {
      rawItems.push({
        url: urls[i],
        filename: urls.length === 1 ? action.filename?.trim() : undefined,
      });
    }
  }

  if (rawItems.length === 0) {
    return { ok: false, result: '缺少要下载的文件链接（url / urls / items）', focusedTabId: targetTabId };
  }

  const truncatedCount = Math.max(0, rawItems.length - MAX_BATCH_DOWNLOAD_ITEMS);
  const batchItems = rawItems.slice(0, MAX_BATCH_DOWNLOAD_ITEMS);

  if (!isExtensionRuntime()) {
    const modeLabel =
      saveOpts?.mode === 'save_as'
        ? '另存为'
        : saveOpts?.mode === 'directory' && saveOpts.directoryHandle
          ? `直存「${saveOpts.directoryHandle.name}」`
          : '默认目录静默下载';
    return {
      ok: true,
      result: `[预览模拟] 已完成 ${batchItems.length} 个文件下载（${modeLabel}）${truncatedCount > 0 ? `（另有 ${truncatedCount} 个超出单次 25 个上限）` : ''}`,
      focusedTabId: targetTabId,
    };
  }

  const signal = runtimeOpts?.signal;
  runtimeOpts?.onProgress?.({ done: 0, total: batchItems.length, currentName: '正在解析真实文件链接…' });
  const resolvedList = await resolveDownloadItems(batchItems, targetTabId);

  const succeeded: string[] = [];
  const failed: string[] = [];
  let usedDirectUrlFallback = false;
  let abortedMidway = false;
  const MAX_IN_MEMORY_BYTES = 120 * 1024 * 1024;

  for (let i = 0; i < resolvedList.length; i++) {
    if (signal?.aborted) {
      abortedMidway = true;
      break;
    }
    const item = resolvedList[i];
    const progressLabel = item.filename || item.wrapperTitle || item.originalUrl.slice(0, 40);
    runtimeOpts?.onProgress?.({ done: i, total: resolvedList.length, currentName: progressLabel });

    if (!item.ok || !item.downloadUrl) {
      failed.push(`${item.filename || item.originalUrl}（${item.error || '解析直链失败'}）`);
      continue;
    }

    try {
      const resp = await fetch(item.downloadUrl, {
        method: 'GET',
        credentials: 'include',
        redirect: 'follow',
        signal,
      });
      if (!resp.ok) {
        await resp.body?.cancel().catch(() => {});
        throw new Error(`HTTP ${resp.status}`);
      }
      const finalUrl = resp.url || item.downloadUrl;
      if (/\/login\/index\.php|\/cas\/login|\/sso\/login/i.test(finalUrl) && !/login/i.test(item.downloadUrl)) {
        await resp.body?.cancel().catch(() => {});
        throw new Error('下载跳转到了登录页（请刷新原网页确认登录状态）');
      }

      const contentLen = Number(resp.headers.get('content-length') || 0);
      if (contentLen > MAX_IN_MEMORY_BYTES) {
        // Huge file: cancel in-memory fetch body immediately and hand off to browser native download
        await resp.body?.cancel().catch(() => {});
        usedDirectUrlFallback = true;
        const fallbackName = pickReadableFilename({
          explicitName: item.filename,
          contentDisposition: resp.headers.get('content-disposition'),
          wrapperTitle: item.wrapperTitle,
          url: finalUrl,
          contentType: resp.headers.get('content-type'),
        });
        const cleanSub =
          saveOpts?.mode === 'save_as' ? '' : sanitizeSubfolderSegment(action.subfolder);
        const relPath = cleanSub ? `${cleanSub}/${fallbackName}` : fallbackName;
        const dlId = await chrome.downloads.download({
          url: finalUrl,
          filename: relPath,
          conflictAction: 'uniquify',
          saveAs: saveOpts?.mode === 'save_as',
        });
        const outcome = await waitForChromeDownloadResult(
          dlId,
          relPath,
          saveOpts?.mode === 'save_as' ? 300_000 : 120_000,
        );
        if (!outcome.ok) {
          throw new Error(outcome.error || '大文件下载失败');
        }
        succeeded.push(`${outcome.location}（超 120MB 改走浏览器直链下载）`);
        continue;
      }

      const ct = (resp.headers.get('content-type') || '').toLowerCase();
      const blob = await resp.blob();
      if (blob.size === 0) {
        throw new Error('下载内容为空（0 字节）');
      }
      if (await isHtmlPayload(blob, ct, item.filename)) {
        throw new Error('目标返回了网页而非文件（可能登录态失效或链接受限）');
      }

      const readableName = pickReadableFilename({
        explicitName: item.filename,
        contentDisposition: resp.headers.get('content-disposition'),
        wrapperTitle: item.wrapperTitle,
        url: finalUrl,
        contentType: ct || blob.type,
      });

      const saved = await saveBlobWithOptions(blob, readableName, action.subfolder, saveOpts);
      if (!saved.ok) {
        throw new Error(saved.error || '写入文件失败');
      }
      const sizeMb =
        blob.size >= 1024 * 1024
          ? `${(blob.size / (1024 * 1024)).toFixed(2)} MB`
          : `${Math.max(1, Math.round(blob.size / 1024))} KB`;
      const modeTag = saved.fallbackNote
        ? saved.fallbackNote
        : saved.method === 'directory'
          ? '直存自选文件夹'
          : saved.method === 'save_as'
            ? '另存为（未触发 IDM）'
            : 'Edge 默认下载（未触发 IDM）';
      succeeded.push(`${saved.location}（${sizeMb} · ${modeTag}）`);
    } catch (err) {
      if (signal?.aborted || (err instanceof Error && err.name === 'AbortError')) {
        abortedMidway = true;
        break;
      }
      failed.push(`${item.filename || item.downloadUrl}（${err instanceof Error ? err.message : String(err)}）`);
    }
  }

  runtimeOpts?.onProgress?.({ done: resolvedList.length, total: resolvedList.length, currentName: '完成' });

  const truncationNote =
    truncatedCount > 0
      ? `\n注意：单次批量上限为 ${MAX_BATCH_DOWNLOAD_ITEMS} 个文件，另有 ${truncatedCount} 个未包含，可继续让我下载剩余文件。`
      : '';
  const abortNote = abortedMidway ? '\n（已按你的指令中途停止剩余下载）' : '';

  if (succeeded.length === 0) {
    return {
      ok: false,
      focusedTabId: targetTabId,
      result: abortedMidway
        ? '已停止下载（尚未保存文件）'
        : `下载未完成：${failed.join('；')}${truncationNote}`,
    };
  }

  const headerNote = usedDirectUrlFallback
    ? `已下载完成 ${succeeded.length} 个文件（含超 120MB 直链下载）：`
    : `已下载完成 ${succeeded.length} 个文件（未调用 IDM）：`;

  return {
    ok: true,
    focusedTabId: targetTabId,
    result: [
      headerNote,
      ...succeeded.map((s) => `- ${s}`),
      ...(failed.length > 0 ? [`\n以下文件未成功：\n${failed.map((f) => `- ${f}`).join('\n')}`] : []),
      truncationNote,
      abortNote,
    ]
      .filter(Boolean)
      .join('\n'),
  };
}

import { AspectRatio, MediaAsset, ReviewNote, TimelineClip, Track } from "@/types/editor";
import { generateId } from "@/lib/format";

const DB_NAME = "cutflow_editor_db";
const DB_VERSION = 1;
const STORE_NAME = "projects";
const LEGACY_AUTOSAVE_KEY = "autosave";
const ACTIVE_ID_STORAGE_KEY = "cutflow_active_project_id";

interface StoredAsset {
  id: string;
  name: string;
  type: MediaAsset["type"];
  file: Blob;
  duration: number;
  width?: number;
  height?: number;
  thumbnailUrl?: string;
  hasAudio?: boolean;
  waveformPeaks?: number[];
}

export interface PersistedProjectRecord {
  id?: string;
  version: 1;
  savedAt: number;
  projectName: string;
  aspectRatio: AspectRatio;
  tracks: Track[];
  clips: TimelineClip[];
  reviewNotes?: ReviewNote[];
  assets: StoredAsset[];
}

export interface ProjectSummary {
  id: string;
  projectName: string;
  aspectRatio: AspectRatio;
  savedAt: number;
  clipCount: number;
  assetCount: number;
  duration: number;
}

export interface HydratedProjectData {
  projectId: string;
  savedAt: number;
  projectName: string;
  aspectRatio: AspectRatio;
  tracks: Track[];
  clips: TimelineClip[];
  reviewNotes: ReviewNote[];
  assets: MediaAsset[];
}

export function getActiveProjectId(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(ACTIVE_ID_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function setActiveProjectId(id: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(ACTIVE_ID_STORAGE_KEY, id);
  } catch {
    // ignore storage quota/privacy errors
  }
}

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === "undefined" || !("indexedDB" in window)) {
      reject(new Error("IndexedDB unavailable"));
      return;
    }
    const req = window.indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("Failed to open IndexedDB"));
  });
}

function hydrateRecord(projectId: string, record: PersistedProjectRecord): HydratedProjectData {
  const hydratedAssets: MediaAsset[] = (record.assets || []).map((a) => {
    const url = URL.createObjectURL(a.file);
    return {
      id: a.id,
      name: a.name,
      type: a.type,
      url,
      file: a.file,
      duration: a.duration,
      width: a.width,
      height: a.height,
      thumbnailUrl: a.thumbnailUrl ?? (a.type === "image" ? url : undefined),
      hasAudio: a.hasAudio,
      waveformPeaks: a.waveformPeaks,
    };
  });

  return {
    projectId,
    savedAt: record.savedAt,
    projectName: record.projectName || "Untitled Project",
    aspectRatio: record.aspectRatio || "16:9",
    tracks: record.tracks,
    clips: record.clips,
    reviewNotes: record.reviewNotes ?? [],
    assets: hydratedAssets,
  };
}

function summarizeRecord(id: string, record: PersistedProjectRecord): ProjectSummary {
  const duration = (record.clips || []).reduce(
    (m, c) => Math.max(m, c.start + c.duration),
    0
  );
  return {
    id,
    projectName: record.projectName || "Untitled Project",
    aspectRatio: record.aspectRatio || "16:9",
    savedAt: record.savedAt || Date.now(),
    clipCount: (record.clips || []).length,
    assetCount: (record.assets || []).length,
    duration,
  };
}

/** Migrates legacy single-slot "autosave" key into a proper multi-project key if present */
async function migrateLegacyAutosave(db: IDBDatabase): Promise<string | null> {
  return new Promise((resolve) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    const store = tx.objectStore(STORE_NAME);
    const getReq = store.get(LEGACY_AUTOSAVE_KEY);
    getReq.onsuccess = () => {
      const legacy = getReq.result as PersistedProjectRecord | undefined;
      if (!legacy || legacy.version !== 1) {
        resolve(null);
        return;
      }
      const migratedId = generateId("proj");
      store.put({ ...legacy, id: migratedId }, migratedId);
      store.delete(LEGACY_AUTOSAVE_KEY);
      setActiveProjectId(migratedId);
      resolve(migratedId);
    };
    getReq.onerror = () => resolve(null);
  });
}

export async function saveProjectToDB(input: {
  projectId: string;
  projectName: string;
  aspectRatio: AspectRatio;
  tracks: Track[];
  clips: TimelineClip[];
  reviewNotes?: ReviewNote[];
  assets: MediaAsset[];
}): Promise<number> {
  const db = await openDB();
  const savedAt = Date.now();

  const record: PersistedProjectRecord = {
    id: input.projectId,
    version: 1,
    savedAt,
    projectName: input.projectName,
    aspectRatio: input.aspectRatio,
    tracks: input.tracks,
    clips: input.clips,
    reviewNotes: input.reviewNotes ?? [],
    assets: input.assets.map((a) => ({
      id: a.id,
      name: a.name,
      type: a.type,
      file: a.file,
      duration: a.duration,
      width: a.width,
      height: a.height,
      thumbnailUrl: a.thumbnailUrl?.startsWith("data:") ? a.thumbnailUrl : undefined,
      hasAudio: a.hasAudio,
      waveformPeaks: a.waveformPeaks,
    })),
  };

  setActiveProjectId(input.projectId);

  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    tx.objectStore(STORE_NAME).put(record, input.projectId);
    tx.oncomplete = () => {
      db.close();
      resolve(savedAt);
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error ?? new Error("Failed to save project"));
    };
  });
}

export async function listProjectsFromDB(): Promise<ProjectSummary[]> {
  try {
    const db = await openDB();
    await migrateLegacyAutosave(db);

    const summaries = await new Promise<ProjectSummary[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const store = tx.objectStore(STORE_NAME);
      const result: ProjectSummary[] = [];
      const cursorReq = store.openCursor();

      cursorReq.onsuccess = () => {
        const cursor = cursorReq.result;
        if (!cursor) {
          resolve(result);
          return;
        }
        const key = String(cursor.key);
        const rec = cursor.value as PersistedProjectRecord;
        if (rec && rec.version === 1 && key !== LEGACY_AUTOSAVE_KEY) {
          result.push(summarizeRecord(key, rec));
        }
        cursor.continue();
      };
      cursorReq.onerror = () => reject(cursorReq.error);
      tx.oncomplete = () => db.close();
    });

    return summaries.sort((a, b) => b.savedAt - a.savedAt);
  } catch {
    return [];
  }
}

export async function loadProjectFromDB(
  requestedId?: string
): Promise<HydratedProjectData | null> {
  try {
    const db = await openDB();
    const migratedId = await migrateLegacyAutosave(db);

    const targetId = requestedId || getActiveProjectId() || migratedId;

    const loaded = await new Promise<{ id: string; record: PersistedProjectRecord } | null>(
      (resolve, reject) => {
        const tx = db.transaction(STORE_NAME, "readonly");
        const store = tx.objectStore(STORE_NAME);

        if (targetId) {
          const req = store.get(targetId);
          req.onsuccess = () => {
            const rec = req.result as PersistedProjectRecord | undefined;
            if (rec && rec.version === 1) {
              resolve({ id: targetId, record: rec });
              return;
            }
            // Fallback: pick most recently saved project
            const all: Array<{ id: string; record: PersistedProjectRecord }> = [];
            const curReq = store.openCursor();
            curReq.onsuccess = () => {
              const cur = curReq.result;
              if (!cur) {
                all.sort((a, b) => (b.record.savedAt || 0) - (a.record.savedAt || 0));
                resolve(all[0] ?? null);
                return;
              }
              const v = cur.value as PersistedProjectRecord;
              if (v && v.version === 1) all.push({ id: String(cur.key), record: v });
              cur.continue();
            };
            curReq.onerror = () => resolve(null);
          };
          req.onerror = () => reject(req.error);
        } else {
          const all: Array<{ id: string; record: PersistedProjectRecord }> = [];
          const curReq = store.openCursor();
          curReq.onsuccess = () => {
            const cur = curReq.result;
            if (!cur) {
              all.sort((a, b) => (b.record.savedAt || 0) - (a.record.savedAt || 0));
              resolve(all[0] ?? null);
              return;
            }
            const v = cur.value as PersistedProjectRecord;
            if (v && v.version === 1) all.push({ id: String(cur.key), record: v });
            cur.continue();
          };
          curReq.onerror = () => reject(curReq.error);
        }

        tx.oncomplete = () => db.close();
      }
    );

    if (!loaded) return null;
    setActiveProjectId(loaded.id);
    return hydrateRecord(loaded.id, loaded.record);
  } catch {
    return null;
  }
}

export async function duplicateProjectInDB(
  sourceId: string
): Promise<ProjectSummary | null> {
  try {
    const db = await openDB();
    const duplicated = await new Promise<ProjectSummary | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      const getReq = store.get(sourceId);
      getReq.onsuccess = () => {
        const rec = getReq.result as PersistedProjectRecord | undefined;
        if (!rec || rec.version !== 1) {
          resolve(null);
          return;
        }
        const newId = generateId("proj");
        const copy: PersistedProjectRecord = {
          ...rec,
          id: newId,
          savedAt: Date.now(),
          projectName: `${rec.projectName || "Untitled Project"} (Copy)`,
        };
        store.put(copy, newId);
        resolve(summarizeRecord(newId, copy));
      };
      getReq.onerror = () => reject(getReq.error);
      tx.oncomplete = () => db.close();
    });
    return duplicated;
  } catch {
    return null;
  }
}

export async function deleteProjectFromDB(projectId: string): Promise<void> {
  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).delete(projectId);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        reject(tx.error);
      };
    });
  } catch {
    // ignore storage errors
  }
}

import { librarySchema, migrateCollectionLibrary } from "@/features/resume/model/model";
import type { Library, Resume } from "@/types/business/resume/model";

const DATABASE = "moge-library";
const PHOTO_PREFIX = "moge-photo:";
type Photo = { id: string; source: string };
type Record = {
  version: 2;
  revision: number;
  library: Library;
  recoveryRaw: string | null;
};
export type LocalLibrary = {
  library: Library;
  revision: number;
  recoveryRaw: string | null;
};
type Mutation = (library: Library) => Library;
let connection: Promise<IDBDatabase> | undefined;
const photoIds = new Map<string, string>();

function open() {
  if (!connection) {
    const pending = new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(DATABASE, 1);
      let blocked = false;
      request.onupgradeneeded = () => {
        request.result.createObjectStore("library");
        request.result.createObjectStore("photos", { keyPath: "id" });
      };
      request.onblocked = () => {
        blocked = true;
        reject(new Error("请关闭其他旧版页面后重试保存"));
      };
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const database = request.result;
        if (blocked) {
          database.close();
          return;
        }
        database.onversionchange = () => {
          database.close();
          connection = undefined;
        };
        resolve(database);
      };
    });
    connection = pending;
    void pending.catch(() => {
      if (connection === pending) connection = undefined;
    });
  }
  return connection;
}

function mapResumes(
  library: Library,
  transform: (resume: Resume) => Resume,
): Library {
  return {
    ...library,
    resumes: library.resumes.map(transform),
    history: Object.fromEntries(
      Object.entries(library.history).map(([id, snapshots]) => [
        id,
        snapshots.map((snapshot) => ({
          ...snapshot,
          resume: transform(snapshot.resume),
        })),
      ]),
    ),
  };
}

const inlinePhotos = /data:image\/[a-z0-9.+-]+;base64,[a-z0-9+/=]+/gi;
function sources(library: Library) {
  const values = new Set<string>();
  mapResumes(library, (resume) => {
    if (resume.appearance.photo.startsWith("data:image/"))
      values.add(resume.appearance.photo);
    for (const match of resume.markdown.matchAll(inlinePhotos))
      values.add(match[0]);
    return resume;
  });
  return values;
}

// Hash before opening a write transaction: awaiting non-IDB work inside it
// would allow the browser to commit the transaction too early.
async function preparePhotos(library: Library) {
  for (const source of sources(library)) {
    if (photoIds.has(source)) continue;
    const digest = await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(source),
    );
    photoIds.set(
      source,
      Array.from(new Uint8Array(digest), (byte) =>
        byte.toString(16).padStart(2, "0"),
      ).join(""),
    );
  }
}

function encode(library: Library) {
  const photos = new Map<string, Photo>();
  const reference = (source: string) => {
    if (!source.startsWith("data:image/")) return source;
    const id = photoIds.get(source);
    if (!id) throw new Error("照片尚未准备完成");
    photos.set(id, { id, source });
    return PHOTO_PREFIX + id;
  };
  const stored = mapResumes(library, (resume) => ({
    ...resume,
    markdown: resume.markdown.replace(inlinePhotos, reference),
    appearance: {
      ...resume.appearance,
      photo: reference(resume.appearance.photo),
    },
  }));
  return { library: stored, photos };
}

function decode(record: Record, rows: Photo[]): LocalLibrary {
  if (record.version !== 2) throw new Error("本地数据版本无法识别");
  const photos = new Map(rows.map((photo) => [photo.id, photo.source]));
  for (const photo of rows) photoIds.set(photo.source, photo.id);
  const resolve = (reference: string) => {
    if (!reference.startsWith(PHOTO_PREFIX)) return reference;
    const source = photos.get(reference.slice(PHOTO_PREFIX.length));
    if (!source) throw new Error("本地照片数据不完整，已停止覆盖保存");
    return source;
  };
  // 读取旧库时先迁移图集简历，后续编辑统一使用平台原生 Markdown。
  const library = mapResumes(migrateCollectionLibrary(librarySchema.parse(record.library)), (resume) => ({
    ...resume,
    markdown: resume.markdown.replace(/moge-photo:[a-f0-9]{64}/g, resolve),
    appearance: {
      ...resume.appearance,
      photo: resolve(resume.appearance.photo),
    },
  }));
  return {
    library,
    revision: record.revision,
    recoveryRaw: record.recoveryRaw,
  };
}

async function transaction(
  mutate?: Mutation,
  fallback?: { library: Library; recoveryRaw: string | null },
  initializeOnly = false,
): Promise<LocalLibrary | null> {
  const database = await open();
  return new Promise((resolve, reject) => {
    const tx = database.transaction(
      ["library", "photos"],
      mutate ? "readwrite" : "readonly",
    );
    const records = tx.objectStore("library"),
      assets = tx.objectStore("photos");
    const recordRequest = records.get("current"),
      photosRequest = assets.getAll();
    let completed = 0,
      result: LocalLibrary | null = null,
      failure: unknown;
    const read = () => {
      if (++completed !== 2) return;
      try {
        const record = recordRequest.result as Record | undefined;
        const rows = photosRequest.result as Photo[];
        const current = record ? decode(record, rows) : null;
        if (!mutate || (initializeOnly && current)) {
          result = current;
          return;
        }
        if (!current && !fallback) throw new Error("本地简历库无法读取");
        // 写回前再次迁移，确保旧快照或旧标签页写入的数据不会回流。
        const library = migrateCollectionLibrary(librarySchema.parse(
          mutate(current?.library ?? fallback!.library),
        ));
        const encoded = encode(library);
        result = {
          library,
          revision: (current?.revision ?? 0) + 1,
          recoveryRaw: current?.recoveryRaw ?? fallback?.recoveryRaw ?? null,
        };
        records.put(
          { ...result, version: 2, library: encoded.library } satisfies Record,
          "current",
        );
        const existing = new Set(rows.map((photo) => photo.id));
        for (const photo of encoded.photos.values())
          if (!existing.has(photo.id)) assets.put(photo);
        // A photo is removed only when neither a résumé nor any version uses it.
        for (const photo of rows)
          if (!encoded.photos.has(photo.id)) assets.delete(photo.id);
      } catch (error) {
        failure = error;
        tx.abort();
      }
    };
    recordRequest.onsuccess = read;
    photosRequest.onsuccess = read;
    tx.oncomplete = () => resolve(result);
    tx.onabort = () =>
      reject(failure ?? tx.error ?? new Error("本地保存已取消"));
    tx.onerror = () => {
      /* onabort reports the transaction failure. */
    };
  });
}

export async function initializeLocalLibrary(
  library: Library,
  recoveryRaw: string | null,
) {
  await preparePhotos(library);
  return (await transaction((value) => value, { library, recoveryRaw }, true))!;
}
export const readLocalLibrary = () => transaction();
export async function mutateLocalLibrary(
  mutate: Mutation,
  pending: Library,
  fallback: { library: Library; recoveryRaw: string | null },
) {
  await preparePhotos(pending);
  return (await transaction(mutate, fallback))!;
}

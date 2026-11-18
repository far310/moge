import type { Page } from "@playwright/test";
import type { Library } from "@/types/business/resume/model";

export async function localLibrary(page: Page): Promise<Library> {
  return page.evaluate(async () => {
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("moge-library", 1);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const tx = database.transaction(["library", "photos"]);
    const record = tx.objectStore("library").get("current");
    const rows = tx.objectStore("photos").getAll();
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error);
    });
    database.close();
    const photos = new Map<string, string>(
      rows.result.map((photo: { id: string; source: string }) => [
        photo.id,
        photo.source,
      ]),
    );
    return JSON.parse(
      JSON.stringify(record.result.library).replace(
        /moge-photo:([a-f0-9]{64})/g,
        (_reference, id) => photos.get(id)!,
      ),
    );
  });
}

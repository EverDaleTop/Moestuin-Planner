/**
 * Kleine, kant-en-klare versies van productfoto's. Webshops leveren soms
 * foto's van duizenden pixels breed; die telkens opnieuw ophalen en uitpakken
 * zie je als flikkering. In het geheugen staan ze klaar voor het wisselen van
 * pagina, in IndexedDB overleven ze ook een refresh.
 */
const MAX_PX = 640;
const MAX_STORED = 200;
const DB_NAME = "oogstplan-photos";
const STORE = "thumbs";

const ready = new Map<string, ImageBitmap>();
const pending = new Map<string, Promise<ImageBitmap>>();
/** Loopt op bij wissen, zodat een foto die nog laadt daarna niet alsnog bewaard wordt. */
let generation = 0;

let dbPromise: Promise<IDBDatabase> | null = null;
function openDb(): Promise<IDBDatabase> {
  dbPromise ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

async function storeThumb(src: string, bmp: ImageBitmap, gen: number): Promise<void> {
  const canvas = document.createElement("canvas");
  canvas.width = bmp.width;
  canvas.height = bmp.height;
  canvas.getContext("2d")?.drawImage(bmp, 0, 0);
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/webp", 0.88));
  if (!blob) return;
  const db = await openDb();
  if (gen !== generation) return;
  const store = db.transaction(STORE, "readwrite").objectStore(STORE);
  // Loopt de opslag vol, dan beginnen we opnieuw; foto's komen vanzelf terug.
  const count = store.count();
  count.onsuccess = () => {
    if (count.result >= MAX_STORED) store.clear();
    store.put(blob, src);
  };
}

/** Zet de bewaarde foto's in het geheugen; aanroepen vóór de eerste weergave. */
export async function restorePhotos(): Promise<void> {
  try {
    const store = (await openDb()).transaction(STORE).objectStore(STORE);
    const all = <T>(req: IDBRequest<T>) =>
      new Promise<T>((resolve, reject) => {
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
    const [keys, blobs] = await Promise.all([all(store.getAllKeys()), all(store.getAll())]);
    await Promise.all(
      keys.map(async (key, i) => {
        const src = String(key);
        const bmp = await createImageBitmap(blobs[i] as Blob).catch(() => null);
        if (bmp && !ready.has(src)) ready.set(src, bmp);
      })
    );
  } catch {
    // geen opslag (privévenster o.i.d.): foto's laden dan gewoon
  }
}

/** Wist alle bewaarde foto's, bij uitloggen of als een andere gebruiker inlogt. */
export function clearPhotos(): void {
  generation += 1;
  ready.clear();
  pending.clear();
  if (typeof indexedDB === "undefined") return;
  openDb()
    .then((db) => db.transaction(STORE, "readwrite").objectStore(STORE).clear())
    .catch(() => {});
}

export function getPhoto(src: string): ImageBitmap | undefined {
  return ready.get(src);
}

async function decodeImage(src: string, cors: boolean): Promise<HTMLImageElement> {
  const img = new Image();
  if (cors) img.crossOrigin = "anonymous";
  img.src = src;
  await img.decode();
  return img;
}

async function shrink(src: string): Promise<ImageBitmap> {
  const gen = generation;
  // Alleen met CORS mag de kleine versie bewaard worden. Staat de webshop dat
  // niet toe, dan blijft hij alleen in het geheugen.
  let storable = true;
  const img = await decodeImage(src, true).catch(() => {
    storable = false;
    return decodeImage(src, false);
  });
  const scale = Math.min(1, MAX_PX / Math.max(img.naturalWidth, img.naturalHeight));
  const bmp = await createImageBitmap(img, {
    resizeWidth: Math.max(1, Math.round(img.naturalWidth * scale)),
    resizeHeight: Math.max(1, Math.round(img.naturalHeight * scale)),
    resizeQuality: "high",
  });
  if (gen !== generation) return bmp;
  ready.set(src, bmp);
  if (storable) storeThumb(src, bmp, gen).catch(() => {});
  return bmp;
}

/** Laadt en verkleint een foto; na een fout mag het later opnieuw. */
export function loadPhoto(src: string): Promise<ImageBitmap> {
  const hit = ready.get(src);
  if (hit) return Promise.resolve(hit);
  let job = pending.get(src);
  if (!job) {
    const started = shrink(src).finally(() => {
      if (pending.get(src) === started) pending.delete(src);
    });
    job = started;
    pending.set(src, started);
  }
  return job;
}

/** Zet foto's alvast klaar, zodat ze er meteen staan als de pagina opent. */
export function preloadPhotos(srcs: (string | undefined)[]): void {
  for (const src of srcs) if (src) loadPhoto(src).catch(() => {});
}

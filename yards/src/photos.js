const DB = "yards";
const STORE = "photos";

function openDb() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function requestToPromise(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function getPhoto(id) {
  const db = await openDb();
  return requestToPromise(db.transaction(STORE, "readonly").objectStore(STORE).get(id));
}

export async function putPhoto(id, dataUrl) {
  const db = await openDb();
  const store = db.transaction(STORE, "readwrite").objectStore(STORE);
  await requestToPromise(store.put(dataUrl, id));
}

export async function deletePhoto(id) {
  const db = await openDb();
  await requestToPromise(db.transaction(STORE, "readwrite").objectStore(STORE).delete(id));
}

export async function allPhotos() {
  const db = await openDb();
  const store = db.transaction(STORE, "readonly").objectStore(STORE);
  return new Promise((resolve, reject) => {
    const photos = [];
    const request = store.openCursor();
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const cursor = request.result;
      if (!cursor) {
        resolve(photos);
        return;
      }
      photos.push({ id: cursor.key, dataUrl: cursor.value });
      cursor.continue();
    };
  });
}

export async function replacePhotos(photos) {
  const db = await openDb();
  const store = db.transaction(STORE, "readwrite").objectStore(STORE);
  await requestToPromise(store.clear());
  for (const photo of photos) {
    if (photo?.id && typeof photo.dataUrl === "string" && photo.dataUrl.startsWith("data:image/")) {
      await requestToPromise(store.put(photo.dataUrl, photo.id));
    }
  }
}

export function compressImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      const scale = Math.min(1, 960 / Math.max(image.width, image.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(image.width * scale));
      canvas.height = Math.max(1, Math.round(image.height * scale));
      canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      resolve(canvas.toDataURL("image/jpeg", 0.72));
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Could not read that image"));
    };
    image.src = url;
  });
}

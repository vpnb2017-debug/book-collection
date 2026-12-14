const DB_NAME = 'bookCollectionDB';
const DB_VERSION = 5;

const STORE_BOOKS = 'books';
const STORE_SHELVES = 'shelves';
const STORE_META = 'meta';

let dbPromise = null;

/**
 * Open (and upgrade if needed) the IndexedDB database.
 * @returns {Promise<IDBDatabase>}
 */
export function openDB() {
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = (event) => {
      const db = event.target.result;

      if (!db.objectStoreNames.contains(STORE_BOOKS)) {
        const bookStore = db.createObjectStore(STORE_BOOKS, { keyPath: 'id' });
        bookStore.createIndex('title', 'title', { unique: false });
        bookStore.createIndex('author', 'author', { unique: false });
        bookStore.createIndex('status', 'status', { unique: false });
        bookStore.createIndex('shelf', 'shelf', { unique: false });
        bookStore.createIndex('updatedAt', 'updatedAt', { unique: false });
      }

      if (!db.objectStoreNames.contains(STORE_SHELVES)) {
        const shelfStore = db.createObjectStore(STORE_SHELVES, { keyPath: 'id' });
        shelfStore.createIndex('name', 'name', { unique: false });
      }

      if (!db.objectStoreNames.contains(STORE_META)) {
        db.createObjectStore(STORE_META, { keyPath: 'key' });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

  return dbPromise;
}

function txPromise(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

function reqPromise(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function getAllBooks() {
  const db = await openDB();
  const tx = db.transaction(STORE_BOOKS, 'readonly');
  const items = await reqPromise(tx.objectStore(STORE_BOOKS).getAll());
  return items.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
}

export async function getBook(id) {
  const db = await openDB();
  const tx = db.transaction(STORE_BOOKS, 'readonly');
  return reqPromise(tx.objectStore(STORE_BOOKS).get(id));
}

export async function saveBook(book) {
  const db = await openDB();
  const now = Date.now();
  const record = {
    ...book,
    id: book.id || crypto.randomUUID(),
    createdAt: book.createdAt || now,
    updatedAt: now
  };
  const tx = db.transaction(STORE_BOOKS, 'readwrite');
  tx.objectStore(STORE_BOOKS).put(record);
  await txPromise(tx);
  return record;
}

export async function saveBooksBatch(books) {
  const db = await openDB();
  const now = Date.now();
  const tx = db.transaction(STORE_BOOKS, 'readwrite');
  const store = tx.objectStore(STORE_BOOKS);

  const saved = books.map((book, idx) => {
    const record = {
      ...book,
      id: book.id || crypto.randomUUID(),
      createdAt: book.createdAt || now + idx,
      updatedAt: now + idx
    };
    store.put(record);
    return record;
  });

  await txPromise(tx);
  return saved;
}

export async function deleteBook(id) {
  const db = await openDB();
  const tx = db.transaction(STORE_BOOKS, 'readwrite');
  tx.objectStore(STORE_BOOKS).delete(id);
  await txPromise(tx);
}

export async function clearAllBooks() {
  const db = await openDB();
  const tx = db.transaction(STORE_BOOKS, 'readwrite');
  tx.objectStore(STORE_BOOKS).clear();
  await txPromise(tx);
}

export async function getAllShelves() {
  const db = await openDB();
  const tx = db.transaction(STORE_SHELVES, 'readonly');
  const shelves = await reqPromise(tx.objectStore(STORE_SHELVES).getAll());

  if (shelves.length === 0) {
    const defaults = [
      { id: 'shelf-geral', name: 'Estante Principal' },
      { id: 'shelf-sala', name: 'Sala' },
      { id: 'shelf-quarto', name: 'Quarto' },
      { id: 'shelf-emprestados', name: 'Emprestados' }
    ];
    const writeTx = db.transaction(STORE_SHELVES, 'readwrite');
    defaults.forEach((s) => writeTx.objectStore(STORE_SHELVES).put(s));
    await txPromise(writeTx);
    return defaults;
  }

  return shelves;
}

export async function saveShelf(name) {
  const db = await openDB();
  const shelf = { id: `shelf-${crypto.randomUUID().slice(0, 8)}`, name: name.trim() };
  const tx = db.transaction(STORE_SHELVES, 'readwrite');
  tx.objectStore(STORE_SHELVES).put(shelf);
  await txPromise(tx);
  return shelf;
}

export async function getMeta(key) {
  const db = await openDB();
  const tx = db.transaction(STORE_META, 'readonly');
  const row = await reqPromise(tx.objectStore(STORE_META).get(key));
  return row ? row.value : null;
}

export async function setMeta(key, value) {
  const db = await openDB();
  const tx = db.transaction(STORE_META, 'readwrite');
  tx.objectStore(STORE_META).put({ key, value });
  await txPromise(tx);
}

export async function exportDatabase() {
  const [books, shelves] = await Promise.all([getAllBooks(), getAllShelves()]);
  return { books, shelves };
}

export async function importDatabase(data) {
  if (!data || !Array.isArray(data.books)) {
    throw new Error('Formato de backup inválido.');
  }
  const db = await openDB();
  const tx = db.transaction([STORE_BOOKS, STORE_SHELVES], 'readwrite');
  const bookStore = tx.objectStore(STORE_BOOKS);
  const shelfStore = tx.objectStore(STORE_SHELVES);

  bookStore.clear();
  data.books.forEach((b) => bookStore.put(b));

  if (Array.isArray(data.shelves) && data.shelves.length > 0) {
    shelfStore.clear();
    data.shelves.forEach((s) => shelfStore.put(s));
  }

  await txPromise(tx);
}

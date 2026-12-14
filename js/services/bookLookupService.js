function normalizeGoogleBook(item) {
  const info = item.volumeInfo || {};
  const identifiers = info.industryIdentifiers || [];
  const isbn13 = identifiers.find((i) => i.type === 'ISBN_13')?.identifier;
  const isbn10 = identifiers.find((i) => i.type === 'ISBN_10')?.identifier;
  const rawThumb = info.imageLinks?.thumbnail || info.imageLinks?.smallThumbnail || '';
  const coverUrl = rawThumb ? rawThumb.replace(/^http:\/\//i, 'https://') : '';

  return {
    title: info.title || '',
    author: Array.isArray(info.authors) ? info.authors.join(', ') : '',
    publisher: info.publisher || '',
    publishedYear: info.publishedDate ? String(info.publishedDate).slice(0, 4) : '',
    pageCount: info.pageCount || null,
    isbn: isbn13 || isbn10 || '',
    description: info.description || '',
    categories: Array.isArray(info.categories) ? info.categories.join(', ') : '',
    language: info.language || '',
    coverUrl
  };
}

function normalizeOpenLibraryBook(doc) {
  const isbn = Array.isArray(doc.isbn) && doc.isbn.length > 0 ? doc.isbn[0] : '';
  const coverUrl = doc.cover_i
    ? `https://covers.openlibrary.org/b/id/${doc.cover_i}-M.jpg`
    : '';

  return {
    title: doc.title || '',
    author: Array.isArray(doc.author_name) ? doc.author_name.join(', ') : '',
    publisher: Array.isArray(doc.publisher) && doc.publisher.length > 0 ? doc.publisher[0] : '',
    publishedYear: doc.first_publish_year ? String(doc.first_publish_year) : '',
    pageCount: doc.number_of_pages_median || null,
    isbn,
    description: '',
    categories: Array.isArray(doc.subject) ? doc.subject.slice(0, 3).join(', ') : '',
    language: Array.isArray(doc.language) && doc.language.length > 0 ? doc.language[0] : '',
    coverUrl
  };
}

export async function searchBooks(query, maxResults = 8) {
  const q = query.trim();
  if (!q) return [];

  try {
    const gbUrl = `https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(q)}&maxResults=${maxResults}`;
    const res = await fetch(gbUrl);
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data.items) && data.items.length > 0) {
        return data.items.map(normalizeGoogleBook).filter((b) => b.title);
      }
    }
  } catch {
    // Fallback to Open Library below
  }

  try {
    const olUrl = `https://openlibrary.org/search.json?q=${encodeURIComponent(q)}&limit=${maxResults}`;
    const res = await fetch(olUrl);
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data.docs)) {
        return data.docs.map(normalizeOpenLibraryBook).filter((b) => b.title);
      }
    }
  } catch {
    // Ignore network failure and return empty list
  }

  return [];
}

export async function enrichBookMetadata({ title, author }) {
  const queryParts = [title, author].filter(Boolean).join(' ');
  if (!queryParts) return null;

  const results = await searchBooks(queryParts, 3);
  return results[0] || null;
}

export async function searchBookCovers(query) {
  const q = query.trim();
  if (!q) return [];
  const requests = [
    { source: 'Google Books', url: `https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(q)}&maxResults=12`,
      read: (data) => (data.items || []).map(normalizeGoogleBook) },
    { source: 'Open Library', url: `https://openlibrary.org/search.json?q=${encodeURIComponent(q)}&limit=12&lang=pt&fields=title,author_name,publisher,first_publish_year,cover_i`,
      read: (data) => (data.docs || []).map(normalizeOpenLibraryBook) }
  ];
  const responses = await Promise.allSettled(requests.map(async ({ source, url, read }) => {
    const response = await fetch(url, { signal: AbortSignal.timeout(12000) });
    if (!response.ok) throw new Error(`Pesquisa indisponível: ${source}`);
    return read(await response.json()).map((book) => ({ ...book, source }));
  }));
  if (responses.every((result) => result.status === 'rejected')) {
    throw new Error('Não foi possível procurar capas. Verifica a ligação e tenta novamente.');
  }
  const seen = new Set();
  return responses.flatMap((result) => result.status === 'fulfilled' ? result.value : [])
    .filter((book) => {
      try {
        const url = new URL(book.coverUrl);
        if (url.protocol !== 'https:' || url.username || url.password || seen.has(url.href)) return false;
        seen.add(url.href);
        return true;
      } catch { return false; }
    });
}

/**
 * Try converting a remote cover URL into a compact Base64 data URL for offline IndexedDB persistence.
 * Returns null if blocked by CORS or network error.
 */
export async function fetchCoverAsBase64(url) {
  if (!url) return null;
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const blob = await res.blob();
    return await new Promise((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(typeof reader.result === 'string' ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

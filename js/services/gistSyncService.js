const GIST_FILENAME = 'bookcollection-data.json';

function githubHeaders(token) {
  return {
    Accept: 'application/vnd.github+json',
    Authorization: `Bearer ${token.trim()}`,
    'Content-Type': 'application/json'
  };
}

export async function pushToGist({ token, gistId, payload }) {
  if (!token || !token.trim()) {
    throw new Error('Token do GitHub (scope gist) em falta nas Definições.');
  }

  const body = JSON.stringify({
    description: 'BookCollection — Sincronização da biblioteca pessoal',
    public: false,
    files: {
      [GIST_FILENAME]: {
        content: JSON.stringify(payload, null, 2)
      }
    }
  });

  const isUpdate = Boolean(gistId && gistId.trim());
  const url = isUpdate
    ? `https://api.github.com/gists/${encodeURIComponent(gistId.trim())}`
    : 'https://api.github.com/gists';

  const res = await fetch(url, {
    method: isUpdate ? 'PATCH' : 'POST',
    headers: githubHeaders(token),
    body,
    signal: AbortSignal.timeout(30000)
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(`GitHub Gist: ${err.message || `Erro HTTP ${res.status}`}`);
  }

  const data = await res.json();
  return { gistId: data.id, updatedAt: data.updated_at };
}

export async function pullFromGist({ token, gistId }) {
  if (!token || !token.trim()) {
    throw new Error('Token do GitHub (scope gist) em falta nas Definições.');
  }
  if (!gistId || !gistId.trim()) {
    throw new Error('ID do Gist em falta nas Definições.');
  }

  const res = await fetch(`https://api.github.com/gists/${encodeURIComponent(gistId.trim())}`, {
    method: 'GET',
    cache: 'no-store',
    headers: githubHeaders(token),
    signal: AbortSignal.timeout(30000)
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(`GitHub Gist: ${err.message || `Erro HTTP ${res.status}`}`);
  }

  const data = await res.json();
  const file = data?.files?.[GIST_FILENAME];
  if (!file) {
    throw new Error(`O Gist não contém o ficheiro ${GIST_FILENAME}.`);
  }

  let content = file.content;
  if (file.truncated) {
    const raw = await fetch(file.raw_url, { cache: 'no-store', signal: AbortSignal.timeout(30000) });
    if (!raw.ok) throw new Error('Não foi possível descarregar o backup completo do Gist.');
    content = await raw.text();
  }
  const parsed = JSON.parse(content);
  if (!Array.isArray(parsed.books)) throw new Error('Formato de dados do Gist inválido.');
  return parsed;
}

/**
 * Merge local and remote book collections keeping the newest version of each book.
 */
export function mergeCollections(localBooks = [], remoteBooks = []) {
  const map = new Map();

  const normalizeKey = (b) =>
    b.id || `${(b.title || '').toLowerCase().trim()}::${(b.author || '').toLowerCase().trim()}`;

  [...localBooks, ...remoteBooks].forEach((book) => {
    const key = normalizeKey(book);
    const existing = map.get(key);
    if (!existing || (book.updatedAt || 0) >= (existing.updatedAt || 0)) {
      map.set(key, book);
    }
  });

  return Array.from(map.values()).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
}


export function mergeLibraryData(local, remote) {
  const deletedBooks = { ...(local.deletedBooks || {}) };
  for (const [id, timestamp] of Object.entries(remote.deletedBooks || {})) {
    deletedBooks[id] = Math.max(deletedBooks[id] || 0, timestamp);
  }
  const books = mergeCollections(local.books, remote.books)
    .filter((book) => !deletedBooks[book.id] || (book.updatedAt || 0) > deletedBooks[book.id]);
  const shelves = new Map();
  for (const shelf of [...(remote.shelves || []), ...(local.shelves || [])]) shelves.set(shelf.id, shelf);
  return { books, shelves: [...shelves.values()].sort((a, b) => a.id.localeCompare(b.id)), deletedBooks };
}

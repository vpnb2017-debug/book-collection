const SORTS = {
  recent: ['updatedAt', -1], added: ['createdAt', -1], oldest: ['createdAt', 1],
  title: ['title', 1], 'title-desc': ['title', -1], author: ['author', 1], 'author-desc': ['author', -1],
  publisher: ['publisher', 1], shelf: ['shelf', 1], year: ['publishedYear', 1], 'year-desc': ['publishedYear', -1],
  rating: ['rating', -1], pages: ['pageCount', 1], 'pages-desc': ['pageCount', -1]
};
const TEXT_FIELDS = new Set(['title', 'author', 'publisher', 'shelf']);
const collator = new Intl.Collator('pt-PT', { sensitivity: 'base', numeric: true });

export function sortBooks(books, order = 'recent') {
  const [field, direction] = Object.hasOwn(SORTS, order) ? SORTS[order] : SORTS.recent;
  const value = (book) => {
    const raw = book[field];
    if (TEXT_FIELDS.has(field)) return typeof raw === 'string' && raw.trim() ? raw.trim() : null;
    if (!['number', 'string'].includes(typeof raw) || !String(raw).trim()) return null;
    const number = Number(raw);
    if (!Number.isFinite(number) || number <= 0) return null;
    if (field === 'rating' && number > 5) return null;
    return number;
  };
  return [...books].sort((a, b) => {
    const av = value(a), bv = value(b);
    if (av === null && bv !== null) return 1;
    if (bv === null && av !== null) return -1;
    const compared = av === null ? 0 : TEXT_FIELDS.has(field) ? collator.compare(av, bv) : av - bv;
    return direction * compared || collator.compare(String(a.title || ''), String(b.title || ''))
      || collator.compare(String(a.id || ''), String(b.id || ''));
  });
}

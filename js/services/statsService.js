const STATUS = { to_read: 'Por ler', reading: 'A ler', read: 'Lidos', unknown: 'Sem estado' };
const EMPTY = { author: 'Sem autor', publisher: 'Sem editora', shelf: 'Sem estante', language: 'Sem idioma' };
const LANGUAGES = { pt: 'Português', por: 'Português', en: 'Inglês', eng: 'Inglês', es: 'Espanhol', spa: 'Espanhol',
  fr: 'Francês', fre: 'Francês', fra: 'Francês', de: 'Alemão', ger: 'Alemão', deu: 'Alemão', it: 'Italiano', ita: 'Italiano' };
const clean = (value) => typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '';
const status = (book) => Object.hasOwn(STATUS, book.status) ? book.status : 'unknown';
const pages = (book) => ['string', 'number'].includes(typeof book.pageCount) && Number.isInteger(Number(book.pageCount)) && Number(book.pageCount) > 0 ? Number(book.pageCount) : 0;
const rating = (book) => ['string', 'number'].includes(typeof book.rating) && Number(book.rating) > 0 && Number(book.rating) <= 5 ? Number(book.rating) : 0;
const year = (book) => /^(?:1\d{3}|2\d{3})(?:$|-)/.test(String(book.publishedYear || '')) ? Number(String(book.publishedYear).slice(0, 4)) : 0;

export function statsGroupKey(book, field) {
  if (field === 'status') return status(book);
  const value = clean(book[field]).normalize('NFC').toLocaleLowerCase('pt-PT');
  return value ? `value:${value}` : 'missing';
}

export function statsGroups(books, field) {
  const groups = new Map();
  for (const book of books) {
    const key = statsGroupKey(book, field);
    if (!groups.has(key)) groups.set(key, { key, label: field === 'status' ? STATUS[key] : clean(book[field]) || EMPTY[field], count: 0, read: 0 });
    const entry = groups.get(key);
    entry.count++;
    if (status(book) === 'read') entry.read++;
  }
  return [...groups.values()].sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, 'pt'));
}

export function filterStatsBooks(books, filters = {}) {
  return books.filter((book) => ['author', 'publisher', 'shelf', 'status'].every((field) =>
    !filters[field] || statsGroupKey(book, field) === filters[field]) && (!filters.favorites || book.favorite === true));
}

export function buildCollectionStats(books) {
  const total = books.length;
  const withPages = books.filter((book) => pages(book));
  const rated = books.filter((book) => rating(book));
  const authors = statsGroups(books, 'author');
  const publishers = statsGroups(books, 'publisher');
  const read = books.filter((book) => status(book) === 'read').length;
  const totalPages = withPages.reduce((sum, book) => sum + pages(book), 0);
  const decades = new Map();
  const languages = new Map();
  for (const book of books) {
    const published = year(book);
    const decade = published ? `${Math.floor(published / 10) * 10}–${Math.floor(published / 10) * 10 + 9}` : 'Sem ano';
    decades.set(decade, (decades.get(decade) || 0) + 1);
    const code = clean(book.language).toLowerCase();
    const language = (Object.hasOwn(LANGUAGES, code) ? LANGUAGES[code] : code) || 'Sem idioma';
    languages.set(language, (languages.get(language) || 0) + 1);
  }
  const coverage = [
    ['Autor', (book) => clean(book.author)], ['Editora', (book) => clean(book.publisher)],
    ['ISBN', (book) => clean(book.isbn) || (typeof book.isbn === 'number' && book.isbn > 0)],
    ['Capa', (book) => clean(book.coverUrl) || clean(book.coverBase64)],
    ['Páginas', (book) => pages(book)], ['Ano de publicação', (book) => year(book)]
  ].map(([label, present]) => { const count = books.filter(present).length; return { label, count, missing: total - count }; });
  return {
    total, read, reading: books.filter((book) => status(book) === 'reading').length,
    toRead: books.filter((book) => status(book) === 'to_read').length,
    favorites: books.filter((book) => book.favorite === true).length,
    completion: total ? Math.round(read / total * 100) : 0,
    authorCount: authors.filter((group) => group.key !== 'missing').length,
    publisherCount: publishers.filter((group) => group.key !== 'missing').length,
    totalPages, pagesKnown: withPages.length,
    pagesRead: books.filter((book) => status(book) === 'read').reduce((sum, book) => sum + pages(book), 0),
    averagePages: withPages.length ? Math.round(totalPages / withPages.length) : null,
    averageRating: rated.length ? rated.reduce((sum, book) => sum + rating(book), 0) / rated.length : null,
    ratedCount: rated.length, authors, publishers, shelves: statsGroups(books, 'shelf'),
    statuses: Object.entries(STATUS).map(([key, label]) => ({ key, label, count: books.filter((book) => status(book) === key).length })),
    ratings: [5, 4, 3, 2, 1, 0].map((stars) => ({ label: stars ? `${stars} ${stars === 1 ? 'estrela' : 'estrelas'}` : 'Sem avaliação',
      count: books.filter((book) => (stars ? rating(book) && Math.max(1, Math.round(rating(book))) === stars : !rating(book))).length })),
    lengths: [
      { label: 'Menos de 100 páginas', count: withPages.filter((book) => pages(book) < 100).length },
      { label: '100–299 páginas', count: withPages.filter((book) => pages(book) >= 100 && pages(book) < 300).length },
      { label: '300–499 páginas', count: withPages.filter((book) => pages(book) >= 300 && pages(book) < 500).length },
      { label: '500 ou mais páginas', count: withPages.filter((book) => pages(book) >= 500).length },
      { label: 'Sem páginas', count: total - withPages.length }
    ],
    decades: [...decades].sort(([a], [b]) => a.localeCompare(b)).map(([label, count]) => ({ label, count })),
    languages: [...languages].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'pt')).map(([label, count]) => ({ label, count })),
    coverage, catalogCompletion: total ? Math.round(coverage.reduce((sum, entry) => sum + entry.count, 0) / (total * coverage.length) * 100) : 0,
    recent: books.filter((book) => Number(book.createdAt) > 0 && Number.isFinite(new Date(Number(book.createdAt)).getTime()))
      .sort((a, b) => Number(b.createdAt) - Number(a.createdAt)).slice(0, 5)
  };
}

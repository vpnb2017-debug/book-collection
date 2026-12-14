import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const source = await readFile(new URL('../js/services/statsService.js', import.meta.url), 'utf8');
const { buildCollectionStats, statsGroups, filterStatsBooks } = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);

test('resumo vazio não produz médias inválidas ou percentagens infinitas', () => {
  const s = buildCollectionStats([]);
  assert.equal(s.total, 0);
  assert.equal(s.completion, 0);
  assert.equal(s.catalogCompletion, 0);
  assert.equal(s.averagePages, null);
  assert.equal(s.averageRating, null);
  assert.deepEqual(s.recent, []);
});

test('totais e médias usam apenas valores válidos', () => {
  const s = buildCollectionStats([
    { status: 'read', pageCount: 100, rating: 5, favorite: true },
    { status: 'reading', pageCount: '300', rating: '3' },
    { status: 'to_read', pageCount: null, rating: 0 },
    { status: 'other', pageCount: -12, rating: 8 },
    { pageCount: 'invalid', rating: -1 }, { pageCount: true, rating: true }
  ]);
  assert.equal(s.total, 6);
  assert.equal(s.read, 1);
  assert.equal(s.reading, 1);
  assert.equal(s.toRead, 1);
  assert.equal(s.favorites, 1);
  assert.equal(s.pagesKnown, 2);
  assert.equal(s.totalPages, 400);
  assert.equal(s.pagesRead, 100);
  assert.equal(s.averagePages, 200);
  assert.equal(s.averageRating, 4);
  assert.equal(s.ratedCount, 2);
  assert.equal(s.statuses.reduce((sum, group) => sum + group.count, 0), 6);
  assert.equal(s.ratings.reduce((sum, group) => sum + group.count, 0), 6);
  assert.equal(s.lengths.reduce((sum, group) => sum + group.count, 0), 6);
});

test('autores agrupados ignoram espaços e maiúsculas sem dividir coautorias', () => {
  const books = [{ author: 'José  Saramago', status: 'read' }, { author: ' josé saramago ' },
    { author: 'Autor A, Autor B' }, {}, { author: '__proto__' }];
  const s = buildCollectionStats(books);
  assert.equal(s.authorCount, 3);
  assert.equal(s.authors[0].count, 2);
  assert.equal(s.authors[0].read, 1);
  assert.equal(s.authors.find((group) => group.key === 'missing').count, 1);
});

test('filtros combinam autor, editora, estante, estado e favoritos', () => {
  const books = [
    { author: 'A', publisher: 'Editora', shelf: 'Sala', status: 'read', favorite: true },
    { author: 'A', publisher: 'Editora', shelf: 'Quarto', status: 'read', favorite: true },
    { author: 'B', publisher: 'Editora', shelf: 'Sala', status: 'reading' }, {}
  ];
  assert.equal(filterStatsBooks(books, { author: 'value:a', publisher: 'value:editora', shelf: 'value:sala', status: 'read', favorites: true }).length, 1);
  assert.equal(filterStatsBooks(books, { author: 'missing' }).length, 1);
  assert.equal(filterStatsBooks(books, { status: 'unknown' }).length, 1);
  assert.equal(filterStatsBooks(books).length, 4);
  assert.equal(books.length, 4);
});

test('completude, décadas, idiomas e datas refletem apenas dados existentes', () => {
  const s = buildCollectionStats([
    { title: 'Novo', createdAt: 2000, updatedAt: 9000, author: 'Autor', publisher: 'Editora', isbn: '9781234567890', coverUrl: 'https://example.com/a.jpg', pageCount: 200, publishedYear: '2009', language: 'pt' },
    { title: 'Antigo', createdAt: 1000, updatedAt: 10000, language: 'por', publishedYear: 'inválido' },
    { title: 'Sem data', createdAt: 1e20 }
  ]);
  assert.equal(s.coverage.find((field) => field.label === 'Capa').missing, 2);
  assert.equal(s.catalogCompletion, 33);
  assert.equal(s.decades.find((group) => group.label === '2000–2009').count, 1);
  assert.equal(s.decades.find((group) => group.label === 'Sem ano').count, 2);
  assert.equal(s.languages.find((group) => group.label === 'Português').count, 2);
  assert.deepEqual(s.recent.map((book) => book.title), ['Novo', 'Antigo']);
  assert.equal(statsGroups([{ shelf: 'Sala' }, { shelf: ' sala ' }], 'shelf').length, 1);
});

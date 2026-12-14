import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const source = await readFile(new URL('../js/services/bookSortService.js', import.meta.url), 'utf8');
const { sortBooks } = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);

test('ordena títulos naturalmente e sem alterar a coleção original', () => {
  const books = [{ title: 'Livro 10' }, { title: 'livro 2' }, { title: 'Árvore' }];
  assert.deepEqual(sortBooks(books, 'title').map((book) => book.title), ['Árvore', 'livro 2', 'Livro 10']);
  assert.deepEqual(sortBooks(books, 'title-desc').map((book) => book.title), ['Livro 10', 'livro 2', 'Árvore']);
  assert.equal(books[0].title, 'Livro 10');
});

test('autores desconhecidos ficam no fim em ambas as direções', () => {
  const books = [{ id: 'missing' }, { id: 'b', author: 'Zola' }, { id: 'a', author: 'Austen' }];
  assert.deepEqual(sortBooks(books, 'author').map((book) => book.id), ['a', 'b', 'missing']);
  assert.deepEqual(sortBooks(books, 'author-desc').map((book) => book.id), ['b', 'a', 'missing']);
});

test('ordena páginas e avaliações numericamente e ignora valores inválidos', () => {
  const books = [{ id: 'a', pageCount: '100', rating: 4 }, { id: 'b', pageCount: 20, rating: 5 }, { id: 'c', pageCount: 'erro', rating: 0 }];
  assert.deepEqual(sortBooks(books, 'pages').map((book) => book.id), ['b', 'a', 'c']);
  assert.deepEqual(sortBooks(books, 'pages-desc').map((book) => book.id), ['a', 'b', 'c']);
  assert.deepEqual(sortBooks(books, 'rating').map((book) => book.id), ['b', 'a', 'c']);
});

test('distingue datas de adição das de alteração e desempata pelo título', () => {
  const books = [{ id: 'a', title: 'A', createdAt: 1, updatedAt: 20, publishedYear: '2000' }, { id: 'b', title: 'B', createdAt: 2, updatedAt: 10, publishedYear: '2000' }];
  assert.equal(sortBooks(books, 'recent')[0].id, 'a');
  assert.equal(sortBooks(books, 'added')[0].id, 'b');
  assert.equal(sortBooks(books, 'oldest')[0].id, 'a');
  assert.equal(sortBooks(books, 'year-desc')[0].id, 'a');
});

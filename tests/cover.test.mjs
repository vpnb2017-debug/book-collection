import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const app = await readFile(new URL('../js/app.js', import.meta.url), 'utf8');

function editor() {
  const elements = new Map();
  const $ = (id) => {
    if (!elements.has(id)) elements.set(id, { value: '', dataset: {} });
    return elements.get(id);
  };
  $('bookId').value = 'a';
  $('bookTitle').value = 'Livro';
  $('bookCoverUrl').value = 'https://example.com/old.jpg';
  $('bookForm').dataset.coverBase64 = 'data:image/jpeg;base64,old';
  const c = { $, URL,
    state: { books: [{ id: 'a', coverUrl: 'https://example.com/old.jpg', coverBase64: 'data:image/jpeg;base64,old' }] },
    updateModalCoverPreview: (src) => { c.preview = src; },
    fetchCoverAsBase64: async () => { throw new Error('Uma capa por URL não deve ser descarregada.'); },
    saveBook: async (book) => { c.saved = book; }, getAllBooks: async () => [],
    renderLibrary() {}, closeBookModal() {}, showToast: (message) => { c.message = message; }
  };
  vm.createContext(c);
  vm.runInContext(app.slice(app.indexOf('function setModalCoverUrl('), app.indexOf('function openBookModal(')), c);
  vm.runInContext(app.slice(app.indexOf('async function handleSaveBookForm('), app.indexOf('async function handleDeleteCurrentBook(')), c);
  c.save = () => c.handleSaveBookForm({ preventDefault() {} });
  return c;
}

test('troca de URL elimina a capa antiga e guarda apenas a referência', async () => {
  const c = editor();
  c.$('bookCoverUrl').value = 'https://img.wook.pt/new.jpg';
  c.setModalCoverUrl(c.$('bookCoverUrl').value);
  assert.equal(c.preview, 'https://img.wook.pt/new.jpg');
  assert.equal(c.$('bookForm').dataset.coverBase64, '');
  await c.save();
  assert.equal(c.saved.coverUrl, 'https://img.wook.pt/new.jpg');
  assert.equal(c.saved.coverBase64, '');
});

test('gravação também protege contra uma imagem antiga num URL alterado', async () => {
  const c = editor();
  c.$('bookCoverUrl').value = 'https://example.com/new.jpg';
  await c.save();
  assert.equal(c.saved.coverBase64, '');
});

test('editar só o título conserva a capa existente', async () => {
  const c = editor();
  await c.save();
  assert.equal(c.saved.coverBase64, 'data:image/jpeg;base64,old');
});

test('fotografia sem URL continua guardada no livro', async () => {
  const c = editor();
  c.$('bookCoverUrl').value = '';
  c.$('bookForm').dataset.coverBase64 = 'data:image/jpeg;base64,photo';
  await c.save();
  assert.equal(c.saved.coverUrl, '');
  assert.equal(c.saved.coverBase64, 'data:image/jpeg;base64,photo');
});

test('link da ficha Wook e protocolos inválidos não são guardados como capa', async () => {
  for (const url of ['https://www.wook.pt/livro/1984/23935842', 'javascript:alert(1)', 'https://user:pass@example.com/cover.jpg']) {
    const c = editor();
    c.$('bookCoverUrl').value = url;
    await c.save();
    assert.equal(c.saved, undefined);
    assert.ok(c.message);
  }
});

function picker() {
  const c = editor();
  c.$('coverChooser').classList = { add() {} };
  c.$('coverSearchResults').querySelectorAll = () => [];
  c.getAllBooks = async () => c.state.books;
  c.state.books[0].title = 'Título guardado';
  c.state.books[0].notes = 'Notas pessoais';
  c.$('bookTitle').value = 'Alteração ainda no formulário';
  c.saveBook = async (record) => { c.saved = record; c.state.books = [record]; };
  vm.runInContext(app.slice(app.indexOf('let coverSearchId ='), app.indexOf('async function handleOnlineSearch(')), c);
  return c;
}

test('selecionar capa guarda imediatamente só o URL e preserva os outros dados', async () => {
  const c = picker();
  await c.selectBookCover('https://example.com/selected.jpg', 0);
  assert.equal(c.saved.coverUrl, 'https://example.com/selected.jpg');
  assert.equal(c.saved.coverBase64, '');
  assert.equal(c.saved.title, 'Título guardado');
  assert.equal(c.saved.notes, 'Notas pessoais');
  assert.equal(c.$('bookTitle').value, 'Alteração ainda no formulário');
  assert.equal(c.preview, c.saved.coverUrl);
});

test('seleção de uma pesquisa já fechada não altera o livro', async () => {
  const c = picker();
  c.closeCoverChooser();
  await c.selectBookCover('https://example.com/selected.jpg', 0);
  assert.equal(c.saved, undefined);
});

test('num livro novo a capa é aplicada ao formulário antes de guardar o livro', async () => {
  const c = picker();
  c.$('bookId').value = '';
  await c.selectBookCover('https://example.com/selected.jpg', 0);
  assert.equal(c.saved, undefined);
  assert.equal(c.$('bookCoverUrl').value, 'https://example.com/selected.jpg');
  assert.equal(c.$('bookForm').dataset.coverBase64, '');
});

const lookupSource = await readFile(new URL('../js/services/bookLookupService.js', import.meta.url), 'utf8');
const { searchBookCovers } = await import(`data:text/javascript;base64,${Buffer.from(lookupSource).toString('base64')}`);

test('pesquisa reúne ambas as fontes, exclui imagens inválidas e repetidas', async () => {
  const previous = globalThis.fetch;
  const requests = [];
  globalThis.fetch = async (url) => {
    requests.push(url);
    return { ok: true, json: async () => url.includes('googleapis')
      ? { items: [{ volumeInfo: { title: 'A', imageLinks: { thumbnail: 'http://example.com/a.jpg' } } },
        { volumeInfo: { title: 'Duplicado', imageLinks: { thumbnail: 'https://example.com/a.jpg' } } },
        { volumeInfo: { title: 'Sem capa' } }, { volumeInfo: { title: 'Inválido', imageLinks: { thumbnail: 'javascript:alert(1)' } } }] }
      : { docs: [{ title: 'B', cover_i: 123 }] } };
  };
  try {
    const covers = await searchBookCovers('Livro');
    assert.equal(requests.length, 2);
    assert.equal(covers.length, 2);
    assert.equal(covers[0].coverUrl, 'https://example.com/a.jpg');
    assert.equal(covers[1].source, 'Open Library');
  } finally { globalThis.fetch = previous; }
});

test('falha numa fonte permite escolher capas da outra', async () => {
  const previous = globalThis.fetch;
  globalThis.fetch = async (url) => {
    if (url.includes('googleapis')) throw new Error('network');
    return { ok: true, json: async () => ({ docs: [{ title: 'Livro', cover_i: 1 }] }) };
  };
  try {
    assert.equal((await searchBookCovers('Livro')).length, 1);
    globalThis.fetch = async () => { throw new Error('network'); };
    await assert.rejects(() => searchBookCovers('Livro'), /Não foi possível/);
  } finally { globalThis.fetch = previous; }
});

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

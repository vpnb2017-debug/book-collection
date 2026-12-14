import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import vm from 'node:vm';

const app = await readFile(new URL('../js/app.js', import.meta.url), 'utf8');
const source = app.slice(app.indexOf('function renderScanPhotos()'), app.indexOf('// Statistics'));
const result = (title) => ({ title, author: 'Autor', publisher: '', confidence: 'high' });

function scanner() {
  const elements = new Map();
  const $ = (id) => {
    if (!elements.has(id)) {
      const classes = new Set();
      elements.set(id, { value: '', checked: false, textContent: '', innerHTML: '', querySelectorAll: () => [],
        classList: { add: (...names) => names.forEach((name) => classes.add(name)),
          remove: (...names) => names.forEach((name) => classes.delete(name)),
          toggle: (name, value) => value ? classes.add(name) : classes.delete(name) } });
    }
    return elements.get(id);
  };
  const c = { $, state: { scanImages: [], scanBusy: false, detectedSpines: [], shelves: [], books: [] },
    crypto: { randomUUID }, localStorage: { getItem: () => 'test-key' }, getConfiguredAiModel: () => 'test-model',
    escapeHtml: (value = '') => String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;'),
    compressImageToBase64: async (file) => ({ base64: file.name, mimeType: 'image/jpeg', dataUrl: 'data:image/jpeg;base64,test' }),
    analyzeSpinesImage: async ({ base64 }) => [result(base64)],
    saveBooksBatch: async (books) => { c.saved = books; }, getAllBooks: async () => c.saved || [],
    renderLibrary() {}, switchView() {}, showToast() {}, enrichBookMetadata: async () => null
  };
  vm.createContext(c);
  vm.runInContext(source, c);
  return c;
}

test('galeria múltipla e novas fotos da câmara acumulam na mesma lista', async () => {
  const c = scanner();
  await c.handleImagesSelected([{ name: 'a.jpg' }, { name: 'b.jpg' }]);
  await c.handleImagesSelected([{ name: 'camera.jpg' }]);
  assert.deepEqual(Array.from(c.state.scanImages, (photo) => photo.name), ['a.jpg', 'b.jpg', 'camera.jpg']);
  assert.equal(c.state.scanBusy, false);
  assert.equal(c.$('btnAnalyzeSpines').disabled, false);
});

test('uma imagem ilegível não impede preparar as outras', async () => {
  const c = scanner();
  const compress = c.compressImageToBase64;
  c.compressImageToBase64 = async (file) => { if (file.name === 'bad') throw new Error('ilegível'); return compress(file); };
  await c.handleImagesSelected([{ name: 'a' }, { name: 'bad' }, { name: 'b' }]);
  assert.equal(c.state.scanImages.length, 2);
  assert.match(c.$('scanStatusBanner').textContent, /bad: ilegível/);
});

test('análise sequencial junta resultados de todas as fotografias e não repete as concluídas', async () => {
  const c = scanner();
  await c.handleImagesSelected([{ name: 'a' }, { name: 'b' }]);
  let active = 0, maximum = 0, calls = 0;
  c.analyzeSpinesImage = async ({ base64 }) => {
    calls++; active++; maximum = Math.max(maximum, active);
    await new Promise((resolve) => setImmediate(resolve));
    active--;
    return [result(base64)];
  };
  await c.handleAnalyzeSpines();
  assert.equal(maximum, 1);
  assert.equal(c.state.detectedSpines.length, 2);
  assert.deepEqual(Array.from(c.state.detectedSpines, (book) => book.photoName), ['a', 'b']);
  await c.handleAnalyzeSpines();
  assert.equal(calls, 2);
});

test('repetição recupera apenas falhas e preserva resultados já revistos', async () => {
  const c = scanner();
  await c.handleImagesSelected([{ name: 'a' }, { name: 'b' }, { name: 'c' }]);
  const called = [];
  let fail = true;
  c.analyzeSpinesImage = async ({ base64 }) => {
    called.push(base64);
    if (base64 === 'b' && fail) throw new Error('rede');
    return [result(base64)];
  };
  await c.handleAnalyzeSpines();
  assert.equal(c.state.detectedSpines.length, 2);
  c.state.detectedSpines[0].title = 'Corrigido';
  c.state.detectedSpines[0].selected = false;
  fail = false;
  await c.handleAnalyzeSpines();
  assert.deepEqual(called, ['a', 'b', 'c', 'b']);
  assert.equal(c.state.detectedSpines.length, 3);
  assert.equal(c.state.detectedSpines[0].title, 'Corrigido');
  assert.equal(c.state.detectedSpines[0].selected, false);
});

test('remover uma fotografia retira apenas os seus resultados', async () => {
  const c = scanner();
  await c.handleImagesSelected([{ name: 'a' }, { name: 'b' }]);
  await c.handleAnalyzeSpines();
  c.removeScanPhoto(c.state.scanImages[0].id);
  assert.equal(c.state.scanImages.length, 1);
  assert.equal(c.state.detectedSpines.length, 1);
  assert.equal(c.state.detectedSpines[0].title, 'b');
});

test('guardar preserva os resultados se falhar e liberta fotografias quando conclui', async () => {
  const c = scanner();
  await c.handleImagesSelected([{ name: 'a' }, { name: 'b' }]);
  await c.handleAnalyzeSpines();
  const save = c.saveBooksBatch;
  c.saveBooksBatch = async () => { throw new Error('erro ao guardar'); };
  await c.handleSaveDetectedBatch();
  assert.equal(c.state.scanImages.length, 2);
  assert.equal(c.state.detectedSpines.length, 2);
  assert.equal(c.state.scanBusy, false);
  c.saveBooksBatch = save;
  await c.handleSaveDetectedBatch();
  assert.equal(c.saved.length, 2);
  assert.equal(c.state.scanImages.length, 0);
  assert.equal(c.state.detectedSpines.length, 0);
});

test('guardar livros já detetados mantém fotografias adicionadas ainda por analisar', async () => {
  const c = scanner();
  await c.handleImagesSelected([{ name: 'a' }]);
  await c.handleAnalyzeSpines();
  await c.handleImagesSelected([{ name: 'b' }]);
  await c.handleSaveDetectedBatch();
  assert.equal(c.saved.length, 1);
  assert.equal(c.state.scanImages.length, 1);
  assert.equal(c.state.scanImages[0].name, 'b');
  await c.handleAnalyzeSpines();
  assert.equal(c.state.detectedSpines.length, 1);
  assert.equal(c.state.detectedSpines[0].title, 'b');
});

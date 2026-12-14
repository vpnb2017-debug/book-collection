import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const gistSource = await readFile(new URL('../js/services/gistSyncService.js', import.meta.url), 'utf8');
const { mergeLibraryData, pullFromGist } = await import(`data:text/javascript;base64,${Buffer.from(gistSource).toString('base64')}`);
const app = await readFile(new URL('../js/app.js', import.meta.url), 'utf8');
const syncSource = app.slice(app.indexOf('let syncRunning ='), app.indexOf('async function handleExportJson()'));
const book = (id, updatedAt, title = id) => ({ id, title, updatedAt });
const library = (books = [], deletedBooks = {}) => ({ books, shelves: [], deletedBooks });

function client(local = library(), remote = library()) {
  const saved = new Map([['bookcollection_gist_token', 'test'], ['bookcollection_gist_id', 'shared']]);
  const elements = new Map();
  const context = {
    local, remote, writes: [], reads: 0, state: {}, navigator: { onLine: true },
    localStorage: { getItem: (key) => saved.get(key), setItem: (key, value) => saved.set(key, value) },
    $: (id) => { if (!elements.has(id)) elements.set(id, {}); return elements.get(id); },
    APP_VERSION: 'v14', Date, Object, JSON, setTimeout, clearTimeout,
    renderShelfSelects() {}, renderLibrary() {}, renderStats() {}, showToast() {},
    async setMeta() {},
    async getAllBooks() { return context.local.books; },
    async getAllShelves() { return context.local.shelves; },
    async pullFromGist() { context.reads++; return structuredClone(context.remote); },
    async mergeRemoteDatabase(data, merge) { context.local = merge(context.local, data); return structuredClone(context.local); },
    async pushToGist({ payload }) { context.writes.push(payload); context.remote = structuredClone(payload); return { gistId: 'shared' }; },
    mergeLibraryData
  };
  vm.createContext(context);
  vm.runInContext(syncSource, context);
  return context;
}

test('mescla adições e conserva a edição mais recente', () => {
  const merged = mergeLibraryData(library([book('a', 2, 'novo'), book('b', 1)]), library([book('a', 1), book('c', 1)]));
  assert.equal(merged.books.length, 3);
  assert.equal(merged.books.find((b) => b.id === 'a').title, 'novo');
});

test('eliminação propaga-se sem ressuscitar cópias antigas', () => {
  const deleted = mergeLibraryData(library([], { a: 10 }), library([book('a', 5)]));
  assert.deepEqual(deleted.books, []);
  assert.deepEqual(mergeLibraryData(library([book('a', 5)]), deleted).books, []);
  assert.equal(mergeLibraryData(deleted, library([book('a', 11)])).books.length, 1);
});

test('cliente vazio recebe livros e não sobrescreve o Gist', async () => {
  const c = client(library(), library([book('a', 1)]));
  await c.synchronizeLibrary();
  assert.equal(c.local.books.length, 1);
  assert.equal(c.writes.length, 0);
});

test('adição, edição e eliminação locais são enviadas depois de mesclar', async () => {
  const c = client(library([book('a', 2, 'editado'), book('b', 1)], { c: 3 }), library([book('a', 1), book('c', 1), book('d', 1)]));
  await c.synchronizeLibrary();
  assert.equal(c.writes.length, 1);
  assert.deepEqual(c.remote.books.map((b) => b.id).sort(), ['a', 'b', 'd']);
  assert.equal(c.remote.books.find((b) => b.id === 'a').title, 'editado');
  assert.equal(c.remote.deletedBooks.c, 3);
});

test('offline preserva os dados e recupera na tentativa seguinte', async () => {
  const c = client(library([book('a', 1)]));
  c.navigator.onLine = false;
  await c.synchronizeLibrary();
  assert.equal(c.reads, 0);
  assert.equal(c.local.books.length, 1);
  c.navigator.onLine = true;
  await c.synchronizeLibrary();
  assert.equal(c.remote.books.length, 1);
});

test('falha de rede não apaga alterações e permite nova tentativa', async () => {
  const c = client(library([book('a', 1)]));
  const push = c.pushToGist;
  c.pushToGist = async () => { throw new Error('network'); };
  await c.synchronizeLibrary();
  assert.match(c.$('lastSyncInfo').textContent, /pendente/);
  assert.equal(c.local.books.length, 1);
  c.pushToGist = push;
  await c.synchronizeLibrary();
  assert.equal(c.writes.length, 1);
});

test('edição durante o envio provoca nova passagem sem pedidos sobrepostos', async () => {
  const c = client(library([book('a', 1)]));
  const push = c.pushToGist;
  let release;
  c.pushToGist = async (args) => {
    c.pushToGist = push;
    await new Promise((resolve) => { release = resolve; });
    return push(args);
  };
  const first = c.synchronizeLibrary();
  while (!release) await new Promise((resolve) => setImmediate(resolve));
  c.local.books.push(book('b', 2));
  const second = c.synchronizeLibrary();
  release();
  await Promise.all([first, second]);
  assert.equal(c.writes.length, 2);
  assert.equal(c.remote.books.length, 2);
});

test('backup truncado é descarregado por inteiro', async () => {
  const originalFetch = globalThis.fetch;
  const complete = library([book('a', 1)]);
  let count = 0;
  globalThis.fetch = async () => ++count === 1
    ? { ok: true, json: async () => ({ files: { 'bookcollection-data.json': { truncated: true, content: '{', raw_url: 'https://gist.githubusercontent.com/test/raw' } } }) }
    : { ok: true, text: async () => JSON.stringify(complete) };
  try {
    assert.deepEqual(await pullFromGist({ token: 'test', gistId: 'shared' }), complete);
    assert.equal(count, 2);
  } finally { globalThis.fetch = originalFetch; }
});

function startupClient(local, remote) {
  const c = client(local, remote);
  c.initTheme = () => {};
  c.restoreLibrarySort = () => {};
  c.bindEvents = () => { c.bound = true; };
  c.loadSettingsUI = async () => {};
  c.window = { addEventListener() {} };
  c.document = { addEventListener() {} };
  c.setInterval = () => {};
  c.$('appShell').inert = true;
  c.$('appShell').removeAttribute = () => {};
  c.$('startupStatus').hidden = false;
  c.renderLibrary = () => { c.displayed = structuredClone(c.state.books); };
  vm.runInContext(app.slice(app.indexOf('async function init()'), app.lastIndexOf('\ninit();')), c);
  return c;
}

test('arranque aguarda o Gist antes de mostrar dados ou permitir edição', async () => {
  const c = startupClient(library(), library([book('remote', 1)]));
  let release;
  const pull = c.pullFromGist;
  c.pullFromGist = async () => {
    await new Promise((resolve) => { release = resolve; });
    return pull();
  };
  const opening = c.init();
  while (!release) await new Promise((resolve) => setImmediate(resolve));
  assert.equal(c.displayed, undefined);
  assert.equal(c.bound, undefined);
  assert.equal(c.$('appShell').inert, true);
  assert.equal(c.$('startupStatus').hidden, false);
  release();
  await opening;
  assert.equal(c.displayed[0].id, 'remote');
  assert.equal(c.bound, true);
  assert.equal(c.$('appShell').inert, false);
  assert.equal(c.$('startupStatus').hidden, true);
});

test('arranque offline abre a biblioteca local sem tentar rede', async () => {
  const c = startupClient(library([book('local', 1)]), library());
  c.navigator.onLine = false;
  await c.init();
  assert.equal(c.reads, 0);
  assert.equal(c.displayed[0].id, 'local');
  assert.equal(c.$('appShell').inert, false);
});

test('falha no Gist durante o arranque permite usar os dados locais', async () => {
  const c = startupClient(library([book('local', 1)]), library());
  c.pullFromGist = async () => { throw new Error('network'); };
  await c.init();
  assert.equal(c.displayed[0].id, 'local');
  assert.match(c.$('lastSyncInfo').textContent, /pendente/);
  assert.equal(c.$('startupStatus').hidden, true);
});

test('arranque sem configuração abre localmente sem pedidos ao Gist', async () => {
  const c = startupClient(library([book('local', 1)]), library());
  c.localStorage.setItem('bookcollection_gist_token', '');
  await c.init();
  assert.equal(c.reads, 0);
  assert.equal(c.displayed[0].id, 'local');
  assert.equal(c.$('appShell').inert, false);
});

import {
  getAllBooks,
  saveBook,
  saveBooksBatch,
  deleteBook,
  getAllShelves,
  saveShelf,
  getMeta,
  setMeta,
  exportDatabase,
  importDatabase,
  mergeRemoteDatabase
} from './services/dbService.js?v=v15';
import { compressImageToBase64, analyzeSpinesImage, resolveGeminiModel } from './services/aiVisionService.js?v=v15';
import { searchBooks, enrichBookMetadata, fetchCoverAsBase64 } from './services/bookLookupService.js?v=v15';
import { pushToGist, pullFromGist, mergeLibraryData } from './services/gistSyncService.js?v=v15';
import { createCollectionExcel } from './services/excelExportService.js?v=v15';
import { buildCollectionStats, filterStatsBooks, statsGroups } from './services/statsService.js?v=v15';
import { sortBooks } from './services/bookSortService.js?v=v15';

const APP_VERSION = 'v15';

const STATUS_LABELS = {
  to_read: 'Por ler',
  reading: 'A ler',
  read: 'Lido'
};

const COVER_COLORS = [
  '#0f766e', '#1e3a8a', '#7c2d12', '#4c1d95', '#881337', '#065f46', '#92400e', '#334155'
];

const state = {
  books: [],
  shelves: [],
  viewMode: 'grid', // 'grid' | 'list'
  currentView: 'library',
  scanImages: [], // compressed photographs with per-image analysis status
  scanBusy: false,
  detectedSpines: [] // [{ selected, title, author, publisher, language, confidence }]
};

// DOM helpers
const $ = (id) => document.getElementById(id);

function showToast(message) {
  const el = $('toast');
  el.textContent = message;
  el.classList.remove('hidden');
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => el.classList.add('hidden'), 3200);
}

function escapeHtml(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function pickCoverColor(title = '') {
  let hash = 0;
  for (let i = 0; i < title.length; i++) {
    hash = (hash * 31 + title.charCodeAt(i)) | 0;
  }
  return COVER_COLORS[Math.abs(hash) % COVER_COLORS.length];
}

// Navigation
function switchView(viewName) {
  state.currentView = viewName;
  document.querySelectorAll('.view').forEach((v) => v.classList.remove('active'));
  $(`view-${viewName}`).classList.add('active');

  document.querySelectorAll('.nav-item').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.view === viewName);
  });

  if (viewName === 'stats') {
    renderStats();
  }
}

// Theme
function initTheme() {
  const saved = localStorage.getItem('bookcollection_theme') || 'light';
  document.body.classList.toggle('dark', saved === 'dark');
  $('btnThemeToggle').textContent = saved === 'dark' ? '☀️' : '🌙';
}

function toggleTheme() {
  const isDark = document.body.classList.toggle('dark');
  localStorage.setItem('bookcollection_theme', isDark ? 'dark' : 'light');
  $('btnThemeToggle').textContent = isDark ? '☀️' : '🌙';
}

// Shelves rendering
function renderShelfSelects() {
  const optionsHtml = state.shelves
    .map((s) => `<option value="${escapeHtml(s.name)}">${escapeHtml(s.name)}</option>`)
    .join('');

  const selectedShelves = ['filterShelf', 'bookShelf', 'batchDefaultShelf'].map((id) => [id, $(id).value]);
  $('filterShelf').innerHTML = `<option value="all">Todas as estantes</option>${optionsHtml}`;
  $('bookShelf').innerHTML = optionsHtml;
  $('batchDefaultShelf').innerHTML = optionsHtml;
  for (const [id, value] of selectedShelves) {
    if ([...$(id).options].some((option) => option.value === value)) $(id).value = value;
  }

  $('shelvesList').innerHTML = state.shelves
    .map((s) => `<span class="chip">${escapeHtml(s.name)}</span>`)
    .join('');
}

// Library rendering
function getFilteredBooks() {
  const q = $('searchInput').value.trim().toLowerCase();
  const status = $('filterStatus').value;
  const shelf = $('filterShelf').value;
  const sort = $('sortOrder').value;

  const filtered = state.books.filter((b) => {
    if (status === 'favorites' && !b.favorite) return false;
    if (status !== 'all' && status !== 'favorites' && b.status !== status) return false;
    if (shelf !== 'all' && b.shelf !== shelf) return false;

    if (q) {
      const hay = `${b.title || ''} ${b.author || ''} ${b.publisher || ''} ${b.isbn || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  return sortBooks(filtered, sort);
}

function restoreLibrarySort() {
  const saved = localStorage.getItem('bookcollection_sort_order');
  if ([...$('sortOrder').options].some((option) => option.value === saved)) $('sortOrder').value = saved;
}

function renderLibrary() {
  const container = $('booksContainer');
  const empty = $('emptyLibraryState');
  const meta = $('libraryMeta');
  const filtered = getFilteredBooks();

  meta.textContent = `${filtered.length} de ${state.books.length} livros`;
  container.className = state.viewMode === 'grid' ? 'books-grid' : 'books-list';

  if (state.books.length === 0) {
    container.innerHTML = '';
    empty.classList.remove('hidden');
    return;
  }

  empty.classList.add('hidden');
  if (filtered.length === 0) {
    container.innerHTML = '<p class="muted">Nenhum livro corresponde aos filtros atuais.</p>';
    return;
  }

  container.innerHTML = filtered.map((book) => {
    const coverSrc = book.coverBase64 || book.coverUrl;
    const coverHtml = coverSrc
      ? `<img src="${escapeHtml(coverSrc)}" alt="${escapeHtml(book.title)}" loading="lazy" />`
      : `<div class="generated-cover" style="background:${pickCoverColor(book.title)}">
           <span>${escapeHtml(book.title)}</span>
           <small>${escapeHtml(book.author || 'Autor desconhecido')}</small>
         </div>`;

    const statusBadge = `<span class="badge status-${book.status || 'to_read'}">${STATUS_LABELS[book.status] || 'Por ler'}</span>`;
    const favBadge = book.favorite ? '<span class="badge fav">★</span>' : '';
    const ratingBadge = book.rating > 0 ? `<span class="badge">${'★'.repeat(book.rating)}</span>` : '';

    return `
      <article class="book-card" data-id="${escapeHtml(book.id)}">
        <div class="book-cover">${coverHtml}</div>
        <div class="book-info">
          <div class="book-title">${escapeHtml(book.title)}</div>
          <div class="book-author">${escapeHtml(book.author || 'Autor desconhecido')}</div>
          <div class="book-badges">${statusBadge}${favBadge}${ratingBadge}</div>
        </div>
      </article>
    `;
  }).join('');

  container.querySelectorAll('.book-card').forEach((card) => {
    card.addEventListener('click', () => openBookModal(card.dataset.id));
  });
}

// Book Modal (Add / Edit / Online Search)
function updateModalCoverPreview(src) {
  const preview = $('bookCoverPreview');
  if (src) {
    preview.innerHTML = `<img src="${escapeHtml(src)}" alt="Capa" />`;
  } else {
    preview.textContent = '📖';
  }
}

function setModalCoverUrl(value) {
  $('bookForm').dataset.coverBase64 = '';
  $('bookCoverFile').value = '';
  updateModalCoverPreview(value);
}

function openBookModal(bookId = null) {
  const form = $('bookForm');
  form.reset();
  $('onlineSearchResults').classList.add('hidden');
  $('onlineSearchResults').innerHTML = '';
  $('onlineSearchInput').value = '';
  form.dataset.coverBase64 = '';

  if (bookId) {
    const book = state.books.find((b) => b.id === bookId);
    if (!book) return;
    $('bookModalTitle').textContent = 'Editar Livro';
    $('bookId').value = book.id;
    $('bookTitle').value = book.title || '';
    $('bookAuthor').value = book.author || '';
    $('bookPublisher').value = book.publisher || '';
    $('bookYear').value = book.publishedYear || '';
    $('bookPages').value = book.pageCount || '';
    $('bookIsbn').value = book.isbn || '';
    $('bookShelf').value = book.shelf || state.shelves[0]?.name || '';
    $('bookStatus').value = book.status || 'to_read';
    $('bookRating').value = String(book.rating || 0);
    $('bookFavorite').checked = Boolean(book.favorite);
    $('bookNotes').value = book.notes || '';
    $('bookCoverUrl').value = book.coverUrl || '';
    form.dataset.coverBase64 = book.coverBase64 || '';
    updateModalCoverPreview(book.coverBase64 || book.coverUrl);
    $('btnDeleteBook').classList.remove('hidden');
  } else {
    $('bookModalTitle').textContent = 'Adicionar Livro';
    $('bookId').value = '';
    $('bookShelf').value = state.shelves[0]?.name || '';
    $('bookStatus').value = 'to_read';
    $('bookRating').value = '0';
    updateModalCoverPreview('');
    $('btnDeleteBook').classList.add('hidden');
  }

  $('bookModal').classList.remove('hidden');
}

function closeBookModal() {
  $('bookModal').classList.add('hidden');
}

function handleWookSearch() {
  const title = $('bookTitle').value.trim();
  if (!title) {
    showToast('Preenche o título do livro para pesquisar na Wook.');
    return;
  }
  window.open(`https://www.wook.pt/pesquisa?keyword=${encodeURIComponent(title)}`, '_blank', 'noopener,noreferrer');
}

async function handleOnlineSearch() {
  const q = $('onlineSearchInput').value.trim();
  if (!q) return;

  const box = $('onlineSearchResults');
  box.classList.remove('hidden');
  box.innerHTML = '<p class="muted">A pesquisar...</p>';

  const results = await searchBooks(q);
  if (results.length === 0) {
    box.innerHTML = '<p class="muted">Sem resultados encontrados.</p>';
    return;
  }

  box.innerHTML = results.map((r, i) => `
    <div class="online-result-item" data-idx="${i}">
      ${r.coverUrl ? `<img src="${escapeHtml(r.coverUrl)}" alt="" />` : '<span>📖</span>'}
      <div>
        <strong>${escapeHtml(r.title)}</strong><br/>
        <small class="muted">${escapeHtml(r.author || 'Autor desconhecido')} ${r.publishedYear ? `(${escapeHtml(r.publishedYear)})` : ''}</small>
      </div>
    </div>
  `).join('');

  box.querySelectorAll('.online-result-item').forEach((el) => {
    el.addEventListener('click', () => {
      const item = results[Number(el.dataset.idx)];
      $('bookTitle').value = item.title;
      $('bookAuthor').value = item.author;
      $('bookPublisher').value = item.publisher;
      $('bookYear').value = item.publishedYear;
      $('bookPages').value = item.pageCount || '';
      $('bookIsbn').value = item.isbn;
      $('bookCoverUrl').value = item.coverUrl;
      setModalCoverUrl(item.coverUrl);
      if (!$('bookNotes').value && item.description) {
        $('bookNotes').value = item.description.slice(0, 400);
      }
      updateModalCoverPreview(item.coverUrl);
      box.classList.add('hidden');
    });
  });
}

async function handleSaveBookForm(e) {
  e.preventDefault();
  const id = $('bookId').value || undefined;
  const existing = id ? state.books.find((b) => b.id === id) : null;
  const coverUrl = $('bookCoverUrl').value.trim();
  if (coverUrl) {
    try {
      const url = new URL(coverUrl);
      if (url.protocol !== 'https:' || url.username || url.password) throw new Error();
      if (['www.wook.pt', 'wook.pt'].includes(url.hostname) && url.pathname.startsWith('/livro/')) {
        showToast('Cola o endereço da imagem da capa, não o link da página do livro.');
        return;
      }
    } catch {
      showToast('Introduz um endereço HTTPS válido para a imagem da capa.');
      return;
    }
  }
  let coverBase64 = $('bookForm').dataset.coverBase64 || '';

  if (coverUrl && coverUrl !== existing?.coverUrl) coverBase64 = '';

  await saveBook({
    ...existing,
    id,
    title: $('bookTitle').value.trim(),
    author: $('bookAuthor').value.trim(),
    publisher: $('bookPublisher').value.trim(),
    publishedYear: $('bookYear').value.trim(),
    pageCount: $('bookPages').value ? Number($('bookPages').value) : null,
    isbn: $('bookIsbn').value.trim(),
    shelf: $('bookShelf').value,
    status: $('bookStatus').value,
    rating: Number($('bookRating').value || 0),
    favorite: $('bookFavorite').checked,
    notes: $('bookNotes').value.trim(),
    coverUrl,
    coverBase64
  });

  state.books = await getAllBooks();
  renderLibrary();
  closeBookModal();
  showToast('Livro guardado!');
}

async function handleDeleteCurrentBook() {
  const id = $('bookId').value;
  if (!id) return;
  if (!confirm('Tens a certeza que queres apagar este livro da coleção?')) return;

  await deleteBook(id);
  state.books = await getAllBooks();
  renderLibrary();
  closeBookModal();
  showToast('Livro removido.');
}

// Spine Scanning Flow
function renderScanPhotos() {
  const pending = state.scanImages.filter((image) => image.status !== 'done').length;
  $('scanPreviewArea').classList.toggle('hidden', state.scanImages.length === 0);
  $('scanCaptureBox').classList.toggle('busy', state.scanBusy);
  $('cameraInput').disabled = state.scanBusy;
  $('galleryInput').disabled = state.scanBusy;
  $('btnClearScanPhotos').disabled = state.scanBusy;
  $('btnAnalyzeSpines').disabled = state.scanBusy || !pending;
  $('btnAnalyzeSpines').textContent = pending
    ? `✨ Analisar ${pending} ${pending === 1 ? 'fotografia' : 'fotografias'} com IA`
    : '✓ Fotografias analisadas';
  $('btnSaveDetectedBatch').disabled = state.scanBusy;
  $('scanResultsPanel').inert = state.scanBusy;
  $('scanPhotoCount').textContent = `${state.scanImages.length} ${state.scanImages.length === 1 ? 'fotografia' : 'fotografias'}`;
  $('scanPhotoList').innerHTML = state.scanImages.map((image, index) => {
    const label = image.status === 'done' ? `${image.count} livros detetados`
      : image.status === 'analyzing' ? 'A analisar…' : image.status === 'error' ? 'Erro — pode repetir a análise' : 'Por analisar';
    return `<div class="scan-photo">
      <img src="${escapeHtml(image.dataUrl)}" alt="Fotografia ${index + 1}" />
      <strong>${index + 1}. ${escapeHtml(image.name)}</strong>
      <small class="muted">${label}</small>
      ${image.error ? `<small class="scan-photo-error">${escapeHtml(image.error)}</small>` : ''}
      <button type="button" class="btn-secondary btn-compact" data-remove-photo="${image.id}" ${state.scanBusy ? 'disabled' : ''} aria-label="Remover fotografia ${index + 1}">Remover</button>
    </div>`;
  }).join('');
  $('scanPhotoList').querySelectorAll('[data-remove-photo]').forEach((button) => {
    button.addEventListener('click', () => removeScanPhoto(button.dataset.removePhoto));
  });
}

function removeScanPhoto(id) {
  if (state.scanBusy) return;
  state.scanImages = state.scanImages.filter((image) => image.id !== id);
  state.detectedSpines = state.detectedSpines.filter((book) => book.photoId !== id);
  renderScanPhotos();
  renderDetectedSpines();
  $('scanResultsPanel').classList.toggle('hidden', !state.detectedSpines.length);
  setScanStatus('Fotografia removida da lista de análise.');
}

function clearScanPhotos() {
  if (state.scanBusy) return;
  state.scanImages = [];
  state.detectedSpines = [];
  renderScanPhotos();
  renderDetectedSpines();
  $('scanResultsPanel').classList.add('hidden');
  $('scanStatusBanner').classList.add('hidden');
}

async function handleImagesSelected(files) {
  const selected = Array.from(files || []);
  if (!selected.length || state.scanBusy) return;
  state.scanBusy = true;
  renderScanPhotos();
  const errors = [];
  try {
    for (let index = 0; index < selected.length; index++) {
      const file = selected[index];
      setScanStatus(`A preparar fotografia ${index + 1} de ${selected.length}…`);
      try {
        const compressed = await compressImageToBase64(file);
        state.scanImages.push({ ...compressed, id: crypto.randomUUID(), name: file.name || 'Fotografia', status: 'pending', count: 0, error: '' });
      } catch (error) {
        errors.push(`${file.name || 'Fotografia'}: ${error.message}`);
      }
      renderScanPhotos();
    }
    setScanStatus(`${state.scanImages.length} fotografias na lista. Podes adicionar mais ou iniciar a análise.${errors.length ? ` Não foi possível preparar: ${errors.join('; ')}` : ''}`, errors.length > 0);
  } finally {
    state.scanBusy = false;
    renderScanPhotos();
  }
}

function setScanStatus(message, isError = false) {
  const banner = $('scanStatusBanner');
  banner.textContent = message;
  banner.classList.remove('hidden', 'error');
  if (isError) banner.classList.add('error');
}

async function handleAnalyzeSpines() {
  if (state.scanBusy) return;
  const pending = state.scanImages.filter((image) => image.status !== 'done');
  if (!pending.length) return;
  const provider = localStorage.getItem('bookcollection_ai_provider') || 'gemini';
  const apiKey = localStorage.getItem('bookcollection_ai_key') || '';
  const model = getConfiguredAiModel(provider);
  if (!apiKey) {
    setScanStatus('Configura primeiro a tua API Key nas Definições (separador ⚙️).', true);
    return;
  }
  state.scanBusy = true;
  renderScanPhotos();
  try {
    for (let index = 0; index < pending.length; index++) {
      const image = pending[index];
      image.status = 'analyzing';
      image.error = '';
      setScanStatus(`A analisar fotografia ${index + 1} de ${pending.length}: ${image.name}…`);
      renderScanPhotos();
      try {
        const spines = await analyzeSpinesImage({ base64: image.base64, mimeType: image.mimeType, provider, apiKey, model });
        image.status = 'done';
        image.count = spines.length;
        state.detectedSpines.push(...spines.map((book) => ({ ...book, selected: true, photoId: image.id, photoName: image.name })));
      } catch (error) {
        image.status = 'error';
        image.error = error.message;
      }
      renderScanPhotos();
      renderDetectedSpines();
      $('scanResultsPanel').classList.toggle('hidden', !state.detectedSpines.length);
    }
    const done = state.scanImages.filter((image) => image.status === 'done').length;
    const failed = state.scanImages.filter((image) => image.status === 'error').length;
    setScanStatus(`${done} de ${state.scanImages.length} fotografias analisadas · ${state.detectedSpines.length} livros detetados.${failed ? ` ${failed} fotografias falharam; carrega em Analisar para tentar novamente apenas essas fotografias.` : ''}${!state.detectedSpines.length && !failed ? ' Aproxima a câmara ou melhora a iluminação e adiciona novas fotografias.' : ''}`, failed > 0 || !state.detectedSpines.length);
  } finally {
    state.scanBusy = false;
    renderScanPhotos();
  }
}

function renderDetectedSpines() {
  $('detectedCount').textContent = String(state.detectedSpines.length);
  const list = $('detectedList');

  list.innerHTML = state.detectedSpines.map((item, idx) => `
    <div class="detected-item" data-idx="${idx}">
      <input type="checkbox" class="det-check" ${item.selected ? 'checked' : ''} aria-label="Selecionar livro" />
      <div>
        <div class="detected-fields">
          <input type="text" class="det-title" value="${escapeHtml(item.title)}" placeholder="Título" />
          <input type="text" class="det-author" value="${escapeHtml(item.author)}" placeholder="Autor" />
          <input type="text" class="det-publisher" value="${escapeHtml(item.publisher)}" placeholder="Editora" />
        </div>
        <span class="confidence-pill conf-${item.confidence}">
          Confiança: ${item.confidence === 'high' ? 'Alta' : item.confidence === 'low' ? 'Baixa' : 'Média'}
        </span>
        <small class="muted scan-photo-source">Fotografia: ${escapeHtml(item.photoName || 'Sem nome')}</small>
      </div>
    </div>
  `).join('');

  list.querySelectorAll('.detected-item').forEach((row) => {
    const idx = Number(row.dataset.idx);
    row.querySelector('.det-check').addEventListener('change', (e) => {
      state.detectedSpines[idx].selected = e.target.checked;
    });
    row.querySelector('.det-title').addEventListener('input', (e) => {
      state.detectedSpines[idx].title = e.target.value;
    });
    row.querySelector('.det-author').addEventListener('input', (e) => {
      state.detectedSpines[idx].author = e.target.value;
    });
    row.querySelector('.det-publisher').addEventListener('input', (e) => {
      state.detectedSpines[idx].publisher = e.target.value;
    });
  });
}

async function handleSaveDetectedBatch() {
  if (state.scanBusy) return;
  const chosen = state.detectedSpines.filter((s) => s.selected && s.title.trim());
  if (chosen.length === 0) {
    showToast('Seleciona pelo menos um livro.');
    return;
  }

  const enrich = $('chkEnrichMetadata').checked;
  const shelf = $('batchDefaultShelf').value || state.shelves[0]?.name || 'Estante Principal';
  const status = $('batchDefaultStatus').value || 'to_read';

  const btn = $('btnSaveDetectedBatch');
  state.scanBusy = true;
  renderScanPhotos();
  btn.disabled = true;
  setScanStatus(`A guardar ${chosen.length} livros${enrich ? ' e a obter capas/ISBN' : ''}...`);

  try {
    const booksToSave = [];
    for (let i = 0; i < chosen.length; i++) {
      const item = chosen[i];
      let meta = null;
      let coverBase64 = '';

      if (enrich) {
        meta = await enrichBookMetadata({ title: item.title, author: item.author });
        if (meta?.coverUrl) {
          coverBase64 = (await fetchCoverAsBase64(meta.coverUrl)) || '';
        }
      }

      booksToSave.push({
        title: item.title.trim(),
        author: item.author.trim() || meta?.author || '',
        publisher: item.publisher.trim() || meta?.publisher || '',
        publishedYear: meta?.publishedYear || '',
        pageCount: meta?.pageCount || null,
        isbn: meta?.isbn || '',
        notes: meta?.description ? meta.description.slice(0, 400) : '',
        coverUrl: meta?.coverUrl || '',
        coverBase64,
        shelf,
        status,
        rating: 0,
        favorite: false
      });
    }

    await saveBooksBatch(booksToSave);
    state.books = await getAllBooks();
    state.detectedSpines = [];
    state.scanImages = state.scanImages.filter((image) => image.status !== 'done');
    renderScanPhotos();
    $('scanResultsPanel').classList.add('hidden');
    if (state.scanImages.length) setScanStatus(`Livros guardados. ${state.scanImages.length} fotografias continuam disponíveis para análise.`);
    else $('scanStatusBanner').classList.add('hidden');
    renderLibrary();
    switchView('library');
    showToast(`${booksToSave.length} livros adicionados à estante!`);
  } catch (err) {
    setScanStatus(`Erro ao guardar lote: ${err.message}`, true);
  } finally {
    state.scanBusy = false;
    renderScanPhotos();
    btn.disabled = false;
  }
}

// Statistics
const STATS_FILTERS = { author: 'statsAuthorFilter', publisher: 'statsPublisherFilter', shelf: 'statsShelfFilter', status: 'statsStatusFilter' };

function renderStats() {
  const defaults = { author: 'Todos os autores', publisher: 'Todas as editoras', shelf: 'Todas as estantes' };
  for (const [field, label] of Object.entries(defaults)) {
    const select = $(STATS_FILTERS[field]);
    const previous = select.value;
    select.innerHTML = `<option value="">${label}</option>` + statsGroups(state.books, field)
      .map((group) => `<option value="${escapeHtml(group.key)}">${escapeHtml(group.label)} (${group.count})</option>`).join('');
    if ([...select.options].some((option) => option.value === previous)) select.value = previous;
  }
  const filters = Object.fromEntries(Object.entries(STATS_FILTERS).map(([field, id]) => [field, $(id).value]));
  filters.favorites = $('statsFavoritesFilter').checked;
  const books = filterStatsBooks(state.books, filters);
  const stats = buildCollectionStats(books);
  const format = (number) => number.toLocaleString('pt-PT');
  const percent = (count) => stats.total ? Math.round(count / stats.total * 100) : 0;
  $('statsScope').textContent = state.books.length
    ? `${stats.total} de ${state.books.length} livros${Object.values(filters).some(Boolean) ? ' — filtros aplicados' : ' — coleção completa'}`
    : 'Ainda não tens livros na coleção. Adiciona livros para começar a explorar o resumo.';
  const cards = [
    [format(stats.total), 'Livros', 'Na seleção atual'],
    [format(stats.read), 'Lidos', `${stats.completion}% da seleção`],
    [format(stats.reading), 'A ler', 'Leituras em curso'],
    [format(stats.toRead), 'Por ler', 'Lista de próximas leituras'],
    [format(stats.favorites), 'Favoritos', `${percent(stats.favorites)}% da seleção`],
    [format(stats.authorCount), 'Autores registados', 'Sem contar campos vazios'],
    [format(stats.publisherCount), 'Editoras', 'Sem contar campos vazios'],
    [format(stats.totalPages), 'Páginas na coleção', `${stats.pagesKnown} livros com páginas indicadas`],
    [format(stats.pagesRead), 'Páginas dos livros lidos', 'Soma das páginas indicadas'],
    [stats.averagePages === null ? '—' : format(stats.averagePages), 'Páginas por livro', 'Média dos livros com páginas indicadas'],
    [stats.averageRating === null ? '—' : `${stats.averageRating.toLocaleString('pt-PT', { maximumFractionDigits: 1 })} / 5`, 'Avaliação média', `${stats.ratedCount} livros avaliados`],
    [`${stats.catalogCompletion}%`, 'Catálogo preenchido', 'Capa, ISBN, autor, editora, ano e páginas']
  ];
  $('statsCards').innerHTML = cards.map(([value, label, note]) => `<div class="stat-card"><div class="stat-value">${value}</div><div class="stat-label">${label}</div><div class="stat-note">${note}</div></div>`).join('');

  const renderBars = (id, entries, field = '', showRead = false) => {
    if (!stats.total || !entries.length) { $(id).innerHTML = '<p class="muted">Sem livros nesta seleção.</p>'; return; }
    const bar = (entry) => {
      const content = `<div class="row-between"><span>${escapeHtml(entry.label)}</span><strong>${entry.count} · ${percent(entry.count)}%</strong></div>
        <div class="bar-track" aria-hidden="true"><div class="bar-fill" style="width:${percent(entry.count)}%"></div></div>
        ${showRead ? `<small class="muted">${entry.read} ${entry.read === 1 ? 'lido' : 'lidos'}</small>` : ''}`;
      return field ? `<button type="button" class="bar-row stats-filter-bar" data-stat-filter="${field}" data-stat-key="${escapeHtml(entry.key)}" title="Filtrar por ${escapeHtml(entry.label)}">${content}</button>` : `<div class="bar-row">${content}</div>`;
    };
    $(id).innerHTML = entries.slice(0, 8).map(bar).join('') + (entries.length > 8
      ? `<details class="stats-more"><summary>Ver mais (${entries.length - 8})</summary>${entries.slice(8).map(bar).join('')}</details>` : '');
  };
  renderBars('statsReading', stats.statuses, 'status');
  renderBars('statsAuthors', stats.authors, 'author', true);
  renderBars('statsPublishers', stats.publishers, 'publisher');
  renderBars('statsShelves', stats.shelves, 'shelf');
  renderBars('statsRatings', stats.ratings);
  renderBars('statsLengths', stats.lengths);
  renderBars('statsDecades', stats.decades);
  renderBars('statsLanguages', stats.languages);
  $('statsCoverage').innerHTML = stats.total ? stats.coverage.map((entry) => `<div class="bar-row">
    <div class="row-between"><span>${entry.label}</span><strong>${entry.missing} em falta</strong></div>
    <div class="bar-track" aria-hidden="true"><div class="bar-fill" style="width:${percent(entry.count)}%"></div></div>
    <small class="muted">${entry.count} de ${stats.total} preenchidos (${percent(entry.count)}%)</small></div>`).join('') : '<p class="muted">Sem livros nesta seleção.</p>';
  $('statsRecent').innerHTML = stats.recent.length ? stats.recent.map((book) => `<div>
    <strong>${escapeHtml(book.title || 'Sem título')}</strong>
    <small class="muted">${escapeHtml(book.author || 'Sem autor')} · ${new Date(Number(book.createdAt)).toLocaleDateString('pt-PT')}</small>
    </div>`).join('') : '<p class="muted">Sem datas de adição disponíveis nesta seleção.</p>';
  document.querySelectorAll('#view-stats [data-stat-filter]').forEach((button) => {
    button.addEventListener('click', () => {
      $(STATS_FILTERS[button.dataset.statFilter]).value = button.dataset.statKey;
      renderStats();
    });
  });
}

// Settings & Gist Sync
function getConfiguredAiModel(provider) {
  const stored = localStorage.getItem('bookcollection_ai_model') || '';
  const model = provider === 'openai' ? (stored || 'gpt-4o-mini') : resolveGeminiModel(stored);
  if (model !== stored) localStorage.setItem('bookcollection_ai_model', model);
  return model;
}

async function loadSettingsUI() {
  const provider = localStorage.getItem('bookcollection_ai_provider') || 'gemini';
  const model = getConfiguredAiModel(provider);
  const key = localStorage.getItem('bookcollection_ai_key') || '';
  const gistToken = localStorage.getItem('bookcollection_gist_token') || '';
  const gistId = (await getMeta('gistId')) || localStorage.getItem('bookcollection_gist_id') || '';
  const lastSync = await getMeta('lastSyncAt');

  $('cfgAiProvider').value = provider;
  $('cfgAiModel').value = model;
  $('cfgAiKey').value = key;
  $('cfgGistToken').value = gistToken;
  $('cfgGistId').value = gistId;
  $('lastSyncInfo').textContent = lastSync
    ? `Última sincronização: ${new Date(lastSync).toLocaleString('pt-PT')}`
    : 'Última sincronização: nunca';
}

function saveAiSettings() {
  const provider = $('cfgAiProvider').value;
  const inputModel = $('cfgAiModel').value.trim();
  const model = provider === 'openai' ? (inputModel || 'gpt-4o-mini') : resolveGeminiModel(inputModel);
  $('cfgAiModel').value = model;
  const key = $('cfgAiKey').value.trim();

  localStorage.setItem('bookcollection_ai_provider', provider);
  localStorage.setItem('bookcollection_ai_model', model);
  localStorage.setItem('bookcollection_ai_key', key);
  showToast('Configuração de IA guardada!');
}

let syncRunning = null;
let syncRequested = false;
let syncTimer;

function saveSyncSettings() {
  const token = $('cfgGistToken').value.trim();
  const gistId = $('cfgGistId').value.trim();
  localStorage.setItem('bookcollection_gist_token', token);
  localStorage.setItem('bookcollection_gist_id', gistId);
  return { token, gistId };
}

function scheduleSync() {
  clearTimeout(syncTimer);
  syncRequested = true;
  syncTimer = setTimeout(() => { void synchronizeLibrary(); }, 800);
}

async function synchronizeLibrary({ create = false, notify = false, render = true } = {}) {
  if (syncRunning) {
    syncRequested = true;
    return syncRunning;
  }
  const token = localStorage.getItem('bookcollection_gist_token') || '';
  let gistId = localStorage.getItem('bookcollection_gist_id') || '';
  const status = $('lastSyncInfo');
  if (!token || (!gistId && !create)) {
    if (notify) showToast('Preenche o token e o Gist ID, ou usa Enviar para Gist para criar um Gist.');
    return;
  }
  if (!navigator.onLine) {
    status.textContent = 'Sem ligação. As alterações estão guardadas neste dispositivo e serão sincronizadas quando a ligação regressar.';
    return;
  }
  syncRunning = (async () => {
    try {
      do {
        syncRequested = false;
        status.textContent = 'A sincronizar automaticamente…';
        const remote = gistId ? await pullFromGist({ token, gistId }) : { books: [], shelves: [], deletedBooks: {} };
        if (token !== localStorage.getItem('bookcollection_gist_token') || gistId !== (localStorage.getItem('bookcollection_gist_id') || '')) {
          throw new Error('As definições de sincronização foram alteradas. Tenta novamente.');
        }
        const merged = await mergeRemoteDatabase(remote, mergeLibraryData);
        const canonical = (data) => JSON.stringify({
          books: [...(data.books || [])].sort((a, b) => a.id.localeCompare(b.id)),
          shelves: [...(data.shelves || [])].sort((a, b) => a.id.localeCompare(b.id)),
          deletedBooks: Object.entries(data.deletedBooks || {}).sort(([a], [b]) => a.localeCompare(b))
        });
        if (!gistId || canonical(merged) !== canonical(remote)) {
          const result = await pushToGist({ token, gistId, payload: {
            version: APP_VERSION, exportedAt: new Date().toISOString(), ...merged
          } });
          gistId = result.gistId;
          localStorage.setItem('bookcollection_gist_id', gistId);
          $('cfgGistId').value = gistId;
          await setMeta('gistId', gistId);
        }
        if (render) {
          state.books = await getAllBooks();
          state.shelves = await getAllShelves();
          renderShelfSelects();
          renderLibrary();
          if (state.currentView === 'stats') renderStats();
        }
        await setMeta('gistId', gistId);
        await setMeta('lastSyncAt', Date.now());
      } while (syncRequested && navigator.onLine);
      status.textContent = `Última sincronização: ${new Date().toLocaleString('pt-PT')} — automática ativa`;
      if (notify) showToast(`Sincronizado! ${state.books.length} livros na coleção.`);
    } catch (err) {
      status.textContent = `Sincronização pendente: ${err.message}. Nova tentativa automática com a app aberta.`;
      if (notify) showToast(`Erro na sincronização: ${err.message}`);
    } finally {
      syncRunning = null;
    }
  })();
  return syncRunning;
}

async function handleGistPush() {
  saveSyncSettings();
  await synchronizeLibrary({ create: true, notify: true });
}

async function handleGistPull() {
  saveSyncSettings();
  await synchronizeLibrary({ notify: true });
}

async function handleExportJson() {
  const dbData = await exportDatabase();
  const payload = {
    version: APP_VERSION,
    exportedAt: new Date().toISOString(),
    ...dbData
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `bookcollection-backup-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

async function handleExportExcel() {
  const button = $('btnExportExcel');
  button.disabled = true;
  try {
    const books = await getAllBooks();
    const blob = createCollectionExcel(books);
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `bookcollection-colecao-${new Date().toISOString().slice(0, 10)}.xlsx`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    showToast(`Exportação Excel preparada: ${books.length} livros.`);
  } catch (error) {
    showToast(`Erro ao exportar Excel: ${error.message}`);
  } finally {
    button.disabled = false;
  }
}

async function handleImportJson(file) {
  if (!file) return;
  try {
    const text = await file.text();
    const data = JSON.parse(text);
    await importDatabase(data);
    scheduleSync();
    state.books = await getAllBooks();
    state.shelves = await getAllShelves();
    renderShelfSelects();
    renderLibrary();
    showToast(`Backup importado (${state.books.length} livros).`);
  } catch (err) {
    showToast(`Erro ao importar: ${err.message}`);
  }
}

// Event Wiring & Init
function bindEvents() {
  document.querySelectorAll('.nav-item').forEach((btn) => {
    btn.addEventListener('click', () => switchView(btn.dataset.view));
  });

  $('btnThemeToggle').addEventListener('click', toggleTheme);
  $('btnQuickAdd').addEventListener('click', () => openBookModal(null));
  $('btnEmptyManual').addEventListener('click', () => openBookModal(null));
  $('btnEmptyScan').addEventListener('click', () => switchView('scan'));

  $('searchInput').addEventListener('input', renderLibrary);
  $('filterStatus').addEventListener('change', renderLibrary);
  $('filterShelf').addEventListener('change', renderLibrary);
  $('sortOrder').addEventListener('change', () => {
    localStorage.setItem('bookcollection_sort_order', $('sortOrder').value);
    renderLibrary();
  });
  $('btnViewMode').addEventListener('click', () => {
    state.viewMode = state.viewMode === 'grid' ? 'list' : 'grid';
    $('btnViewMode').textContent = state.viewMode === 'grid' ? '☰ Lista' : '▦ Grelha';
    renderLibrary();
  });

  // Modal
  $('btnCloseBookModal').addEventListener('click', closeBookModal);
  $('btnCancelBook').addEventListener('click', closeBookModal);
  $('bookModalBackdrop').addEventListener('click', closeBookModal);
  $('btnOnlineSearch').addEventListener('click', handleOnlineSearch);
  $('btnWookSearch').addEventListener('click', handleWookSearch);
  $('onlineSearchInput').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      handleOnlineSearch();
    }
  });
  $('bookCoverUrl').addEventListener('input', (e) => setModalCoverUrl(e.target.value.trim()));
  $('bookCoverFile').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const compressed = await compressImageToBase64(file, 800, 0.82);
    $('bookCoverUrl').value = '';
    $('bookForm').dataset.coverBase64 = compressed.dataUrl;
    updateModalCoverPreview(compressed.dataUrl);
  });
  $('bookForm').addEventListener('submit', handleSaveBookForm);
  $('btnDeleteBook').addEventListener('click', handleDeleteCurrentBook);

  // Scan
  ['cameraInput', 'galleryInput'].forEach((id) => $(id).addEventListener('change', (event) => {
    const files = Array.from(event.target.files || []);
    event.target.value = '';
    void handleImagesSelected(files);
  }));
  $('btnClearScanPhotos').addEventListener('click', clearScanPhotos);
  $('btnAnalyzeSpines').addEventListener('click', handleAnalyzeSpines);
  $('btnSelectAllDetected').addEventListener('click', () => {
    state.detectedSpines.forEach((s) => { s.selected = true; });
    renderDetectedSpines();
  });
  $('btnDeselectAllDetected').addEventListener('click', () => {
    state.detectedSpines.forEach((s) => { s.selected = false; });
    renderDetectedSpines();
  });
  $('btnSaveDetectedBatch').addEventListener('click', handleSaveDetectedBatch);

  // Settings
  $('cfgAiProvider').addEventListener('change', (e) => {
    $('cfgAiModel').value = e.target.value === 'openai' ? 'gpt-4o-mini' : 'gemini-3.5-flash-lite';
  });
  $('btnSaveAiConfig').addEventListener('click', saveAiSettings);
  $('btnAddShelf').addEventListener('click', async () => {
    const name = $('newShelfName').value.trim();
    if (!name) return;
    await saveShelf(name);
    $('newShelfName').value = '';
    state.shelves = await getAllShelves();
    renderShelfSelects();
    showToast('Estante adicionada!');
  });
  $('btnSaveSyncConfig').addEventListener('click', () => {
    saveSyncSettings();
    void synchronizeLibrary({ notify: true });
  });
  $('btnGistPush').addEventListener('click', handleGistPush);
  $('btnGistPull').addEventListener('click', handleGistPull);
  $('btnExportJson').addEventListener('click', handleExportJson);
  $('btnExportExcel').addEventListener('click', handleExportExcel);
  [...Object.values(STATS_FILTERS), 'statsFavoritesFilter'].forEach((id) => $(id).addEventListener('change', renderStats));
  $('btnResetStatsFilters').addEventListener('click', () => {
    Object.values(STATS_FILTERS).forEach((id) => { $(id).value = ''; });
    $('statsFavoritesFilter').checked = false;
    renderStats();
  });
  $('importJsonInput').addEventListener('change', (e) => handleImportJson(e.target.files?.[0]));
}

async function init() {
  initTheme();
  restoreLibrarySort();
  try {
    await loadSettingsUI();
    $('startupStatus').textContent = 'A sincronizar a biblioteca…';
    await synchronizeLibrary({ render: false });
    state.shelves = await getAllShelves();
    state.books = await getAllBooks();
    renderShelfSelects();
    renderLibrary();
    bindEvents();
  } finally {
    $('appShell').inert = false;
    $('appShell').removeAttribute('aria-busy');
    $('startupStatus').hidden = true;
  }
  window.addEventListener('bookcollection-change', scheduleSync);
  window.addEventListener('online', scheduleSync);
  window.addEventListener('offline', () => {
    $('lastSyncInfo').textContent = 'Sem ligação. As alterações ficam guardadas neste dispositivo.';
  });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) scheduleSync();
  });
  window.addEventListener('storage', (event) => {
    if (event.key?.startsWith('bookcollection_gist_')) scheduleSync();
  });
  setInterval(() => { if (!document.hidden) scheduleSync(); }, 30000);
}

init();

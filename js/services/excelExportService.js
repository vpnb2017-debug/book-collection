const FIELDS = [
  ['id', 'ID'], ['title', 'Título'], ['author', 'Autor'], ['publisher', 'Editora'],
  ['publishedYear', 'Ano de publicação'], ['pageCount', 'Páginas'], ['isbn', 'ISBN'],
  ['shelf', 'Estante'], ['status', 'Estado de leitura'], ['rating', 'Avaliação'],
  ['favorite', 'Favorito'], ['notes', 'Notas / Sinopse'], ['description', 'Descrição'],
  ['categories', 'Categorias'], ['language', 'Idioma'], ['confidence', 'Confiança'],
  ['coverUrl', 'URL da capa'], ['coverBase64', 'Imagem da capa (Base64)'],
  ['createdAt', 'Criação (timestamp)'], ['updatedAt', 'Última alteração (timestamp)']
];
const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

function escapeXml(value) {
  return String(value).replace(/_x[\da-f]{4}_/gi, (match) => `_x005F_${match.slice(1)}`)
    .replace(/[\u0000-\u0008\u000B-\u001F\uFFFE\uFFFF]/g, (char) => `_x${char.charCodeAt(0).toString(16).padStart(4, '0')}_`)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function columnName(index) {
  let name = '';
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) name = String.fromCharCode(65 + (n - 1) % 26) + name;
  return name;
}

function cell(value, reference, header = false) {
  const style = header ? ' s="1"' : '';
  if (value === null || value === undefined) return `<c r="${reference}"${style}/>`;
  if (typeof value === 'boolean') return `<c r="${reference}" t="b"${style}><v>${Number(value)}</v></c>`;
  if (typeof value === 'number' && Number.isFinite(value) && Math.abs(value) < 1e15) {
    return `<c r="${reference}"${style}><v>${value}</v></c>`;
  }
  // Inline strings keep ISBNs and text beginning with '=' as text, never formulas.
  return `<c r="${reference}" t="inlineStr"${style}><is><t xml:space="preserve">${escapeXml(value)}</t></is></c>`;
}

function worksheet(rows) {
  if (rows.length > 1048576 || rows[0].length > 16384) throw new Error('A coleção excede os limites de uma folha Excel.');
  const last = `${columnName(rows[0].length - 1)}${rows.length}`;
  return `${XML}<worksheet xmlns="${MAIN}"><dimension ref="A1:${last}"/>
    <sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>
    <cols>${rows[0].map((_, index) => `<col min="${index + 1}" max="${index + 1}" width="26" customWidth="1"/>`).join('')}</cols>
    <sheetData>${rows.map((row, index) => `<row r="${index + 1}">${row.map((value, col) => cell(value, `${columnName(col)}${index + 1}`, index === 0)).join('')}</row>`).join('')}</sheetData>
    <autoFilter ref="A1:${last}"/></worksheet>`;
}

function chunks(text) {
  const result = [];
  let current = '', lines = 0;
  for (const char of text) {
    if (current.length + char.length > 32000 || (char === '\n' && lines === 250)) {
      result.push(current); current = ''; lines = 0;
    }
    current += char;
    if (char === '\n') lines++;
  }
  result.push(current);
  return result;
}

const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, value) => {
  for (let bit = 0; bit < 8; bit++) value = (value >>> 1) ^ ((value & 1) ? 0xedb88320 : 0);
  return value >>> 0;
});

// Small, uncompressed ZIP writer: creates a real XLSX package without a dependency or CDN.
function zip(files) {
  const encoder = new TextEncoder();
  const parts = [], directory = [];
  let offset = 0, directorySize = 0;
  for (const [path, content] of files) {
    const name = encoder.encode(path), data = encoder.encode(content);
    let crc = 0xffffffff;
    for (const byte of data) crc = (crc >>> 8) ^ CRC_TABLE[(crc ^ byte) & 255];
    crc = (crc ^ 0xffffffff) >>> 0;
    const header = new Uint8Array(30 + name.length);
    const view = new DataView(header.buffer);
    view.setUint32(0, 0x04034b50, true); view.setUint16(4, 20, true);
    view.setUint16(12, 33, true); view.setUint32(14, crc, true);
    view.setUint32(18, data.length, true); view.setUint32(22, data.length, true);
    view.setUint16(26, name.length, true); header.set(name, 30);
    const central = new Uint8Array(46 + name.length);
    const cv = new DataView(central.buffer);
    cv.setUint32(0, 0x02014b50, true); cv.setUint16(4, 20, true); cv.setUint16(6, 20, true);
    cv.setUint16(14, 33, true); cv.setUint32(16, crc, true);
    cv.setUint32(20, data.length, true); cv.setUint32(24, data.length, true);
    cv.setUint16(28, name.length, true); cv.setUint32(42, offset, true); central.set(name, 46);
    parts.push(header, data); directory.push(central);
    offset += header.length + data.length; directorySize += central.length;
    if (offset + directorySize > 0xffffffff) throw new Error('A exportação excede o tamanho suportado.');
  }
  const end = new Uint8Array(22), ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true); ev.setUint16(8, files.length, true); ev.setUint16(10, files.length, true);
  ev.setUint32(12, directorySize, true); ev.setUint32(16, offset, true);
  return new Blob([...parts, ...directory, end], { type: MIME });
}

export function createCollectionExcel(books) {
  const known = new Set(FIELDS.map(([key]) => key));
  const extra = [...new Set(books.flatMap((book) => Object.keys(book)))].filter((key) => !known.has(key)).sort();
  const fields = [...FIELDS, ...extra.map((key) => [key, key])];
  const overflow = [['Linha na Coleção', 'Campo', 'Parte', 'Conteúdo (juntar as partes pela ordem)']];
  const rows = [fields.map(([, label]) => label)];
  books.forEach((book, index) => {
    rows.push(fields.map(([key]) => {
      let value = book[key];
      if (value === undefined || value === null) return null;
      if (key === 'isbn') value = String(value);
      if (typeof value === 'object') value = JSON.stringify(value);
      if (typeof value !== 'string') return value;
      const parts = chunks(value);
      if (parts.length === 1) return value;
      parts.forEach((part, partIndex) => overflow.push([index + 2, key, partIndex + 1, part]));
      return `Conteúdo completo na folha Valores longos (${parts.length} partes; linha ${index + 2}, campo ${key}).`;
    }));
  });
  const sheets = [
    { name: 'Coleção', rows },
    { name: 'Campos', rows: [['Coluna', 'Campo guardado'], ...fields.map(([key, label]) => [label, key]),
      ['Datas', 'createdAt e updatedAt: milissegundos desde 1970-01-01 UTC.'],
      ['Estados', 'to_read = Por ler; reading = A ler; read = Lido.'],
      ['Textos longos', 'Valores que excedem os limites de uma célula são conservados na folha Valores longos.'],
      ['Capas', 'URLs e dados Base64 são exportados como texto. As imagens não são incorporadas.']] }
  ];
  if (overflow.length > 1) sheets.push({ name: 'Valores longos', rows: overflow });
  const files = [
    ['[Content_Types].xml', `${XML}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`],
    ['_rels/.rels', `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ['xl/workbook.xml', `${XML}<workbook xmlns="${MAIN}" xmlns:r="${REL}"><sheets>${sheets.map((sheet, i) => `<sheet name="${escapeXml(sheet.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`],
    ['xl/_rels/workbook.xml.rels', `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${REL}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="styles" Type="${REL}/styles" Target="styles.xml"/></Relationships>`],
    ['xl/styles.xml', `${XML}<styleSheet xmlns="${MAIN}"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><color rgb="FFFFFFFF"/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF1E293B"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`],
    ...sheets.map((sheet, i) => [`xl/worksheets/sheet${i + 1}.xml`, worksheet(sheet.rows)])
  ];
  return zip(files);
}

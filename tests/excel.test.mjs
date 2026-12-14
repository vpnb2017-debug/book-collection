import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, writeFile, mkdtemp, unlink, rmdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

const source = await readFile(new URL('../js/services/excelExportService.js', import.meta.url), 'utf8');
const { createCollectionExcel } = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);

// Python's independent ZIP/XML readers validate the package, checksums and cell values.
async function readWorkbook(books) {
  const folder = await mkdtemp(join(tmpdir(), 'bookcollection-excel-'));
  const file = join(folder, 'collection.xlsx');
  try {
    const blob = createCollectionExcel(books);
    assert.equal(blob.type, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    await writeFile(file, Buffer.from(await blob.arrayBuffer()));
    const result = spawnSync('python', ['-c', `
import sys, zipfile, json, xml.etree.ElementTree as ET
ns={'m':'http://schemas.openxmlformats.org/spreadsheetml/2006/main'}
with zipfile.ZipFile(sys.argv[1]) as z:
 assert z.testzip() is None
 for name in z.namelist(): ET.fromstring(z.read(name))
 sheets={}
 workbook=ET.fromstring(z.read('xl/workbook.xml'))
 for i, sheet in enumerate(workbook.find('m:sheets', ns)):
  doc=ET.fromstring(z.read('xl/worksheets/sheet'+str(i+1)+'.xml'))
  rows=[]
  for row in doc.find('m:sheetData',ns):
   values=[]
   for c in row:
    assert c.find('m:f', ns) is None
    t=c.get('t'); v=c.find('m:v',ns)
    if t=='inlineStr': value=c.find('m:is/m:t',ns).text or ''
    elif t=='b': value=v.text=='1'
    elif v is not None: value=float(v.text)
    else: value=None
    values.append(value)
   rows.append(values)
  sheets[sheet.get('name')]=rows
 print(json.dumps(sheets))
`, file], { encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
    return JSON.parse(result.stdout);
  } finally {
    await unlink(file).catch(() => {});
    await rmdir(folder);
  }
}

test('XLSX válido exporta todos os livros, tipos e campos adicionais', async () => {
  const sheets = await readWorkbook([
    { id: 'a', title: 'Eça & <Outros>', isbn: '0012345678901', notes: '=1+1\nUma nota', pageCount: 123, favorite: false, rating: 0, language: 'pt', custom: { original: 'edição' } },
    { id: 'b', title: 'Outro livro', favorite: true, coverUrl: 'https://example.com/capa.jpg' }
  ]);
  const rows = sheets['Coleção'];
  assert.equal(rows.length, 3);
  const record = Object.fromEntries(rows[0].map((key, index) => [key, rows[1][index]]));
  assert.equal(record.Título, 'Eça & <Outros>');
  assert.equal(record.ISBN, '0012345678901');
  assert.equal(record['Notas / Sinopse'], '=1+1\nUma nota');
  assert.equal(record.Páginas, 123);
  assert.equal(record.Favorito, false);
  assert.equal(record.Avaliação, 0);
  assert.equal(record.custom, '{"original":"edição"}');
  assert.ok(sheets.Campos.some((row) => row[1] === 'custom'));
});

test('Base64 e textos longos são preservados sem ultrapassar os limites de célula', async () => {
  const cover = 'data:image/jpeg;base64,' + 'a'.repeat(70000);
  const notes = 'linha\n'.repeat(600) + 'fim 😀';
  const sheets = await readWorkbook([{ id: 'a', title: 'Livro', coverBase64: cover, notes }]);
  const overflow = sheets['Valores longos'].slice(1);
  for (const [field, expected] of [['coverBase64', cover], ['notes', notes]]) {
    const parts = overflow.filter((row) => row[1] === field).sort((a, b) => a[2] - b[2]);
    assert.equal(parts.map((row) => row[3]).join(''), expected);
    assert.ok(parts.every((row) => row[3].length <= 32767 && row[3].split('\n').length <= 254));
  }
});

test('coleção vazia gera um Excel válido com todos os cabeçalhos', async () => {
  const sheets = await readWorkbook([]);
  assert.equal(sheets['Coleção'].length, 1);
  assert.ok(sheets['Coleção'][0].includes('ISBN'));
  assert.ok(sheets['Coleção'][0].includes('URL da capa'));
});

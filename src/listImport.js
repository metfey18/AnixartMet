const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const { dialog } = require('electron');
const {
  normalizeStatus,
  normalizeScore,
  parseImportContent,
  fetchProfileList,
  enrichLibMetadata,
} = require('./listImportCore');

const MAX_IMPORT_BYTES = 25 * 1024 * 1024;

async function pickAndReadImportFile(win, defaultStatus = 3) {
  const { canceled, filePaths } = await dialog.showOpenDialog(win, {
    title: 'Выберите файл со списком аниме',
    properties: ['openFile'],
    filters: [
      { name: 'Списки аниме (JSON, XML, XML.GZ, CSV, TXT)', extensions: ['json', 'xml', 'gz', 'csv', 'tsv', 'txt'] },
      { name: 'Все файлы', extensions: ['*'] },
    ],
  });
  if (canceled || !filePaths?.length) return { canceled: true };

  const filePath = filePaths[0];
  const stat = fs.statSync(filePath);
  if (stat.size > MAX_IMPORT_BYTES) {
    throw new Error('Файл слишком большой (максимум 25 МБ).');
  }

  let buf = fs.readFileSync(filePath);
  const fileName = path.basename(filePath);
  if (/\.gz$/i.test(fileName)) {
    buf = zlib.gunzipSync(buf, { maxOutputLength: MAX_IMPORT_BYTES });
  }
  const rawText = buf.toString('utf8');
  const parsed = parseImportContent(rawText, fileName.replace(/\.gz$/i, ''), defaultStatus);
  return {
    canceled: false,
    fileName,
    ...parsed,
  };
}

async function saveUnmatchedReport(win, lines) {
  const { canceled, filePath } = await dialog.showSaveDialog(win, {
    title: 'Сохранить список ненайденных тайтлов',
    defaultPath: 'anixartmet-unmatched.txt',
    filters: [{ name: 'Текстовый файл', extensions: ['txt'] }],
  });
  if (canceled || !filePath) return { canceled: true };
  const text = (Array.isArray(lines) ? lines : []).join('\r\n');
  fs.writeFileSync(filePath, '\uFEFF' + text, 'utf8');
  return { canceled: false, filePath };
}

module.exports = {
  normalizeStatus,
  normalizeScore,
  parseImportContent,
  fetchProfileList,
  enrichLibMetadata,
  pickAndReadImportFile,
  saveUnmatchedReport,
};

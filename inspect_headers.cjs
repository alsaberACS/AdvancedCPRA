
const XLSX = require('xlsx');
const fs = require('fs');

const filename = 'attached_assets/stats_for_Dr_Nada_(dont_open_pls)(32)_1766943200677.xlsx';

try {
  const workbook = XLSX.readFile(filename);
  const sheetName = workbook.SheetNames[0];
  const sheet = workbook.Sheets[sheetName];
  const headers = [];
  const range = XLSX.utils.decode_range(sheet['!ref']);
  const C = range.s.c;
  const R = range.s.r;

  for(let C = range.s.c; C <= range.e.c; ++C) {
    const cell = sheet[XLSX.utils.encode_cell({c:C, r:R})];
    if(cell && cell.v) headers.push(cell.v);
  }

  console.log(JSON.stringify(headers, null, 2));

} catch (e) {
  console.error(e);
}

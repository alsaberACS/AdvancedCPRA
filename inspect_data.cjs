
const XLSX = require('xlsx');

const filename = 'attached_assets/stats_for_Dr_Nada_(dont_open_pls)(32)_1766943200677.xlsx';

try {
  const workbook = XLSX.readFile(filename);
  const sheetName = workbook.SheetNames[0];
  const sheet = workbook.Sheets[sheetName];
  
  const data = XLSX.utils.sheet_to_json(sheet, {header: 1}); // Array of arrays
  
  // Print first 10 rows
  console.log(JSON.stringify(data.slice(0, 10), null, 2));

} catch (e) {
  console.error(e);
}

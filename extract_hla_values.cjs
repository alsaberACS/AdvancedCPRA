
const XLSX = require('xlsx');
const fs = require('fs');

const filename = 'attached_assets/stats_for_Dr_Nada_(dont_open_pls)(32)_1766943200677.xlsx';

const lociConfig = {
  'A': ['HLA A SET1', 'HLA A SET12'],
  'B': ['HLA B SET1', 'HLA B SET2'],
  'C': ['HLA C SET1', 'HLA C SET2'],
  'DRB1': ['HLA DRB1 SET1', 'HLA DRB1 SET 2'],
  'DRB3': ['HLA DRB3 SET1', 'HLA DRB3 SET2'],
  'DRB4': ['HLA DRB4 SET1', 'HLA DRB4 SET2'],
  'DRB5': ['HLA DRB5 SET1', 'HLA DRB5 SET2'],
  'DQB1': ['HLA DQB1 SET1', 'HLA DQB1 SET2'],
  'DQA1': ['HLA DQA1 SET1', 'HLA DQA1 SET2'],
  'DPA1': ['HLA DPA1 SET1', 'HLA DPA1 SET2'],
  'DPB1': ['HLA DPB1 SET1', 'HLA DPB1 SET2']
};

try {
  const workbook = XLSX.readFile(filename);
  const sheetName = workbook.SheetNames[0];
  const sheet = workbook.Sheets[sheetName];
  
  // Convert sheet to JSON
  const data = XLSX.utils.sheet_to_json(sheet);
  
  const result = {};

  for (const [locus, columns] of Object.entries(lociConfig)) {
    const uniqueValues = new Set();
    
    data.forEach(row => {
      columns.forEach(col => {
        const val = row[col];
        if (val !== undefined && val !== null && val !== '') {
          // Normalize value: convert to string and trim
          let cleanVal = String(val).trim();
          // Add to set
          uniqueValues.add(cleanVal);
        }
      });
    });
    
    // Sort logically: numeric if possible, else alphabetical
    const sortedValues = Array.from(uniqueValues).sort((a, b) => {
      // Try to parse as float for comparison
      const numA = parseFloat(a);
      const numB = parseFloat(b);
      
      const isNumA = !isNaN(numA) && String(numA) === a.replace(/^0+/, ''); // Check if it looks like a number (ignoring leading zeros for parsing check)
      // Actually simpler: just use alphanumeric sort with numeric option
      return a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
    });
    
    result[locus] = sortedValues;
  }

  console.log(JSON.stringify(result, null, 2));

} catch (e) {
  console.error(e);
}

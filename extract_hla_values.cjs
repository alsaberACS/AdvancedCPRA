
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
    
    // We expect exactly two columns per locus for this specific format "val1:val2"
    const col1 = columns[0];
    const col2 = columns[1];

    data.forEach(row => {
      let v1 = row[col1];
      let v2 = row[col2];
      
      let hasV1 = (v1 !== undefined && v1 !== null && v1 !== '');
      let hasV2 = (v2 !== undefined && v2 !== null && v2 !== '');
      
      if (hasV1 || hasV2) {
        let val1 = hasV1 ? String(v1).trim() : '';
        let val2 = hasV2 ? String(v2).trim() : '';
        
        // Format as "v1:v2" if both exist, otherwise just the one that exists
        // The user specifically asked for "01:02" where 01 is set1 and 02 is set2
        if (hasV1 && hasV2) {
           uniqueValues.add(`${val1}:${val2}`);
        } else if (hasV1) {
           uniqueValues.add(val1);
        } else if (hasV2) {
           uniqueValues.add(val2);
        }
      }
    });
    
    // Sort logically
    const sortedValues = Array.from(uniqueValues).sort((a, b) => {
      return a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
    });
    
    result[locus] = sortedValues;
  }

  // Write to JSON file for frontend use
  const outputPath = 'client/src/data/hla_options.json';
  fs.writeFileSync(outputPath, JSON.stringify(result, null, 2));
  console.log(`Successfully wrote HLA options to ${outputPath}`);

} catch (e) {
  console.error(e);
}

const fs = require('fs');
const content = fs.readFileSync('client/src/pages/Project7.tsx', 'utf8');

const unosAntigens = require('./unos_antigens.json');

// Replace hlaLociM2 definition
const oldDefRegex = /const hlaLociM2: Record<string, string\[\]> = \{[\s\S]*?\};\n/m;
const newDef = `const hlaLociM2: Record<string, string[]> = ${JSON.stringify(unosAntigens, null, 2)};\n`;

const modified = content.replace(oldDefRegex, newDef);

fs.writeFileSync('client/src/pages/Project7.tsx', modified);
console.log('Modified Project7.tsx');

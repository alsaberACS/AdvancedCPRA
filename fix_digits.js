import fs from 'fs';

const content = fs.readFileSync('client/src/pages/Project7.tsx', 'utf8');
const regex = /const hlaLociM2: Record<string, string\[\]> = (\{[\s\S]*?\});/;
const match = content.match(regex);

if (match) {
  let data = JSON.parse(match[1]);
  
  for (const locus in data) {
    data[locus] = data[locus].map(opt => {
      if (opt.length === 1 && !isNaN(parseInt(opt))) {
        return '0' + opt;
      }
      return opt;
    });
  }

  const newJson = JSON.stringify(data, null, 2);
  const newContent = content.replace(regex, `const hlaLociM2: Record<string, string[]> = ${newJson};`);
  fs.writeFileSync('client/src/pages/Project7.tsx', newContent);
  console.log("Updated single digits to double digits");
}

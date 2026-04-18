const fs = require('fs');

const content = fs.readFileSync('client/src/pages/Project7.tsx', 'utf8');

const regex = /const hlaLociM2: Record<string, string\[\]> = (\{[\s\S]*?\});/;
const match = content.match(regex);

if (match) {
  let data = JSON.parse(match[1]);
  
  for (const locus in data) {
    data[locus] = data[locus].map(opt => {
      // Pad single digits with zero
      if (opt.length === 1 && !isNaN(parseInt(opt))) {
        return '0' + opt;
      }
      return opt;
    });
  }
  
  // DR51, DR52, DR53 fixes based on UNOS data
  // The UNOS data had:
  // "DR51": ["51", "5*01", "5*01:01", "5*01:02", "5*02", "5*02:02"]
  // "DR52": ["52", "3*01", "3*01:01", "3*02", "3*02:01", "3*02:02", "3*03", "3*03:01"]
  // "DR53": ["53", "4*01", "4*01:01", "4*01:03"]
  
  // The user says "their order and mains ones are not correct"
  // It looks like for DR51, the parent is "51", but maybe they want the parents to be 5*01, etc.
  // Or maybe "51" is the broad antigen and the others are split alleles.
  // Wait, the single digit padding to 2 digits ("1" -> "01") will fix the "A" locus ("1" instead of "01").
  
  const newJson = JSON.stringify(data, null, 2);
  const newContent = content.replace(regex, `const hlaLociM2: Record<string, string[]> = ${newJson};`);
  fs.writeFileSync('client/src/pages/Project7.tsx', newContent);
  console.log("Updated single digits");
}

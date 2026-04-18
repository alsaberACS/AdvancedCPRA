const fs = require('fs');

const content = fs.readFileSync('client/src/pages/Project7.tsx', 'utf8');

// We will extract hlaLociM2, parse it, fix the single digits, and replace it.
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
  
  // For DR51, DR52, DR53 order and mains:
  // Let's check what they currently are:
  console.log("Before:");
  console.log("DR51:", data["DR51"]);
  console.log("DR52:", data["DR52"]);
  console.log("DR53:", data["DR53"]);
  
  // Maybe the user wants 51, 52, 53 to be the parents, and the rest as children?
  // Let's write it out to see if it makes sense.
  const newJson = JSON.stringify(data, null, 2);
  const newContent = content.replace(regex, `const hlaLociM2: Record<string, string[]> = ${newJson};`);
  fs.writeFileSync('client/src/pages/Project7.tsx', newContent);
  console.log("Updated single digits");
}

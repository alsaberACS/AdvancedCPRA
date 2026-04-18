const fs = require('fs');

const content = fs.readFileSync('client/src/pages/Project7.tsx', 'utf8');
const regex = /const hlaLociM2: Record<string, string\[\]> = (\{[\s\S]*?\});/;
const match = content.match(regex);

if (match) {
  let data = JSON.parse(match[1]);
  
  // 1. Fix single digits to double digits across all loci (like 1 -> 01, 2 -> 02)
  for (const locus in data) {
    data[locus] = data[locus].map(opt => {
      // For DR51/52/53, keep 51, 52, 53 as they are.
      if (opt.length === 1 && !isNaN(parseInt(opt))) {
        return '0' + opt;
      }
      return opt;
    });
  }

  // 2. The user said: "ALSO FOR DR51, DR52, AND DR53, THE VALUES ARE CORRECT BUT THEIR ORDER AND MAINS ONES ARE NOT"
  // Let's look at UNOS. UNOS uses "51", "5*01", "5*01:01", "5*01:02", "5*02", "5*02:02".
  // The user probably wants "51" to be the main, "51:01" to be the child, OR they want 
  // "5*01" to be the parent and "5*01:01" as child, and maybe "51" is just a separate thing.
  // Actually, the user says "THEIR ORDER AND MAINS ONES ARE NOT" - they probably expect the standard format, e.g.,
  // DR51 main: "51", children: "51:01", "51:02" etc? Or maybe they want "5*01" to just be the main and "5*01:01" child?
  // Let's replace the * with standard formatting if that's what they mean. 
  // No, they said "THE VALUES ARE CORRECT". So they like the "5*01" format!
  // BUT the "ORDER AND MAINS ONES ARE NOT".
  // Our MultiSelect logic:
  // parent = !includes(':')
  // For DR51: "51" (parent), "5*01" (parent), "5*01:01" (child), "5*01:02" (child), "5*02" (parent), "5*02:02" (child)
  // This means "5*01" is treated as a parent! 
  // But maybe the order in the array is wrong, or maybe the way we sort them in MultiSelect is messing them up?
  
  const newJson = JSON.stringify(data, null, 2);
  const newContent = content.replace(regex, `const hlaLociM2: Record<string, string[]> = ${newJson};`);
  fs.writeFileSync('client/src/pages/Project7.tsx', newContent);
  console.log("Data fixed");
}

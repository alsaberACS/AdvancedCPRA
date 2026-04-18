const fs = require('fs');
const html = fs.readFileSync('iframe.html', 'utf8');

const regex = /<select id="anti\.([^"]+)"[^>]*>([\s\S]*?)<\/select>/g;
let match;
const result = {};

while ((match = regex.exec(html)) !== null) {
  const locus = match[1];
  const optionsHtml = match[2];
  
  const optionRegex = /<option value="([^"]+)">/g;
  let optionMatch;
  const options = [];
  
  while ((optionMatch = optionRegex.exec(optionsHtml)) !== null) {
    options.push(optionMatch[1]);
  }
  
  result[locus] = options;
}

console.log(JSON.stringify(result, null, 2));

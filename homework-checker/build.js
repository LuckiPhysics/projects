// Inlines the three libraries into src/index.src.html and writes index.html.
// The result works offline from a double-clicked file (no CDN needed).
const fs = require('fs'), path = require('path');
const nm = p => fs.readFileSync(path.join(__dirname, 'node_modules', p), 'utf8');
let s = fs.readFileSync(path.join(__dirname, 'src', 'index.src.html'), 'utf8');
const swap = (from, to) => { if (!s.includes(from)) throw new Error('Placeholder missing: ' + from); s = s.split(from).join(to); };
swap('<script src="https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js"></script>',
  '<script>/* JSZip 3.10.1 (MIT) */\n' + nm('jszip/dist/jszip.min.js') + '\n</script>');
swap('<script src="https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js"></script>',
  '<script>/* pdf.js 3.11.174 (Apache-2.0) */\n' + nm('pdfjs-dist/build/pdf.min.js') + '\n</script>\n' +
  '<script type="text/plain" id="pdfWorkerSrc">' + nm('pdfjs-dist/build/pdf.worker.min.js') + '</script>');
swap('<script src="HEIC2ANY"></script>',
  '<script>/* heic2any 0.0.4 (MIT) */\n' + nm('heic2any/dist/heic2any.min.js') + '\n</script>');
swap("pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';",
  "pdfjsLib.GlobalWorkerOptions.workerSrc = URL.createObjectURL(new Blob([document.getElementById('pdfWorkerSrc').textContent], {type:'text/javascript'}));");
// The "Check Homework" bookmark: src/bookmarklet.js becomes a javascript: link in the install dialog
const bm = fs.readFileSync(path.join(__dirname, 'src', 'bookmarklet.js'), 'utf8');
new Function(bm);   // throws now if the bookmark script has a syntax error
swap('href="BOOKMARKLET_HREF"', 'href="javascript:' + encodeURIComponent(bm).replace(/'/g, '%27') + '"');
if (/cdnjs|HEIC2ANY|BOOKMARKLET_HREF/.test(s)) throw new Error('Unreplaced external reference left in output');
fs.writeFileSync(path.join(__dirname, 'index.html'), s);
console.log('Built index.html (' + (s.length / 1e6).toFixed(2) + ' MB)');

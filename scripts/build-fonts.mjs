import fs from 'node:fs'; import subsetFont from 'subset-font';
const d = 'node_modules/@fontsource-variable/sofia-sans-semi-condensed/files/sofia-sans-semi-condensed-';
const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => String.fromCodePoint(a + i)).join('');
const latin = range(0x20, 0x7e) + '«»—–·×’‘“”…°№é', cyr = range(0x410, 0x44f) + 'Ёё';
const ax = { variationAxes: { wght: { min: 400, max: 750 } }, targetFormat: 'woff2' };
for (const [src, text, out] of [['latin', latin, 'latin'], ['cyrillic', cyr, 'cyr']]) {
  const b = await subsetFont(fs.readFileSync(`${d}${src}-wght-normal.woff2`), text, ax); fs.writeFileSync(`src/fonts/${out}.woff2`, b); console.log(out, b.length);
}

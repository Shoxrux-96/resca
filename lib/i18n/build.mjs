// Tarjimalarni yig'adi: manbadagi hamma tr("...") matnlarini topadi va translations.tsv dan har ilovaga lug'at tuzadi.
// Ishlatish: node lib/i18n/build.mjs            (tarjimasi yo'q matn bo'lsa, xato bilan to'xtaydi va ro'yxatini chiqaradi)
//
// translations.tsv: o'zbekcha <TAB> ruscha <TAB> inglizcha. Boshidagi belgi (✅) va oxiridagi ":" "..." " *" yozilmaydi, o'zi qo'shiladi.
// Songa mos shakl: {0|товар|товара|товаров}, {0|item|items}.  values.txt: bazadagi tayyor qiymatlar.  notes.txt: bazadagi tizim izohlari.
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url)), root = join(here, "../..");
const read = p => readFileSync(p, "utf8");
const lines = p => read(join(here, p)).split("\n").filter(Boolean).map(l => l.replaceAll("\\n", "\n"));
const files = (dir, ext) => readdirSync(dir, { withFileTypes: true }).flatMap(e =>
  e.name === "node_modules" || e.name === "__pycache__" ? [] : e.isDirectory() ? files(join(dir, e.name), ext) : ext.test(e.name) ? [join(dir, e.name)] : []);

const TEXT = String.raw`"(?:[^"\\\n]|\\.)*"`;
const fromTs = src => [...src.matchAll(new RegExp(String.raw`\btr\(\s*(${TEXT})`, "g"))].map(m => JSON.parse(m[1]));
function fromPython(src) {
  const found = [];
  for (const m of src.matchAll(new RegExp(String.raw`\btr\(\s*(${TEXT})(?:\s+if\s+[^"\n]*?\s+else\s+(${TEXT}))?|\bAiError\(\d+,\s*(${TEXT})`, "g"))) found.push(...m.slice(1).filter(Boolean));
  // "# i18n" belgisi bor lug'at yoki o'zgarmasdagi hamma matn (kalitlari emas)
  const all = src.split("\n");
  all.forEach((line, i) => {
    if (!/# i18n\s*$/.test(line)) return;
    const block = [line.replace(/# i18n\s*$/, "")];
    if (/[{[]\s*$/.test(block[0])) for (let k = i + 1; k < all.length; k++) { block.push(all[k]); if (/[}\]]\s*$/.test(all[k])) break; }
    for (const m of block.join("\n").matchAll(new RegExp(String.raw`(${TEXT})(\s*:)?`, "g"))) if (!m[2]) found.push(m[1]);
  });
  return found.map(t => JSON.parse(t));
}

const split = s => {
  const m = /^([^\p{L}\p{N}{"“'«]*)([\s\S]*?)((?:\s*\*|:|\.\.\.|…|\s*→)?\s*)$/u.exec(s);
  return [m[1], m[2], m[3]];
};
const master = new Map();
for (const line of lines("translations.tsv")) {
  const [uz, ru, en] = line.split("\t");
  if (!ru || !en) throw new Error(`translations.tsv: chala qator: ${line}`);
  master.set(uz, { ru, en });
}
const missing = new Set(), used = new Set();
const same = s => !/\p{L}{2}/u.test(s.replace(/\{[^}]*\}/g, ""));
function find(s) {
  if (master.has(s)) { used.add(s); return master.get(s); }
  const [a, core, z] = split(s);
  if (same(core)) return { ru: s, en: s };
  if (!master.has(core)) { missing.add(core); return null; }
  used.add(core);
  const t = master.get(core);
  return { ru: a + t.ru + z, en: a + t.en + z };
}
const values = lines("values.txt"), notes = lines("notes.txt");
function dictionary(texts) {
  const out = { ru: {}, en: {} };
  for (const s of [...new Set(texts)].sort()) {
    const t = find(s);
    if (t) for (const l of ["ru", "en"]) if (t[l] !== s) out[l][s] = t[l];
  }
  return out;
}
const save = (p, data) => writeFileSync(join(root, p), JSON.stringify(data) + "\n");
const apps = [
  ["artifacts/pos-crm/src", files(join(root, "artifacts/pos-crm/src"), /\.tsx?$/).flatMap(f => fromTs(read(f)))],
  ["artifacts/mobile/src", files(join(root, "artifacts/mobile/src"), /\.tsx?$/).flatMap(f => fromTs(read(f)))],
].map(([dir, texts]) => [dir, dictionary([...texts, ...values])]);
const server = dictionary([...files(join(root, "backend/app"), /\.py$/).flatMap(f => fromPython(read(f))), ...values, ...notes]);

if (process.argv.includes("--missing")) { for (const s of missing) console.log(s.replaceAll("\n", "\\n")); process.exit(); }
for (const [dir, d] of apps) {
  save(`${dir}/i18n/ru.json`, d.ru);
  save(`${dir}/i18n/en.json`, d.en);
  save(`${dir}/i18n/values.json`, values);
}
save("backend/app/i18n.json", { values, notes, ...server });
const unused = [...master.keys()].filter(k => !used.has(k));
if (unused.length) console.log(`Endi ishlatilmaydigan ${unused.length} ta tarjima:\n  ${unused.slice(0, 20).join("\n  ")}`);
if (missing.size) {
  console.error(`Tarjimasi yo'q ${missing.size} ta matn (translations.tsv ga qo'shing):\n  ${[...missing].join("\n  ")}`);
  process.exit(1);
}
console.log(`Tayyor: ${master.size} ta matn.`);

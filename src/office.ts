/** Reads the words out of Word, Excel and PowerPoint files, which are zips of XML. Pure: bytes in, text out. */
const LIMIT = 30_000_000;
export const OFFICE = /\.(docx|xlsx|xlsm|pptx)$/i;

async function unzip(data: Uint8Array, want: RegExp): Promise<Map<string, string>> {
  const v = new DataView(data.buffer, data.byteOffset, data.byteLength), out = new Map<string, string>(), dec = new TextDecoder();
  let end = data.length - 22, room = LIMIT;
  while (end >= 0 && v.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw Error("not a zip");
  for (let i = 0, at = v.getUint32(end + 16, true), count = v.getUint16(end + 10, true); i < count; i++) {
    if (v.getUint32(at, true) !== 0x02014b50) throw Error("bad zip");
    const method = v.getUint16(at + 10, true), size = v.getUint32(at + 20, true), name = v.getUint16(at + 28, true), from = v.getUint32(at + 42, true), file = dec.decode(data.subarray(at + 46, at + 46 + name));
    at += 46 + name + v.getUint16(at + 30, true) + v.getUint16(at + 32, true);
    if (!want.test(file)) continue;
    const start = from + 30 + v.getUint16(from + 26, true) + v.getUint16(from + 28, true), raw = data.slice(start, start + size);
    if (method === 0) { out.set(file, dec.decode(raw)); continue; }
    // Read in pieces, so a small file that unpacks into a huge one is stopped early.
    const r = new Blob([raw]).stream().pipeThrough(new DecompressionStream("deflate-raw")).getReader(), d = new TextDecoder();
    let text = "";
    for (let c = await r.read(); !c.done; c = await r.read()) {
      if ((room -= c.value.length) < 0) { await r.cancel(); throw Error("too big"); }
      text += d.decode(c.value, { stream: true });
    }
    out.set(file, text + d.decode());
  }
  return out;
}
const plain = (s: string) => s.replace(/<[^>]*>/g, "").replace(/&#(x?)([0-9a-f]+);/gi, (_, x, n) => String.fromCodePoint(parseInt(n, x ? 16 : 10))).replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");
const order = (a: string, b: string) => Number(a.match(/(\d+)\.xml$/)?.[1]) - Number(b.match(/(\d+)\.xml$/)?.[1]);

export async function words(name: string, data: Uint8Array): Promise<string> {
  const paragraphs = (xml: string, p: string) => plain(xml.replace(/<(?:w|a):tab\/>/g, "\t").replace(/<(?:w|a):br[^>]*>/g, "\n").replaceAll(`</${p}:tc>`, "\t").replaceAll(`</${p}:p>`, "\n")).replace(/\n{3,}/g, "\n\n").trim();
  if (/docx$/i.test(name)) return paragraphs((await unzip(data, /^word\/document\.xml$/)).get("word/document.xml") ?? "", "w");
  if (/pptx$/i.test(name)) {
    const f = await unzip(data, /^ppt\/slides\/slide\d+\.xml$/);
    return [...f.keys()].sort(order).map((k, i) => `## Slide ${i + 1}\n${paragraphs(f.get(k)!, "a")}`).join("\n\n");
  }
  const f = await unzip(data, /^xl\/(workbook\.xml|_rels\/workbook\.xml\.rels|sharedStrings\.xml|worksheets\/sheet\d+\.xml)$/), book = f.get("xl/workbook.xml") ?? "", rels = f.get("xl/_rels/workbook.xml.rels") ?? "";
  const shared = [...(f.get("xl/sharedStrings.xml") ?? "").matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => plain(m[1]));
  const at = (tag: string, k: string) => tag.match(new RegExp(`\\s${k}="([^"]*)"`))?.[1] ?? "";
  const files = new Map([...rels.matchAll(/<Relationship\s[^>]*>/g)].map(([t]) => [at(t, "Id"), `xl/${at(t, "Target").replace(/^\/?(xl\/)?/, "")}`]));
  return [...book.matchAll(/<sheet\s[^>]*>/g)].map(([t]) => {
    const rows = [...(f.get(files.get(at(t, "r:id")) ?? "") ?? "").matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)].map(([, row]) =>
      [...row.matchAll(/<c\s([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)].flatMap(([, c, body = ""]) => {
        const kind = at(` ${c}`, "t"), raw = plain((body.match(/<v[^>]*>([\s\S]*?)<\/v>/) ?? body.match(/<is>([\s\S]*?)<\/is>/))?.[1] ?? "");
        const value = kind === "s" ? shared[Number(raw)] ?? "" : raw;
        return value ? [`${at(` ${c}`, "r")}=${value}`] : [];
      }).join("\t")).filter(Boolean);
    return `## ${plain(at(t, "name"))}\n${rows.join("\n")}`;
  }).join("\n\n");
}

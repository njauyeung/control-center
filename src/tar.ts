/** Reads a .tar.gz of a repo into path -> text. One download covers the whole repo. Finished work in history/ and bot-history/ only grows, so just the list of the newest is read. */
export async function untar(body: ReadableStream): Promise<Map<string, string>> {
  const data = new Uint8Array(await new Response(body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer());
  const text = new TextDecoder();
  const field = (at: number, len: number) => text.decode(data.subarray(at, at + len)).replace(/\0.*$/s, "");
  const files = new Map<string, string>();
  let longName = "";
  for (let at = 0; at + 512 <= data.length && data[at]; ) {
    const size = parseInt(field(at + 124, 12).trim(), 8) || 0;
    const type = field(at + 156, 1);
    const content = data.subarray(at + 512, at + 512 + size);
    if (type === "x") {
      longName = text.decode(content).match(/\d+ path=(.*)\n/)?.[1] ?? "";
    } else {
      if (type === "0" || type === "") {
        const prefix = field(at + 345, 155);
        const name = longName || (prefix ? `${prefix}/` : "") + field(at, 100);
        // GitHub puts everything in one folder named after the commit.
        files.set(name.slice(name.indexOf("/") + 1), size < 500_000 && !/^[^/]+\/(bot-)?history\/(?!log\.csv$)/.test(name) && /\.(md|json|csv|py|html|tsx|ya?ml|toml)$/.test(name) ? text.decode(content) : "");
      }
      longName = "";
    }
    at += 512 + Math.ceil(size / 512) * 512;
  }
  return files;
}

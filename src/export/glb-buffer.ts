/** Shared aligned BIN views and GLB 2.0 framing for both rigged characters and scene graphs. */
export function glbBuffer() {
  const chunks: Uint8Array[] = [];
  const bufferViews: object[] = [];
  let offset = 0;

  const addView = (data: Uint8Array, target?: number) => {
    const pad = (4 - (offset % 4)) % 4;
    if (pad) {
      chunks.push(new Uint8Array(pad));
      offset += pad;
    }
    bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: data.byteLength, ...(target ? { target } : {}) });
    chunks.push(data);
    offset += data.byteLength;
    return bufferViews.length - 1;
  };

  function finish(json: object) {
    const binPad = (4 - (offset % 4)) % 4;
    const bin = new Uint8Array(offset + binPad);
    let o = 0;
    for (const c of chunks) {
      bin.set(c, o);
      o += c.byteLength;
    }
    let jsonBytes = new TextEncoder().encode(JSON.stringify(json));
    const jsonPad = (4 - (jsonBytes.length % 4)) % 4;
    if (jsonPad) {
      const padded = new Uint8Array(jsonBytes.length + jsonPad).fill(0x20);
      padded.set(jsonBytes);
      jsonBytes = padded;
    }

    const total = 12 + 8 + jsonBytes.length + 8 + bin.length;
    const out = new Uint8Array(total);
    const dv = new DataView(out.buffer);
    dv.setUint32(0, 0x46546c67, true); // "glTF"
    dv.setUint32(4, 2, true);
    dv.setUint32(8, total, true);
    dv.setUint32(12, jsonBytes.length, true);
    dv.setUint32(16, 0x4e4f534a, true); // "JSON"
    out.set(jsonBytes, 20);
    const b = 20 + jsonBytes.length;
    dv.setUint32(b, bin.length, true);
    dv.setUint32(b + 4, 0x004e4942, true); // "BIN\0"
    out.set(bin, b + 8);
    return out;
  }
  return { addView, bufferViews, get byteLength() { return offset; }, finish };
}

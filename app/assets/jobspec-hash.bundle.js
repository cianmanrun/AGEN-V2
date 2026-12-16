// node_modules/@tetsuo-ai/marketplace-sdk/src/values/hash.ts
var utf8 = new TextEncoder();
async function sha256(input) {
  const bytes = typeof input === "string" ? utf8.encode(input) : input.slice();
  const digest = await globalThis.crypto.subtle.digest("SHA-256", bytes);
  return new Uint8Array(digest);
}

// node_modules/@tetsuo-ai/marketplace-sdk/src/values/job-spec.ts
function canonicalize(value, path) {
  if (value === null) return null;
  switch (typeof value) {
    case "boolean":
    case "string":
      return value;
    case "number":
      if (!Number.isFinite(value)) {
        throw new TypeError(`json-stable-v1: non-finite number at ${path}`);
      }
      return value;
    case "object":
      break;
    default:
      throw new TypeError(`json-stable-v1: unsupported ${typeof value} value at ${path}`);
  }
  if (Array.isArray(value)) {
    return value.map(
      (item, index) => item === void 0 ? null : canonicalize(item, `${path}[${index}]`)
    );
  }
  const source = value;
  const out = /* @__PURE__ */ Object.create(null);
  for (const key of Object.keys(source).sort()) {
    const item = source[key];
    if (item === void 0) continue;
    out[key] = canonicalize(item, `${path}.${key}`);
  }
  return out;
}
function canonicalJobSpecJson(spec) {
  return JSON.stringify(canonicalize(spec, "$"));
}
async function canonicalJobSpecHash(spec) {
  const bytes = await sha256(canonicalJobSpecJson(spec));
  let hex = "";
  for (const byte of bytes) hex += byte.toString(16).padStart(2, "0");
  return { bytes, hex };
}
export {
  canonicalJobSpecHash,
  canonicalJobSpecJson
};

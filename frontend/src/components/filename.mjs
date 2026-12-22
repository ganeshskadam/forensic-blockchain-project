// Only suggest a reading for likely UTF-8 bytes decoded as Latin-1.
// Do not use this output for file access, persisted metadata or audit exports.
export function suggestedName(name) {
  if (typeof name !== "string" || /[^\x00-\xff]/.test(name) ||
      !/[\xc2-\xf4][\x80-\xbf]/.test(name)) return null;
  try {
    const bytes = Uint8Array.from(name, c => c.charCodeAt(0));
    const text = new TextDecoder("utf-8",{fatal:true,ignoreBOM:true}).decode(bytes);
    if (/[\p{Cc}\p{Cf}/\\]/u.test(text) || text === name) return null;
    return text;
  } catch {
    return null;
  }
}

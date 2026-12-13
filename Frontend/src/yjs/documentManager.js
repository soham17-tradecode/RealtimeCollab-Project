import * as Y from "yjs";
const documents = new Map();
const keyOf = (room, file) => `${room}::${file}`;
export function getDocument(room, file) {
  const key = keyOf(room, file);
  if (!documents.has(key)) documents.set(key, new Y.Doc());
  return documents.get(key);
}
export function getText(room, file) { return getDocument(room, file).getText("monaco"); }

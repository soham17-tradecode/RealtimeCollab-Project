import { Awareness } from "y-protocols/awareness";
import { getDocument } from "./documentManager";
const instances = new Map();
export function getAwareness(room, file) {
  const key = `${room}::${file}`;
  if (!instances.has(key)) instances.set(key, new Awareness(getDocument(room, file)));
  return instances.get(key);
}

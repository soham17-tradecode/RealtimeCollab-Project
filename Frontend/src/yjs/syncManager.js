import * as Y from "yjs";
import { applyAwarenessUpdate, encodeAwarenessUpdate } from "y-protocols/awareness";
import { publishYjsMessage } from "../stomp/YjsSocket";
const docListeners = new WeakMap();
const awarenessListeners = new WeakMap();
const toBase64 = bytes => {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
};
const fromBase64 = value => Uint8Array.from(atob(value), c => c.charCodeAt(0));
export function observeDocument(doc, roomCode, fileName) {
  const previous = docListeners.get(doc);
  if (previous) doc.off("update", previous);
  const listener = (update, origin) => {
    if (origin === "remote") return;
    publishYjsMessage({ roomCode, fileName, type: "UPDATE", update: toBase64(update) });
  };
  doc.on("update", listener);
  docListeners.set(doc, listener);
}
export function observeAwareness(awareness, roomCode, fileName) {
  const previous = awarenessListeners.get(awareness);
  if (previous) awareness.off("update", previous);
  const listener = ({ added, updated, removed }, origin) => {
    if (origin === "remote") return;
    const clients = [...added, ...updated, ...removed];
    if (!clients.length) return;
    publishYjsMessage({ roomCode, fileName, type: "AWARENESS", update: toBase64(encodeAwarenessUpdate(awareness, clients)) });
  };
  awareness.on("update", listener);
  awarenessListeners.set(awareness, listener);
}
export function applyYjsMessage(doc, awareness, message) {
  if (message.type === "UPDATE" && message.update) Y.applyUpdate(doc, fromBase64(message.update), "remote");
  if (message.type === "SYNC_STATE" && Array.isArray(message.updates)) {
    Y.applyUpdate(doc, Y.mergeUpdates(message.updates.map(fromBase64)), "remote");
  }
  if (message.type === "AWARENESS" && message.update) applyAwarenessUpdate(awareness, fromBase64(message.update), "remote");
}
export function unobserveDocument(doc) {
  const listener = docListeners.get(doc);
  if (listener) doc.off("update", listener);
  docListeners.delete(doc);
}
export function unobserveAwareness(awareness) {
  const listener = awarenessListeners.get(awareness);
  if (listener) awareness.off("update", listener);
  awarenessListeners.delete(awareness);
}

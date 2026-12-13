import { useCallback, useEffect, useRef } from "react";
import { getDocument, getText } from "../yjs/documentManager";
import { getAwareness } from "../yjs/awarenessManager";
import { createBinding } from "../yjs/bindingManager";
import { observeDocument, observeAwareness, applyYjsMessage, unobserveDocument, unobserveAwareness } from "../yjs/syncManager";
import { connectYjs, disconnectYjs } from "../stomp/YjsSocket";

export default function useYjsEditor({ roomCode, selectedFile, editorRef, editorReady, fileLoaded, user }) {
  const bindingRef = useRef(null);
  const sessionRef = useRef(null);
  const displayName = typeof user === "string" ? user : (user?.username || user?.name || user?.email || "Collaborator");

  useEffect(() => {
    if (!roomCode || !selectedFile || !editorReady || !fileLoaded || !editorRef.current) return undefined;
    const editor = editorRef.current;
    const doc = getDocument(roomCode, selectedFile);
    const text = getText(roomCode, selectedFile);
    const awareness = getAwareness(roomCode, selectedFile);
    const palette = ["#e06c75", "#61afef", "#98c379", "#c678dd", "#e5c07b", "#56b6c2"];
    const color = palette[Math.abs([...displayName].reduce((sum, c) => sum + c.charCodeAt(0), 0)) % palette.length];

    // Seed a new shared Y.Text from the already-loaded file exactly once.
    if (text.length === 0) {
      const initial = editor.getValue();
      if (initial) doc.transact(() => text.insert(0, initial), "initial-file-content");
    }

    awareness.setLocalStateField("user", { name: displayName, color, colorLight: `${color}33` });
    observeDocument(doc, roomCode, selectedFile);
    observeAwareness(awareness, roomCode, selectedFile);
    bindingRef.current = createBinding(roomCode, selectedFile, text, editor);
    sessionRef.current = { doc, awareness };

    connectYjs(roomCode, selectedFile, {
      onMessage: message => applyYjsMessage(doc, awareness, message),
      onError: error => console.error("Yjs STOMP error:", error),
      onConnected: () => console.log("Yjs connected:", roomCode, selectedFile),
    });

    return () => {
      bindingRef.current?.destroy?.();
      bindingRef.current = null;
      awareness.setLocalState(null);
      unobserveDocument(doc);
      unobserveAwareness(awareness);
      sessionRef.current = null;
      disconnectYjs();
    };
  }, [roomCode, selectedFile, editorReady, fileLoaded, editorRef, displayName]);

  return bindingRef;
}

import { useEffect, useState, useRef, useCallback } from "react";
import Editor from "@monaco-editor/react";
import { saveFile } from "../Api/editorApi";
import { registerCompletionProviders } from "../monaco/registerCompletion";
import useEditorLoader from "../monaco/editor/editorLoader";
import useEditorAutoSave from "../monaco/editor/editorAutoSave";
import "./RemoteCursor.css";
import useEditorPresence from "../monaco/editor/editorPresence";
import useYjsEditor from "../hooks/useYjsEditor";
import useEditorCursor from "../monaco/editor/editorCursor";

export default function MonacoEditorPanel({ roomCode, selectedFile, fileContents, setFileContents, setDirtyFiles, saveTrigger, user, setCursor }) {
  const firstLoad = useRef(true);
  const editorRef = useRef(null);
  const monacoRef = useRef(null);
  const cursorListenerRef = useRef(null);
  const [editorReady, setEditorReady] = useState(false);
  const [loadedFile, setLoadedFile] = useState(null);
  const onFileLoaded = useCallback(file => setLoadedFile(file), []);

  useEditorCursor({ roomCode, selectedFile, user, editorRef, monacoRef });
  useEditorPresence({ roomCode, selectedFile, user, editorRef });
  useEffect(() => { firstLoad.current = true; setLoadedFile(null); }, [selectedFile]);

  useEditorLoader({ editorRef, roomCode, selectedFile, firstLoad, setDirtyFiles, onFileLoaded });
  useEditorAutoSave({ editorRef, roomCode, selectedFile, firstLoad, setDirtyFiles });
  useYjsEditor({ roomCode, selectedFile, editorRef, editorReady, fileLoaded: loadedFile === selectedFile, user });

  useEffect(() => () => {
    cursorListenerRef.current?.dispose();
    cursorListenerRef.current = null;
  }, []);

  useEffect(() => {
    if (!selectedFile || saveTrigger === 0 || !editorRef.current) return;
    const model = editorRef.current.getModel();
    if (!model) return;
    const fileName = model.uri.path.startsWith("/") ? model.uri.path.substring(1) : model.uri.path;
    saveFile(roomCode, fileName, model.getValue()).then(() => {
      setDirtyFiles(prev => ({ ...prev, [fileName]: false }));
    }).catch(console.error);
  }, [saveTrigger, roomCode, selectedFile, setDirtyFiles]);

  function getLanguage(fileName) {
    const ext = fileName?.split(".").pop().toLowerCase();
    return ({ js: "javascript", ts: "typescript", java: "java", py: "python", cpp: "cpp", cc: "cpp", cxx: "cpp", c: "c", cs: "csharp", html: "html", css: "css", json: "json", xml: "xml", sql: "sql", md: "markdown" })[ext] || "plaintext";
  }

  return <div style={{ display: "flex", flexDirection: "column", height: "100%" }}>
    <div style={{ flex: 1, minHeight: 0 }}>
      <Editor height="100%" path={selectedFile} defaultLanguage={getLanguage(selectedFile)} theme="vs-dark"
        onMount={(editor, monaco) => {
          editorRef.current = editor;
          monacoRef.current = monaco;
          registerCompletionProviders(monaco);

          // Keep the status bar in sync with the actual local editor caret.
          const updateCursor = (position) => {
            if (position) {
              setCursor?.({ line: position.lineNumber, column: position.column });
            }
          };
          updateCursor(editor.getPosition());
          cursorListenerRef.current?.dispose();
          cursorListenerRef.current = editor.onDidChangeCursorPosition((event) => {
            updateCursor(event.position);
          });
          setEditorReady(true);
        }}
        onChange={(value = "") => {
          const model = editorRef.current?.getModel();
          if (!model) return;
          const fileName = model.uri.path.startsWith("/") ? model.uri.path.substring(1) : model.uri.path;
          setFileContents(prev => ({ ...prev, [fileName]: value }));
          // Do not publish full-document snapshots here. MonacoBinding publishes Yjs updates.
        }}
        options={{ fontSize: 15, minimap: { enabled: true }, automaticLayout: true, scrollBeyondLastLine: false, wordWrap: "on", tabSize: 4, insertSpaces: true, smoothScrolling: true, cursorBlinking: "smooth", renderLineHighlight: "all" }} />
    </div>
  </div>;
}

import { useState, useEffect, useRef } from "react";
import MonacoEditorPanel from "../Editor/MonacoEditorPanel";
import MembersPanel from "./MembersPanel";
import StatusBar from "../Editor/StatusBar";
import RunControls from "../Editor/RunControls";
import {
  executeCode,
  getExecutionResult,
  stopExecution,
} from "../Api/codeExecutionApi";
import TerminalPanel from "../Editor/TerminalPanel";
import { sendPresence } from "../stomp/PresenceSocket";
import "./EditorPanel.css";

function EditorPanel({
  roomCode,
  selectedFile,
  setSelectedFile,
  openTabs = [],
  setOpenTabs,
  fileContents = {},
  setFileContents,
  dirtyFiles = {},
  setDirtyFiles,
  members = [],
  presence = {},
  cursor,
  setCursor,
  user,
  leaveRoom,
  videoOpen,
  setVideoOpen,
}) {
  const [terminalOutput, setTerminalOutput] = useState("");
  const [programInput, setProgramInput] = useState("");
  const [running, setRunning] = useState(false);
  const [executionId, setExecutionId] = useState(null);
  const [saveTrigger, setSaveTrigger] = useState(0);
  const [showRightPanel, setShowRightPanel] = useState(true);
  const pollingRef = useRef(null);

  const handleRun = async () => {
    if (!selectedFile) {
      setTerminalOutput("Please select or open a file to run.");
      return;
    }

    try {
      setRunning(true);
      setTerminalOutput(`⚡ Compiling and executing ${selectedFile}...`);

      const extension = selectedFile.split(".").pop().toLowerCase();
      let language = "";

      switch (extension) {
        case "java":
          language = "java";
          break;
        case "py":
          language = "python";
          break;
        case "cpp":
          language = "cpp";
          break;
        case "c":
          language = "c";
          break;
        default:
          setTerminalOutput(`Error: Unsupported language execution for .${extension}`);
          setRunning(false);
          return;
      }

      const id = await executeCode({
        language,
        fileName: selectedFile,
        code: fileContents[selectedFile] || "",
        input: programInput,
      });

      setExecutionId(id);
      startPolling(id);
    } catch (err) {
      console.error("Execution failed:", err);
      setRunning(false);
      setTerminalOutput(`Execution error: ${err.message || "Failed to execute"}`);
    }
  };

  const startPolling = (id) => {
    if (pollingRef.current) clearInterval(pollingRef.current);
    pollingRef.current = setInterval(async () => {
      try {
        const response = await getExecutionResult(id);
        if (response.status === 202) return;

        clearInterval(pollingRef.current);
        setRunning(false);

        const out = response.data?.output || response.data?.error || "Program finished with code 0.";
        setTerminalOutput(out);
      } catch (err) {
        clearInterval(pollingRef.current);
        setRunning(false);
        console.error("Polling error:", err);
      }
    }, 500);
  };

  const handleStop = async () => {
    if (!executionId) return;
    try {
      await stopExecution(executionId);
      if (pollingRef.current) clearInterval(pollingRef.current);
      setRunning(false);
      setTerminalOutput((prev) => `${prev}\r\n🛑 Process terminated by user.`);
    } catch (err) {
      console.error(err);
    }
  };

  const closeTab = (fileName) => {
    const updated = openTabs.filter((tab) => tab !== fileName);
    setOpenTabs(updated);
    if (selectedFile === fileName) {
      setSelectedFile(updated.length ? updated[updated.length - 1] : null);
    }
  };

  useEffect(() => {
    if (selectedFile) {
      sendPresence({
        roomCode,
        sender: user,
        status: "VIEWING",
        fileName: selectedFile,
      });
    }
  }, [selectedFile, roomCode, user]);

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.ctrlKey && e.key.toLowerCase() === "s") {
        e.preventDefault();
        if (!selectedFile) return;
        setSaveTrigger((prev) => prev + 1);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [selectedFile]);

  // Tab Icon mapper
  const getFileIcon = (file) => {
    const ext = file.split(".").pop().toLowerCase();
    switch (ext) {
      case "js":
      case "jsx":
        return "🟨";
      case "ts":
      case "tsx":
        return "🟦";
      case "java":
        return "☕";
      case "py":
        return "🐍";
      case "cpp":
      case "c":
        return "⚙️";
      case "json":
        return "📦";
      case "html":
        return "🌐";
      case "css":
        return "🎨";
      case "md":
        return "📝";
      default:
        return "📄";
    }
  };

  return (
    <div className="editor-layout">
      {/* ================= MAIN CODING AREA ================= */}
      <div className="editor-left">
        {/* ================= TOP BAR ================= */}
        <div className="editor-topbar">
          <div className="editor-tabs">
            {openTabs.map((fileName) => (
              <div
                key={fileName}
                className={`editor-tab ${selectedFile === fileName ? "active" : ""}`}
                onClick={() => setSelectedFile(fileName)}
              >
                <span className="tab-icon">{getFileIcon(fileName)}</span>
                <span className="tab-name">{fileName}</span>
                {dirtyFiles[fileName] && <span className="tab-dirty-indicator" title="Unsaved changes">●</span>}
                <span
                  className="close-tab"
                  onClick={(e) => {
                    e.stopPropagation();
                    closeTab(fileName);
                  }}
                  title="Close tab"
                >
                  ✕
                </span>
              </div>
            ))}
          </div>

          <div className="editor-actions">
            {/* Quick Video Call Toggle */}
            <button
              className={`action-btn video-toggle-btn ${videoOpen ? "active" : ""}`}
              onClick={() => setVideoOpen && setVideoOpen((prev) => !prev)}
              title="Toggle Video Call Panel"
            >
              <span>📹</span>
              <span className="btn-text">Video</span>
              {videoOpen && <span className="video-glow-dot"></span>}
            </button>

            {/* Save Button */}
            <button
              className="action-btn save-btn"
              onClick={() => {
                if (!selectedFile) return;
                setSaveTrigger((prev) => prev + 1);
              }}
              title="Save File (Ctrl+S)"
            >
              <span>💾</span>
              <span className="btn-text">Save</span>
            </button>

            {/* Run / Stop Controls */}
            <RunControls running={running} onRun={handleRun} onStop={handleStop} />

            {/* Toggle Collaborators Panel */}
            <button
              className="action-btn toggle-panel-btn"
              onClick={() => setShowRightPanel((prev) => !prev)}
              title="Toggle Collaborators Panel"
            >
              👥
            </button>
          </div>
        </div>

        {/* ================= MONACO EDITOR BODY ================= */}
        <div className="editor-body">
          {selectedFile ? (
            <MonacoEditorPanel
              roomCode={roomCode}
              selectedFile={selectedFile}
              fileContents={fileContents}
              setFileContents={setFileContents}
              setDirtyFiles={setDirtyFiles}
              saveTrigger={saveTrigger}
              user={user}
              setCursor={setCursor}
            />
          ) : (
            <div className="editor-empty-state">
              <div className="empty-state-card">
                <div className="empty-icon-glow">⚡</div>
                <h2>RealTime Collaborative IDE</h2>
                <p>Select a file from the explorer or create a new file to begin coding together.</p>
                <div className="empty-shortcuts">
                  <div className="shortcut-item"><kbd>Ctrl</kbd> + <kbd>S</kbd> <span>Save File</span></div>
                  <div className="shortcut-item"><kbd>Ctrl</kbd> + <kbd>L</kbd> <span>Clear Terminal</span></div>
                  <div className="shortcut-item"><kbd>run</kbd> in terminal <span>Execute Code</span></div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* ================= REALTIME INTERACTIVE TERMINAL ================= */}
        <TerminalPanel
          output={terminalOutput}
          programInput={programInput}
          setProgramInput={setProgramInput}
          onRun={handleRun}
          onStop={handleStop}
          running={running}
          selectedFile={selectedFile}
          openTabs={openTabs}
          fileContents={fileContents}
          roomCode={roomCode}
          user={user}
        />

        {/* ================= STATUS BAR ================= */}
        <StatusBar selectedFile={selectedFile} cursor={cursor} connected={true} />
      </div>

      {/* ================= RIGHT MEMBERS / COLLABORATION PANEL ================= */}
      {showRightPanel && (
        <div className="editor-right">
          <MembersPanel
            members={members}
            presence={presence}
            user={user}
            leaveRoom={leaveRoom}
            mode="editor"
            roomCode={roomCode}
          />
        </div>
      )}
    </div>
  );
}

export default EditorPanel;

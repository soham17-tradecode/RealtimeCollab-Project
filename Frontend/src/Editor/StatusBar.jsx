import "./StatusBar.css";

export default function StatusBar({ selectedFile, cursor, connected = true }) {
  const getLanguage = () => {
    if (!selectedFile) return "Plain Text";

    const ext = selectedFile.split(".").pop().toLowerCase();
    switch (ext) {
      case "java": return "☕ Java";
      case "js": return "🟨 JavaScript";
      case "ts": return "🔷 TypeScript";
      case "py": return "🐍 Python";
      case "cpp":
      case "cc": return "💙 C++";
      case "c": return "C";
      case "html": return "🌐 HTML";
      case "css": return "🎨 CSS";
      case "json": return "{} JSON";
      default: return "Plain Text";
    }
  };

  return (
    <div className="status-bar">
      <div className="status-left">
        <span>{getLanguage()}</span>
        <span className={connected ? "status-connected" : "status-offline"}>
          {connected ? "Connected ●" : "Disconnected ●"}
        </span>
      </div>
      <div className="status-right">
        Ln {cursor?.line ?? 1}, Col {cursor?.column ?? 1}
      </div>
    </div>
  );
}

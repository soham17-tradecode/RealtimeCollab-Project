import "./Sidebar.css";

function Sidebar({
  mode,
  setMode,
  leftPanel,
  setLeftPanel,
  videoOpen,
  setVideoOpen,
  mobileMenuOpen,
  setMobileMenuOpen,
}) {
  const togglePanel = (panel) => {
    setLeftPanel((prev) => (prev === panel ? null : panel));
  };

  return (
    <aside className="activity-bar">
      {/* Mobile Hamburger / Toggle */}
      <button
        className="activity-btn mobile-toggle-btn"
        onClick={() => setMobileMenuOpen && setMobileMenuOpen((prev) => !prev)}
        title="Toggle Menu"
      >
        ☰
      </button>

      {/* Main Workspace Mode Buttons */}
      <div className="activity-group primary-modes">
        <button
          className={`activity-btn ${mode === "editor" ? "active" : ""}`}
          title="Code Editor"
          onClick={() => setMode("editor")}
        >
          <span className="btn-icon">💻</span>
          <span className="btn-label">Editor</span>
        </button>

        <button
          className={`activity-btn ${mode === "chat" ? "active" : ""}`}
          title="Team Chat"
          onClick={() => setMode("chat")}
        >
          <span className="btn-icon">💬</span>
          <span className="btn-label">Chat</span>
        </button>

        <button
          className={`activity-btn video-call-btn ${videoOpen ? "active pulse" : ""}`}
          title="Video Call"
          onClick={() => setVideoOpen((prev) => !prev)}
        >
          <span className="btn-icon">📹</span>
          <span className="btn-label">Video</span>
          {videoOpen && <span className="video-live-dot"></span>}
        </button>
      </div>

      <div className="sidebar-divider"></div>

      {/* Slide-out Tool Panels */}
      <div className="activity-group tool-modes">
        <button
          className={`activity-btn ${leftPanel === "files" ? "active" : ""}`}
          title="File Explorer"
          onClick={() => togglePanel("files")}
        >
          <span className="btn-icon">📁</span>
          <span className="btn-label">Files</span>
        </button>

        <button
          className={`activity-btn ${leftPanel === "activity" ? "active" : ""}`}
          title="Workspace Activity"
          onClick={() => togglePanel("activity")}
        >
          <span className="btn-icon">📋</span>
          <span className="btn-label">Activity</span>
        </button>

        <button
          className={`activity-btn ${leftPanel === "ai" ? "active" : ""}`}
          title="AI Assistant"
          onClick={() => togglePanel("ai")}
        >
          <span className="btn-icon">🤖</span>
          <span className="btn-label">AI</span>
        </button>
      </div>
    </aside>
  );
}

export default Sidebar;

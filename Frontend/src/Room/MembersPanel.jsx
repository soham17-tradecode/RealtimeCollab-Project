import { useState } from "react";
import "./MembersPanel.css";

function MembersPanel({ members = [], user, leaveRoom, presence = {}, mode, roomCode }) {
  const [copied, setCopied] = useState(false);

  const handleCopyCode = () => {
    if (roomCode) {
      navigator.clipboard.writeText(roomCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const getInitials = (name) => {
    if (!name) return "U";
    return name.slice(0, 2).toUpperCase();
  };

  const getGradient = (name) => {
    const gradients = [
      "linear-gradient(135deg, #6366f1 0%, #38bdf8 100%)",
      "linear-gradient(135deg, #ec4899 0%, #8b5cf6 100%)",
      "linear-gradient(135deg, #10b981 0%, #06b6d4 100%)",
      "linear-gradient(135deg, #f59e0b 0%, #ef4444 100%)",
      "linear-gradient(135deg, #8b5cf6 0%, #3b82f6 100%)",
    ];
    let hash = 0;
    for (let i = 0; i < (name || "").length; i++) {
      hash = name.charCodeAt(i) + ((hash << 5) - hash);
    }
    return gradients[Math.abs(hash) % gradients.length];
  };

  return (
    <div className={`members-panel ${mode}`}>
      {/* ROOM CODE CARD */}
      <div className="room-code-card" onClick={handleCopyCode} title="Click to copy room code">
        <div className="room-code-top">
          <span className="room-code-label">ROOM CODE</span>
          <span className="copy-badge">{copied ? "✓ Copied!" : "📋 Copy"}</span>
        </div>
        <div className="room-code-val">{roomCode}</div>
      </div>

      {/* HEADER */}
      <div className="members-header">
        <div className="members-title">
          <span>Collaborators</span>
          <span className="members-count">{members.length}</span>
        </div>
      </div>

      {/* MEMBER LIST */}
      <div className="member-list">
        {members.length === 0 ? (
          <div className="no-members">No collaborators online</div>
        ) : (
          members.map((member, index) => {
            const info = presence?.[member];
            const isMe = member === user;

            return (
              <div key={index} className={`member-card ${isMe ? "current-user" : ""}`}>
                <div className="member-avatar" style={{ background: getGradient(member) }}>
                  {getInitials(member)}
                  <span className="status-dot-indicator"></span>
                </div>

                <div className="member-details">
                  <div className="member-name-row">
                    <span className="member-name">{member}</span>
                    {isMe && <span className="you-pill">You</span>}
                  </div>

                  <div className="member-activity">
                    {!info && <span className="activity-online">🟢 Active</span>}
                    {info?.status === "CHAT" && <span className="activity-chat">💬 Chatting</span>}
                    {info?.status === "VIEWING" && (
                      <span className="activity-viewing">
                        👀 <em>{info.fileName}</em>
                      </span>
                    )}
                    {info?.status === "EDITING" && (
                      <span className="activity-editing">
                        📝 <em>{info.fileName}</em>
                      </span>
                    )}
                    {info?.status === "TYPING" && (
                      <span className="activity-typing">
                        ⌨ Typing in <em>{info.fileName}</em>
                      </span>
                    )}
                    {info?.status === "IDLE" && <span className="activity-online">🟢 Active</span>}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* LEAVE BUTTON */}
      <div className="leave-footer">
        <button className="leave-btn" onClick={leaveRoom} title="Leave this workspace">
          <span>🚪</span> Leave Workspace
        </button>
      </div>
    </div>
  );
}

export default MembersPanel;

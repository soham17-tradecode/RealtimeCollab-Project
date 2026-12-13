import { useState } from "react";
import "./ChatPanel.css";
import MembersPanel from "./MembersPanel";
import { sendPresence } from "../stomp/PresenceSocket";
import api from "../Api/axiosInstance";

function ChatPanel({ roomCode, user, members, presence, leaveRoom, messages, messageText,
  setMessageText, handleSend, handleFileSelect, downloadFile, chatRef }) {
  const [openMenuId, setOpenMenuId] = useState(null);
  const [actionError, setActionError] = useState("");

  const copyMessage = async (msg) => {
    const text = msg.messageType === "FILE" ? (msg.fileName || "Shared file") : (msg.content || "");
    try {
      await navigator.clipboard.writeText(text);
      setOpenMenuId(null);
      setActionError("");
    } catch (error) {
      console.error(error);
      setActionError("Could not copy. Check browser clipboard permissions.");
    }
  };

  const deleteForEveryone = async (msg) => {
    if (!window.confirm("Delete this message for everyone in this workspace? This cannot be undone.")) {
      setOpenMenuId(null);
      return;
    }
    try {
      await api.delete(`/roomCode/${roomCode}/messages/${msg.id}`);
      setOpenMenuId(null);
      setActionError("");
    } catch (error) {
      console.error("Message deletion failed:", error);
      setActionError(error.response?.data?.message || "Message could not be deleted.");
    }
  };

  return (
    <div className="chat-layout">
      <section className="chat-section" aria-label="Team chat">
        <div className="chat-header">
          <span>Team Chat</span>
          <span className="chat-header-subtitle">Messages are visible to workspace collaborators</span>
        </div>
        {actionError && <div className="chat-action-error" role="alert">
          {actionError}
          <button type="button" onClick={() => setActionError("")} aria-label="Dismiss">×</button>
        </div>}
        <div className="chat-messages" ref={chatRef}>
          {messages.length === 0 && <div className="chat-empty-state">
            <div className="chat-empty-icon">💬</div>
            <strong>No messages yet</strong>
            <span>Send a message or share a file with your collaborators.</span>
          </div>}
          {messages.map((msg, index) => {
            const mine = msg.sender === user;
            const deleted = msg.deleted === true;
            const menuId = msg.id ?? `message-${index}`;
            return <div key={menuId} className={`message-row ${mine ? "mine" : "other"}`}>
              <article className={`message ${mine ? "my-message" : "other-message"}`}>
                <div className="message-header">
                  <span>{mine ? `${msg.sender} (You)` : msg.sender}</span>
                  {!deleted && <div className="message-actions">
                    <button type="button" className="message-menu-trigger"
                      aria-label="Message options" aria-haspopup="menu"
                      aria-expanded={openMenuId === menuId}
                      onClick={() => setOpenMenuId(openMenuId === menuId ? null : menuId)}>⋮</button>
                    {openMenuId === menuId && <div className="message-options-menu" role="menu">
                      <button type="button" role="menuitem" onClick={() => copyMessage(msg)}>
                        <span>▢</span> Copy {msg.messageType === "FILE" ? "file name" : "text"}
                      </button>
                      {mine && msg.id != null && <button type="button" role="menuitem"
                        className="delete-option" onClick={() => deleteForEveryone(msg)}>
                        <span>⌫</span> Delete for everyone
                      </button>}
                    </div>}
                  </div>}
                </div>
                <div className="message-content">
                  {deleted ? <span className="deleted-message">This message was deleted</span>
                    : msg.messageType === "TEXT" ? <span>{msg.content}</span>
                    : msg.messageType === "FILE" ? <div className="file-message">
                      <div className="file-icon">📎</div>
                      <div className="file-name" title={msg.fileName}>{msg.fileName}</div>
                      <button className="download-file-btn" type="button"
                        onClick={() => downloadFile(msg.fileId, msg.fileName)}>Download</button>
                    </div> : null}
                </div>
              </article>
            </div>;
          })}
        </div>
        <div className="chat-input-container">
          <button className="upload-btn" type="button" title="Attach a file or media"
            aria-label="Attach a file or media"
            onClick={() => document.getElementById("chat-file-input").click()}>+</button>
          <input id="chat-file-input" type="file" hidden
            accept="image/*,video/*,audio/*,.pdf,.txt,.zip,.doc,.docx,.ppt,.pptx,.xls,.xlsx"
            onChange={handleFileSelect} />
          <input className="chat-input" value={messageText}
            onChange={(event) => {
              setMessageText(event.target.value);
              sendPresence({ roomCode, sender: user, status: "CHAT", fileName: "" });
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); handleSend(); }
            }} placeholder="Type a message..." aria-label="Message" />
          <button className="send-btn" type="button" onClick={handleSend}>Send</button>
        </div>
      </section>
      <MembersPanel members={members} presence={presence} user={user}
        leaveRoom={leaveRoom} roomCode={roomCode} mode="chat" />
    </div>
  );
}
export default ChatPanel;

import { useEffect, useState, useRef } from "react";
import { useParams, useNavigate } from "react-router-dom";
import api from "../Api/axiosInstance";
import { uploadFile, downloadFile } from "../Api/fileApi";
import MonacoEditorPanel from "../Editor/MonacoEditorPanel";
import FileExplorer from "../FileExplorer/FileExplorer";
import ChatPanel from "../Room/ChatPanel";
import ToolPanel from "../Room/ToolPanel";
import Sidebar from "../Room/Sidebar";
import MembersPanel from "../Room/MembersPanel";
import EditorPanel from "../Room/EditorPanel";
import VideoCallPanel from "../Room/VideoCallPanel";
import { saveWorkspace, loadWorkspace } from "../Api/workspaceApi";
import {
  connectWebSocket,
  disconnectWebSocket,
  sendMessage,
} from "../stomp/ChatMessage";
import { sendPresence } from "../stomp/PresenceSocket";
import { connectPresence, disconnectPresence } from "../stomp/PresenceSocket";

import "./Room.css";

function Room() {
  const [selectedFile, setSelectedFile] = useState(null);
  const [openTabs, setOpenTabs] = useState([]);
  const [fileContents, setFileContents] = useState({});
  const [leftPanel, setLeftPanel] = useState(null);
  const [dirtyFiles, setDirtyFiles] = useState({});
  const [mode, setMode] = useState("editor");
  const [videoOpen, setVideoOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [presence, setPresence] = useState({});

  const { roomCode } = useParams();
  const [user, setUser] = useState("");
  const navigate = useNavigate();
  const [cursor, setCursor] = useState({ line: 1, column: 1 });
  const [members, setMembers] = useState([]);
  const [messages, setMessages] = useState([]);
  const [messageText, setMessageText] = useState("");
  const [validated, setValidated] = useState(false);
  const [workspaceLoaded, setWorkspaceLoaded] = useState(false);

  useEffect(() => {
    if (!workspaceLoaded) return;
    saveWorkspace(roomCode, selectedFile, openTabs).catch(console.error);
  }, [selectedFile, openTabs, workspaceLoaded, roomCode]);

  useEffect(() => {
    if (!validated) return;
    loadWorkspace(roomCode)
      .then((res) => {
        setSelectedFile(res.data.selectedFile);
        setOpenTabs(res.data.openTabs || []);
        setWorkspaceLoaded(true);
      })
      .catch(console.error);
  }, [validated, roomCode]);

  const handleEditorFileSelect = (fileName) => {
    setSelectedFile(fileName);
    setOpenTabs((prev) => {
      if (!fileName) return [];
      if (prev.includes(fileName)) return prev;
      return [...prev, fileName];
    });

    if (fileName) {
      sendPresence({
        roomCode,
        sender: user,
        status: "VIEWING",
        fileName,
      });
    }
  };

  useEffect(() => {
    if (!validated) return;
    api.get(`/presence/${roomCode}`).then((res) => {
      setPresence(res.data);
    }).catch(console.error);
  }, [roomCode, validated]);

  useEffect(() => {
    if (!validated || !user) return;
    if (mode === "chat") {
      sendPresence({
        roomCode,
        sender: user,
        status: "CHAT",
        fileName: "",
      });
    }
  }, [mode, roomCode, user, validated]);

  useEffect(() => {
    if (!validated) return;
    connectPresence(roomCode, (message) => {
      setPresence((prev) => ({
        ...prev,
        [message.sender]: message,
      }));
    });

    return () => {
      disconnectPresence();
    };
  }, [roomCode, validated]);

  useEffect(() => {
    let cancelled = false;
    const validateRoom = async () => {
      try {
        await api.get(`/roomCode/${roomCode}/validated`);
        if (!cancelled) {
          setValidated(true);
        }
      } catch (error) {
        console.error("Room validation failed:", error);
        if (cancelled) return;
        if (error.response?.status === 404) {
          navigate("/room-not-found", { replace: true });
        } else if (error.response?.status === 403) {
          navigate("/access-denied", { replace: true });
        }
      }
    };

    if (roomCode) {
      validateRoom();
    }

    return () => {
      cancelled = true;
    };
  }, [roomCode, navigate]);

  useEffect(() => {
    if (!validated) return;
    connectWebSocket(roomCode, (message) => {
      setMessages((previous) => {
        const byId = new Map(previous.map((item) => [item.id, item]));
        if (message.id != null) byId.set(message.id, message);
        else byId.set(`pending-${Date.now()}-${Math.random()}`, message);
        return [...byId.values()].sort((a, b) => {
          const aTime = a.sendAt ? new Date(a.sendAt).getTime() : 0;
          const bTime = b.sendAt ? new Date(b.sendAt).getTime() : 0;
          return aTime - bTime;
        });
      });
    });

    return () => {
      disconnectWebSocket();
    };
  }, [roomCode, validated]);

  useEffect(() => {
    api.get(`/${roomCode}/members`)
      .then((res) => setMembers(res.data))
      .catch((err) => {
        console.warn("Could not load members:", err);
      });
  }, [roomCode]);

  const handleSend = () => {
    if (!messageText.trim()) return;
    sendPresence({
      roomCode,
      sender: user,
      status: "CHAT",
      fileName: "",
    });
    sendMessage(user, roomCode, messageText);
    setMessageText("");
  };

  const leaveRoom = async () => {
    try {
      await api.post("/leave", { roomCode });
      navigate("/");
    } catch (error) {
      console.error(error);
    }
  };

  useEffect(() => {
    if (!validated) return;

    let cancelled = false;
    api.get(`/roomCode/${roomCode}/messages`)
      .then((response) => {
        if (cancelled) return;
        setMessages((previous) => {
          const byId = new Map();
          [...previous, ...(response.data || [])].forEach((message) => {
            if (message.id != null) byId.set(message.id, message);
          });
          return [...byId.values()].sort((a, b) => {
            const aTime = a.sendAt ? new Date(a.sendAt).getTime() : 0;
            const bTime = b.sendAt ? new Date(b.sendAt).getTime() : 0;
            return aTime - bTime;
          });
        });
      })
      .catch((error) => {
        console.error("Could not load chat history:", error);
      });

    return () => {
      cancelled = true;
    };
  }, [roomCode, validated]);

  useEffect(() => {
    api.post("/me")
      .then((response) => {
        setUser(response.data.username);
      })
      .catch(console.error);
  }, []);

  const chatRef = useRef(null);
  useEffect(() => {
    if (chatRef.current) {
      chatRef.current.scrollTop = chatRef.current.scrollHeight;
    }
  }, [messages]);

  const handleFileSelect = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      await uploadFile(file, roomCode);
    } catch (error) {
      console.error(error);
    }
  };

  return (
    <div className="room-container">
      {/* Activity Bar */}
      <Sidebar
        mode={mode}
        setMode={setMode}
        leftPanel={leftPanel}
        setLeftPanel={setLeftPanel}
        videoOpen={videoOpen}
        setVideoOpen={setVideoOpen}
        mobileMenuOpen={mobileMenuOpen}
        setMobileMenuOpen={setMobileMenuOpen}
      />

      {/* Slide-out Tool Panel (Files, Activity, AI) */}
      <ToolPanel
        leftPanel={leftPanel}
        roomCode={roomCode}
        selectedFile={selectedFile}
        onFileSelect={handleEditorFileSelect}
        fileContents={fileContents}
      />

      {/* Main Workspace Mode: Chat or Editor */}
      <main className="room-main-workspace">
        {mode === "chat" && (
          <ChatPanel
            roomCode={roomCode}
            user={user}
            members={members}
            presence={presence}
            leaveRoom={leaveRoom}
            messages={messages}
            messageText={messageText}
            setMessageText={setMessageText}
            handleSend={handleSend}
            handleFileSelect={handleFileSelect}
            downloadFile={downloadFile}
            chatRef={chatRef}
          />
        )}

        {mode === "editor" && (
          <EditorPanel
            roomCode={roomCode}
            selectedFile={selectedFile}
            setSelectedFile={setSelectedFile}
            openTabs={openTabs}
            setOpenTabs={setOpenTabs}
            fileContents={fileContents}
            setFileContents={setFileContents}
            dirtyFiles={dirtyFiles}
            setDirtyFiles={setDirtyFiles}
            members={members}
            presence={presence}
            cursor={cursor}
            setCursor={setCursor}
            user={user}
            leaveRoom={leaveRoom}
            videoOpen={videoOpen}
            setVideoOpen={setVideoOpen}
          />
        )}

        {/* Video Call Modal / Dock */}
        <VideoCallPanel
          roomCode={roomCode}
          user={user}
          isOpen={videoOpen}
          onClose={() => setVideoOpen(false)}
        />
      </main>
    </div>
  );
}

export default Room;

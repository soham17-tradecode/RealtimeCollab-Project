import { useState, useEffect, useRef, useCallback } from "react";
import { connectVideo, disconnectVideo, sendVideoSignal } from "../stomp/VideoSocket";
import "./VideoCallPanel.css";

const ICE_SERVERS = {
  iceServers: [
    { urls: "stun:stun.l.google.com:19302" },
    { urls: "stun:stun1.l.google.com:19302" },
  ],
};

export default function VideoCallPanel({ roomCode, user, isOpen, onClose }) {
  const [inCall, setInCall] = useState(false);
  const [micOn, setMicOn] = useState(true);
  const [cameraOn, setCameraOn] = useState(true);
  const [isScreenSharing, setIsScreenSharing] = useState(false);
  const [viewMode, setViewMode] = useState("docked"); // "docked", "pip", "grid"
  const [peers, setPeers] = useState({}); // { [peerName]: { stream, micOn, cameraOn } }
  const [connectionStatus, setConnectionStatus] = useState("idle");

  const localVideoRef = useRef(null);
  const localStreamRef = useRef(null);
  const screenStreamRef = useRef(null);
  const peerConnections = useRef({}); // { [peerName]: RTCPeerConnection }

  // Participant initials helper
  const getInitials = (name) => {
    if (!name) return "U";
    return name.slice(0, 2).toUpperCase();
  };

  // Generate a fallback avatar canvas stream if no camera
  const createFallbackStream = useCallback(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 640;
    canvas.height = 480;
    const ctx = canvas.getContext("2d");

    let frame = 0;
    const draw = () => {
      frame++;
      // Dark gradient background
      const grad = ctx.createLinearGradient(0, 0, 640, 480);
      grad.addColorStop(0, "#0f172a");
      grad.addColorStop(1, "#1e1b4b");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 640, 480);

      // Center Avatar Circle with pulse
      const pulse = Math.sin(frame * 0.05) * 6;
      ctx.beginPath();
      ctx.arc(320, 220, 70 + pulse, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(99, 102, 241, 0.25)";
      ctx.fill();

      ctx.beginPath();
      ctx.arc(320, 220, 60, 0, Math.PI * 2);
      ctx.fillStyle = "#6366f1";
      ctx.fill();

      // Initials text
      ctx.fillStyle = "#ffffff";
      ctx.font = "bold 38px Inter, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(getInitials(user), 320, 220);

      // Name text
      ctx.font = "18px Inter, sans-serif";
      ctx.fillStyle = "#94a3b8";
      ctx.fillText(user || "Anonymous", 320, 310);

      // "Camera Off / Audio Only" pill
      ctx.fillStyle = "rgba(0,0,0,0.5)";
      ctx.roundRect ? ctx.roundRect(220, 340, 200, 30, 15) : ctx.rect(220, 340, 200, 30);
      ctx.fill();
      ctx.fillStyle = "#38bdf8";
      ctx.font = "12px Inter, sans-serif";
      ctx.fillText("📷 Camera Inactive", 320, 355);

      requestAnimationFrame(draw);
    };
    draw();

    return canvas.captureStream(30);
  }, [user]);

  // Cleanup peer connection
  const closePeer = useCallback((peerName) => {
    if (peerConnections.current[peerName]) {
      peerConnections.current[peerName].close();
      delete peerConnections.current[peerName];
    }
    setPeers((prev) => {
      const updated = { ...prev };
      delete updated[peerName];
      return updated;
    });
  }, []);

  // Setup WebRTC peer connection
  const createPeerConnection = useCallback((peerName, isInitiator = false) => {
    if (peerConnections.current[peerName]) return peerConnections.current[peerName];

    const pc = new RTCPeerConnection(ICE_SERVERS);
    peerConnections.current[peerName] = pc;

    // Add local tracks
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((track) => {
        pc.addTrack(track, localStreamRef.current);
      });
    }

    // Remote track arrived
    pc.ontrack = (event) => {
      const [remoteStream] = event.streams;
      setPeers((prev) => ({
        ...prev,
        [peerName]: {
          stream: remoteStream,
          micOn: true,
          cameraOn: true,
        },
      }));
    };

    // ICE Candidate
    pc.onicecandidate = (event) => {
      if (event.candidate) {
        sendVideoSignal({
          roomCode,
          sender: user,
          target: peerName,
          type: "candidate",
          payload: event.candidate,
        });
      }
    };

    pc.onconnectionstatechange = () => {
      if (pc.connectionState === "disconnected" || pc.connectionState === "failed" || pc.connectionState === "closed") {
        closePeer(peerName);
      }
    };

    // If initiator, send offer
    if (isInitiator) {
      pc.createOffer()
        .then((offer) => pc.setLocalDescription(offer))
        .then(() => {
          sendVideoSignal({
            roomCode,
            sender: user,
            target: peerName,
            type: "offer",
            payload: pc.localDescription,
          });
        })
        .catch(console.error);
    }

    return pc;
  }, [roomCode, user, closePeer]);

  // Handle incoming STOMP signals
  const handleSignal = useCallback(async (msg) => {
    if (!msg || msg.sender === user) return;
    const { sender, target, type, payload } = msg;

    // Ignore messages intended for someone else
    if (target && target !== "all" && target !== user) return;

    if (type === "join") {
      // New member joined video call -> initiate offer
      createPeerConnection(sender, true);
    } else if (type === "offer") {
      const pc = createPeerConnection(sender, false);
      await pc.setRemoteDescription(new RTCSessionDescription(payload));
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      sendVideoSignal({
        roomCode,
        sender: user,
        target: sender,
        type: "answer",
        payload: answer,
      });
    } else if (type === "answer") {
      const pc = peerConnections.current[sender];
      if (pc) {
        await pc.setRemoteDescription(new RTCSessionDescription(payload));
      }
    } else if (type === "candidate") {
      const pc = peerConnections.current[sender];
      if (pc && payload) {
        try {
          await pc.addIceCandidate(new RTCIceCandidate(payload));
        } catch (e) {
          console.warn("Failed to add ice candidate:", e);
        }
      }
    } else if (type === "state") {
      setPeers((prev) => ({
        ...prev,
        [sender]: {
          ...(prev[sender] || {}),
          ...payload,
        },
      }));
    } else if (type === "leave") {
      closePeer(sender);
    }
  }, [user, roomCode, createPeerConnection, closePeer]);

  // Join Call
  const handleJoinCall = async () => {
    setConnectionStatus("connecting");
    try {
      let stream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { width: { ideal: 640 }, height: { ideal: 360 } },
          audio: true,
        });
      } catch (mediaErr) {
        console.warn("Camera/Mic not available, using canvas fallback avatar:", mediaErr);
        stream = createFallbackStream();
      }

      localStreamRef.current = stream;
      if (localVideoRef.current) {
        localVideoRef.current.srcObject = stream;
      }

      setInCall(true);
      setConnectionStatus("connected");

      // Connect STOMP socket & broadcast presence in call
      connectVideo(roomCode, handleSignal);
      sendVideoSignal({
        roomCode,
        sender: user,
        target: "all",
        type: "join",
        payload: { micOn, cameraOn },
      });
    } catch (err) {
      console.error("Failed to start call:", err);
      setConnectionStatus("error");
    }
  };

  // Leave Call
  const handleLeaveCall = () => {
    // Notify peers
    sendVideoSignal({
      roomCode,
      sender: user,
      target: "all",
      type: "leave",
      payload: {},
    });

    // Stop all local tracks
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((track) => track.stop());
      localStreamRef.current = null;
    }
    if (screenStreamRef.current) {
      screenStreamRef.current.getTracks().forEach((track) => track.stop());
      screenStreamRef.current = null;
    }

    // Close peer connections
    Object.keys(peerConnections.current).forEach((peer) => closePeer(peer));
    peerConnections.current = {};
    setPeers({});

    disconnectVideo();
    setInCall(false);
    setIsScreenSharing(false);
    setConnectionStatus("idle");
  };

  // Toggle Microphone
  const toggleMic = () => {
    if (localStreamRef.current) {
      const audioTracks = localStreamRef.current.getAudioTracks();
      audioTracks.forEach((t) => (t.enabled = !micOn));
    }
    setMicOn(!micOn);
    sendVideoSignal({
      roomCode,
      sender: user,
      target: "all",
      type: "state",
      payload: { micOn: !micOn },
    });
  };

  // Toggle Camera
  const toggleCamera = () => {
    if (localStreamRef.current) {
      const videoTracks = localStreamRef.current.getVideoTracks();
      videoTracks.forEach((t) => (t.enabled = !cameraOn));
    }
    setCameraOn(!cameraOn);
    sendVideoSignal({
      roomCode,
      sender: user,
      target: "all",
      type: "state",
      payload: { cameraOn: !cameraOn },
    });
  };

  // Screen Share
  const toggleScreenShare = async () => {
    if (isScreenSharing) {
      // Revert to camera/avatar stream
      if (screenStreamRef.current) {
        screenStreamRef.current.getTracks().forEach((t) => t.stop());
        screenStreamRef.current = null;
      }
      let stream = localStreamRef.current;
      if (!stream) {
        stream = createFallbackStream();
        localStreamRef.current = stream;
      }
      const videoTrack = stream.getVideoTracks()[0];
      Object.values(peerConnections.current).forEach((pc) => {
        const sender = pc.getSenders().find((s) => s.track && s.track.kind === "video");
        if (sender && videoTrack) sender.replaceTrack(videoTrack);
      });
      if (localVideoRef.current) localVideoRef.current.srcObject = stream;
      setIsScreenSharing(false);
    } else {
      try {
        const screenStream = await navigator.mediaDevices.getDisplayMedia({ video: true });
        screenStreamRef.current = screenStream;
        const screenTrack = screenStream.getVideoTracks()[0];

        screenTrack.onended = () => {
          setIsScreenSharing(false);
          toggleScreenShare();
        };

        Object.values(peerConnections.current).forEach((pc) => {
          const sender = pc.getSenders().find((s) => s.track && s.track.kind === "video");
          if (sender) sender.replaceTrack(screenTrack);
        });

        if (localVideoRef.current) localVideoRef.current.srcObject = screenStream;
        setIsScreenSharing(true);
      } catch (err) {
        console.warn("Screen share cancelled:", err);
      }
    }
  };

  // Clean up on unmount
  useEffect(() => {
    return () => {
      if (inCall) handleLeaveCall();
    };
  }, []);

  if (!isOpen) return null;

  const peerNames = Object.keys(peers);
  const totalCallers = 1 + peerNames.length;

  return (
    <div className={`video-call-container ${viewMode}`}>
      {/* HEADER */}
      <div className="video-call-header">
        <div className="video-call-title">
          <span className="live-pulse-dot"></span>
          <span>Team Video Call</span>
          <span className="participant-badge">{totalCallers} Active</span>
        </div>
        <div className="video-header-actions">
          <button
            className="view-mode-btn"
            title="Toggle PIP / Dock / Grid"
            onClick={() => setViewMode(viewMode === "pip" ? "docked" : viewMode === "docked" ? "grid" : "pip")}
          >
            {viewMode === "pip" ? "🗖 Expand" : viewMode === "docked" ? "⊞ Grid" : "🗗 PIP"}
          </button>
          <button className="video-close-btn" onClick={onClose} title="Hide Video Panel">
            ✕
          </button>
        </div>
      </div>

      {/* VIDEO BODY */}
      <div className={`video-streams-grid total-${totalCallers}`}>
        {/* LOCAL USER STREAM */}
        <div className={`video-card local ${!cameraOn ? "camera-off" : ""}`}>
          <video
            ref={localVideoRef}
            autoPlay
            playsInline
            muted
            className="video-element"
          />
          <div className="video-card-overlay">
            <span className="user-name-tag">{user} (You)</span>
            <div className="overlay-status-icons">
              {!micOn && <span className="status-icon muted" title="Mic Muted">🎤❌</span>}
              {isScreenSharing && <span className="status-icon screen" title="Sharing Screen">🖥️</span>}
            </div>
          </div>
        </div>

        {/* REMOTE PEERS */}
        {peerNames.map((peerName) => {
          const peerData = peers[peerName];
          return (
            <div key={peerName} className={`video-card remote ${!peerData?.cameraOn ? "camera-off" : ""}`}>
              <RemoteVideoView stream={peerData?.stream} />
              <div className="video-card-overlay">
                <span className="user-name-tag">{peerName}</span>
                <div className="overlay-status-icons">
                  {!peerData?.micOn && <span className="status-icon muted">🎤❌</span>}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* CONTROLS BAR */}
      <div className="video-controls-bar">
        {!inCall ? (
          <button className="join-call-btn" onClick={handleJoinCall}>
            <span>📞</span> Join Video Call
          </button>
        ) : (
          <div className="active-controls">
            <button
              className={`control-btn ${!micOn ? "btn-danger" : "btn-secondary"}`}
              onClick={toggleMic}
              title={micOn ? "Mute Microphone" : "Unmute Microphone"}
            >
              {micOn ? "🎤" : "🔇"}
            </button>
            <button
              className={`control-btn ${!cameraOn ? "btn-danger" : "btn-secondary"}`}
              onClick={toggleCamera}
              title={cameraOn ? "Turn Camera Off" : "Turn Camera On"}
            >
              {cameraOn ? "📹" : "🚫"}
            </button>
            <button
              className={`control-btn ${isScreenSharing ? "btn-active" : "btn-secondary"}`}
              onClick={toggleScreenShare}
              title="Share Screen"
            >
              🖥️
            </button>
            <button
              className="control-btn btn-leave"
              onClick={handleLeaveCall}
              title="Leave Video Call"
            >
              📞 Leave
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

// Subcomponent for rendering remote peer streams
function RemoteVideoView({ stream }) {
  const videoRef = useRef(null);
  useEffect(() => {
    if (videoRef.current && stream) {
      videoRef.current.srcObject = stream;
    }
  }, [stream]);

  return <video ref={videoRef} autoPlay playsInline className="video-element" />;
}

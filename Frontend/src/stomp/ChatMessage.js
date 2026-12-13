import { Client } from "@stomp/stompjs";

let stompClient = null;
let activeRoomCode = null;
let activeOnMessage = null;
let pendingMessages = [];

const brokerUrl = () => {
  const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
  return `${protocol}//${window.location.hostname || "localhost"}:8081/ws`;
};

const subscribeToRoom = () => {
  if (!stompClient?.connected || !activeRoomCode) return;
  stompClient.subscribe(`/topic/room/${activeRoomCode}`, (frame) => {
    try {
      activeOnMessage?.(JSON.parse(frame.body));
    } catch (error) {
      console.error("Invalid chat message received:", error);
    }
  });
};

const flushPendingMessages = () => {
  if (!stompClient?.connected) return;
  while (pendingMessages.length) {
    stompClient.publish({
      destination: "/app/chat.send",
      body: JSON.stringify(pendingMessages.shift()),
    });
  }
};

export const connectWebSocket = (roomCode, onMessage) => {
  activeRoomCode = roomCode;
  activeOnMessage = onMessage;
  if (stompClient?.active) {
    if (stompClient.connected) {
      subscribeToRoom();
      flushPendingMessages();
    }
    return;
  }

  stompClient = new Client({
    brokerURL: brokerUrl(),
    // Browser sends the HttpOnly accessToken cookie during the handshake.
    reconnectDelay: 5000,
    connectionTimeout: 10000,
    debug: () => {},
    onConnect: () => {
      console.info("Chat WebSocket connected.");
      subscribeToRoom();
      flushPendingMessages();
    },
    onStompError: (frame) => {
      console.error("Chat STOMP error:", frame.headers?.message, frame.body);
    },
    onWebSocketError: (event) => console.error("Chat WebSocket error:", event),
    onWebSocketClose: (event) => console.warn("Chat WebSocket closed:", event.code, event.reason),
  });
  stompClient.activate();
};

export const sendMessage = (_sender, roomCode, content) => {
  const payload = { roomCode, content };
  if (stompClient?.connected) {
    stompClient.publish({ destination: "/app/chat.send", body: JSON.stringify(payload) });
  } else {
    pendingMessages.push(payload);
    console.warn("Chat message queued until WebSocket reconnects.");
  }
};

export const disconnectWebSocket = () => {
  pendingMessages = [];
  activeRoomCode = null;
  activeOnMessage = null;
  if (stompClient) {
    const client = stompClient;
    stompClient = null;
    client.deactivate();
  }
};

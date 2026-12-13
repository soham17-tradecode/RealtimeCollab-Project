import { Client } from "@stomp/stompjs";

let client = null;

const getBrokerUrl = () => {
  const host = window.location.hostname || "localhost";
  return `ws://${host}:8081/ws`;
};

export function connectVideo(roomCode, onSignal) {
  if (client && client.connected) {
    client.deactivate();
  }

  client = new Client({
    brokerURL: getBrokerUrl(),
    reconnectDelay: 4000,
    onConnect: () => {
      console.log("Video Socket Connected for room:", roomCode);
      client.subscribe(`/topic/video/${roomCode}`, (message) => {
        try {
          const parsed = JSON.parse(message.body);
          onSignal(parsed);
        } catch (err) {
          console.error("Failed to parse video signal:", err);
        }
      });
    },
    onStompError: (frame) => {
      console.warn("Video STOMP error:", frame.headers["message"]);
    },
  });

  client.activate();
}

export function disconnectVideo() {
  if (client) {
    client.deactivate();
    client = null;
  }
}

export function sendVideoSignal(signal) {
  if (!client || !client.connected) return;

  client.publish({
    destination: "/app/video.signal",
    body: JSON.stringify(signal),
  });
}

import { Client } from "@stomp/stompjs";

let client = null;

const getBrokerUrl = () => {
  const host = window.location.hostname || "localhost";
  return `ws://${host}:8081/ws`;
};

export function connectTerminal(roomCode, onEvent) {
  if (client && client.connected) {
    client.deactivate();
  }

  client = new Client({
    brokerURL: getBrokerUrl(),
    reconnectDelay: 4000,
    onConnect: () => {
      console.log("Terminal Socket Connected for room:", roomCode);
      client.subscribe(`/topic/terminal/${roomCode}`, (message) => {
        try {
          const parsed = JSON.parse(message.body);
          onEvent(parsed);
        } catch (err) {
          console.error("Failed to parse terminal event:", err);
        }
      });
    },
    onStompError: (frame) => {
      console.warn("Terminal STOMP error:", frame.headers["message"]);
    },
  });

  client.activate();
}

export function disconnectTerminal() {
  if (client) {
    client.deactivate();
    client = null;
  }
}

export function sendTerminalEvent(event) {
  if (!client || !client.connected) return false;

  client.publish({
    destination: "/app/terminal.event",
    body: JSON.stringify(event),
  });
  return true;
}

import { Client } from "@stomp/stompjs";

let client = null;
let subscription = null;
let handlers = null;
let generation = 0;
let activeKey = null;
const pendingByKey = new Map();
const topic = (room, file) => `/topic/editor/${encodeURIComponent(room)}/${encodeURIComponent(file)}`;
const keyOf = (room, file) => `${room}::${file}`;

export function connectYjs(roomCode, fileName, nextHandlers = {}) {
  disconnectYjs();
  const token = ++generation;
  const key = keyOf(roomCode, fileName);
  activeKey = key;
  handlers = nextHandlers;
  const stomp = new Client({
    brokerURL: `ws://${window.location.hostname || "localhost"}:8081/ws`,
    reconnectDelay: 3000,
    heartbeatIncoming: 10000,
    heartbeatOutgoing: 10000,
    onConnect: () => {
      if (token !== generation || client !== stomp) return;
      subscription = stomp.subscribe(topic(roomCode, fileName), frame => {
        try { handlers?.onMessage?.(JSON.parse(frame.body)); }
        catch (error) { console.error("Invalid Yjs message", error); }
      });
      // Subscribe first, then request the retained CRDT updates.
      stomp.publish({ destination: "/app/yjs.sync", body: JSON.stringify({ roomCode, fileName, type: "SYNC_REQUEST" }) });
      const queued = pendingByKey.get(key) || [];
      pendingByKey.delete(key);
      queued.forEach(message => stomp.publish({ destination: "/app/yjs.sync", body: JSON.stringify(message) }));
      handlers?.onConnected?.();
    },
    onStompError: frame => handlers?.onError?.(frame.headers?.message || "STOMP broker error"),
    onWebSocketClose: () => handlers?.onDisconnected?.(),
  });
  client = stomp;
  stomp.activate();
}

export function publishYjsMessage(message) {
  const key = keyOf(message.roomCode, message.fileName);
  if (client?.connected && activeKey === key) {
    client.publish({ destination: "/app/yjs.sync", body: JSON.stringify(message) });
    return true;
  }
  const queue = pendingByKey.get(key) || [];
  queue.push(message);
  pendingByKey.set(key, queue);
  return false;
}

export function disconnectYjs() {
  generation += 1;
  subscription?.unsubscribe();
  subscription = null;
  const old = client;
  client = null;
  handlers = null;
  activeKey = null;
  if (old) old.deactivate();
}

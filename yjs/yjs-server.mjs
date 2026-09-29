import { WebSocketServer } from "ws";
import http from "http";
import * as Y from "yjs";
import * as syncProtocol from "y-protocols/sync";
import * as awarenessProtocol from "y-protocols/awareness";
import * as encoding from "lib0/encoding";
import * as decoding from "lib0/decoding";

const port = parseInt(process.env.YJS_WS_PORT || "1234");
const docs = new Map();

const messageSync = 0;
const messageAwareness = 1;
const messageQueryAwareness = 3;

function getDoc(docName) {
  let entry = docs.get(docName);
  if (!entry) {
    const doc = new Y.Doc();
    const awareness = new awarenessProtocol.Awareness(doc);
    const connections = new Map();

    awareness.on("update", ({ added, updated, removed }, origin) => {
      const changedClients = added.concat(updated).concat(removed);
      const encoder = encoding.createEncoder();
      encoding.writeVarUint(encoder, messageAwareness);
      encoding.writeVarUint8Array(
        encoder,
        awarenessProtocol.encodeAwarenessUpdate(awareness, changedClients)
      );
      const message = encoding.toUint8Array(encoder);
      connections.forEach((_, conn) => {
        if (conn !== origin) conn.send(message);
      });
    });

    doc.on("update", (update, origin) => {
      const encoder = encoding.createEncoder();
      encoding.writeVarUint(encoder, messageSync);
      syncProtocol.writeUpdate(encoder, update);
      const message = encoding.toUint8Array(encoder);
      connections.forEach((_, conn) => {
        if (conn !== origin) conn.send(message);
      });
    });

    entry = { doc, awareness, connections };
    docs.set(docName, entry);
    console.log(`[${new Date().toISOString()}] Created doc: ${docName}`);
  }
  return entry;
}

function handleConnection(conn, docName) {
  const { doc, awareness, connections } = getDoc(docName);
  connections.set(conn, {});

  conn.on("close", () => {
    connections.delete(conn);
    awarenessProtocol.removeAwarenessStates(awareness, [doc.clientID], null);
    if (connections.size === 0) {
      docs.delete(docName);
      console.log(`[${new Date().toISOString()}] Deleted doc: ${docName}`);
    }
  });

  // Send sync step 1
  const encoder = encoding.createEncoder();
  encoding.writeVarUint(encoder, messageSync);
  syncProtocol.writeSyncStep1(encoder, doc);
  conn.send(encoding.toUint8Array(encoder));

  // Send current awareness states
  const awarenessStates = awareness.getStates();
  if (awarenessStates.size > 0) {
    const encoder = encoding.createEncoder();
    encoding.writeVarUint(encoder, messageAwareness);
    encoding.writeVarUint8Array(
      encoder,
      awarenessProtocol.encodeAwarenessUpdate(awareness, Array.from(awarenessStates.keys()))
    );
    conn.send(encoding.toUint8Array(encoder));
  }
}

const wss = new WebSocketServer({ noServer: true });

wss.on("connection", (ws, request) => {
  const docName = request.url.slice(1).split("?")[0] || "default";
  console.log(`[${new Date().toISOString()}] Client connected to room: ${docName}`);
  handleConnection(ws, docName);

  ws.on("message", (data) => {
    try {
      const { doc, awareness } = getDoc(docName);
      const decoder = decoding.createDecoder(new Uint8Array(data));
      const messageType = decoding.readVarUint(decoder);

      switch (messageType) {
        case messageSync: {
          const encoder = encoding.createEncoder();
          encoding.writeVarUint(encoder, messageSync);
          const syncMessageType = syncProtocol.readSyncMessage(decoder, encoder, doc, ws);
          const reply = encoding.toUint8Array(encoder);
          if (reply.length > 1) ws.send(reply);
          break;
        }
        case messageAwareness: {
          const update = decoding.readVarUint8Array(decoder);
          awarenessProtocol.applyAwarenessUpdate(awareness, update, ws);
          break;
        }
        case messageQueryAwareness: {
          const encoder = encoding.createEncoder();
          encoding.writeVarUint(encoder, messageAwareness);
          encoding.writeVarUint8Array(
            encoder,
            awarenessProtocol.encodeAwarenessUpdate(awareness, Array.from(awareness.getStates().keys()))
          );
          ws.send(encoding.toUint8Array(encoder));
          break;
        }
      }
    } catch (err) {
      console.error(`[${new Date().toISOString()}] Error:`, err);
    }
  });
});

const server = http.createServer((_req, res) => {
  res.writeHead(200, { "Content-Type": "text/plain" });
  res.end("y-websocket server running");
});

server.on("upgrade", (request, socket, head) => {
  console.log(`[${new Date().toISOString()}] WebSocket upgrade: ${request.url}`);
  wss.handleUpgrade(request, socket, head, (client) => {
    wss.emit("connection", client, request);
  });
});

server.listen(port, () => {
  console.log(`[${new Date().toISOString()}] y-websocket server listening on port ${port}`);
});

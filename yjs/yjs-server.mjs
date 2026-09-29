import { WebSocketServer } from "ws";
import http from "http";
import * as Y from "yjs";
import * as syncProtocol from "y-protocols/sync";
import * as awarenessProtocol from "y-protocols/awareness";
import * as encoding from "lib0/encoding";
import * as decoding from "lib0/decoding";
import * as map from "lib0/map";

const port = parseInt(process.env.YJS_WS_PORT || "1234");

const docs = new Map();

const messageSync = 0;
const messageAwareness = 1;

function getYDoc(docName) {
  return map.setIfUndefined(docs, docName, () => {
    const doc = new Y.Doc();
    doc.awareness = new awarenessProtocol.Awareness(doc);
    doc.conns = new Map();

    doc.awareness.on("update", ({ added, updated, removed }, conn) => {
      const changedClients = added.concat(updated).concat(removed);
      const connIds = Array.from(doc.conns.keys()).filter(c => c !== conn);
      if (connIds.length > 0) {
        const awarenessMessage = encoding.createEncoder();
        encoding.writeVarUint(awarenessMessage, messageAwareness);
        encoding.writeVarUint8Array(
          awarenessMessage,
          awarenessProtocol.encodeAwarenessUpdate(doc.awareness, changedClients)
        );
        const message = encoding.toUint8Array(awarenessMessage);
        connIds.forEach(clientConn => {
          clientConn.send(message);
        });
      }
    });

    doc.on("update", (update, origin) => {
      const conns = doc.conns;
      const encoder = encoding.createEncoder();
      encoding.writeVarUint(encoder, messageSync);
      syncProtocol.writeUpdate(encoder, update);
      const message = encoding.toUint8Array(encoder);
      conns.forEach((_, conn) => {
        if (conn !== origin) {
          conn.send(message);
        }
      });
    });

    console.log(`[${new Date().toISOString()}] Created doc: ${docName}`);
    return doc;
  });
}

function handleSyncMessage(doc, conn, data) {
  const encoder = encoding.createEncoder();
  encoding.writeVarUint(encoder, messageSync);
  const decoder = decoding.createDecoder(data);
  const messageType = decoding.readVarUint(decoder);

  switch (messageType) {
    case syncProtocol.messageYjsSyncStep1: {
      syncProtocol.readSyncStep1(decoder, encoder, doc);
      conn.send(encoding.toUint8Array(encoder));
      break;
    }
    case syncProtocol.messageYjsSyncStep2: {
      syncProtocol.readSyncStep2(decoder, doc, conn);
      break;
    }
    case syncProtocol.messageYjsUpdate: {
      syncProtocol.readUpdate(decoder, doc, conn);
      break;
    }
  }
}

function handleAwarenessMessage(doc, conn, data) {
  const decoder = decoding.createDecoder(data);
  const updates = awarenessProtocol.decodeAwarenessUpdate(decoding.readVarUint8Array(decoder));
  awarenessProtocol.applyAwarenessUpdate(doc.awareness, updates, conn);

  const changedClients = updates.added.concat(updates.updated).concat(updates.removed);
  const encoder = encoding.createEncoder();
  encoding.writeVarUint(encoder, messageAwareness);
  encoding.writeVarUint8Array(
    encoder,
    awarenessProtocol.encodeAwarenessUpdate(doc.awareness, changedClients)
  );
  const message = encoding.toUint8Array(encoder);

  doc.conns.forEach((_, otherConn) => {
    if (otherConn !== conn) {
      otherConn.send(message);
    }
  });
}

function setupConnection(conn, docName) {
  const doc = getYDoc(docName);
  doc.conns.set(conn, {});

  conn.on("close", () => {
    const conns = doc.conns;
    conns.delete(conn);
    awarenessProtocol.removeAwarenessStates(
      doc.awareness,
      Array.from(doc.awareness.clients.keys()).filter(client => client === doc.clientID),
      null
    );
    if (conns.size === 0) {
      docs.delete(docName);
      console.log(`[${new Date().toISOString()}] Deleted doc: ${docName} (no connections)`);
    }
  });

  // Send sync step 1
  const encoder = encoding.createEncoder();
  encoding.writeVarUint(encoder, messageSync);
  syncProtocol.writeSyncStep1(encoder, doc);
  conn.send(encoding.toUint8Array(encoder));

  // Send awareness states
  const awarenessStates = doc.awareness.getStates();
  if (awarenessStates.size > 0) {
    const awarenessEncoder = encoding.createEncoder();
    encoding.writeVarUint(awarenessEncoder, messageAwareness);
    encoding.writeVarUint8Array(
      awarenessEncoder,
      awarenessProtocol.encodeAwarenessUpdate(doc.awareness, Array.from(awarenessStates.keys()))
    );
    conn.send(encoding.toUint8Array(awarenessEncoder));
  }

  return doc;
}

const wss = new WebSocketServer({ noServer: true });

wss.on("connection", (ws, request) => {
  const docName = request.url.slice(1).split("?")[0] || "default";
  console.log(`[${new Date().toISOString()}] Client connected from ${request.socket.remoteAddress} to room: ${docName}`);

  const doc = setupConnection(ws, docName);

  ws.on("message", (data) => {
    try {
      const decoder = decoding.createDecoder(new Uint8Array(data));
      const messageType = decoding.readVarUint(decoder);
      const messageData = decoding.readVarUint8Array(decoder);

      switch (messageType) {
        case messageSync:
          handleSyncMessage(doc, ws, messageData);
          break;
        case messageAwareness:
          handleAwarenessMessage(doc, ws, messageData);
          break;
      }
    } catch (err) {
      console.error(`[${new Date().toISOString()}] Error handling message:`, err);
    }
  });
});

wss.on("error", (error) => {
  console.error(`[${new Date().toISOString()}] WebSocket server error:`, error);
});

const server = http.createServer((_req, res) => {
  console.log(`[${new Date().toISOString()}] HTTP request: ${_req.method} ${_req.url}`);
  res.writeHead(200, { "Content-Type": "text/plain" });
  res.end("y-websocket server running");
});

server.on("upgrade", (request, socket, head) => {
  console.log(`[${new Date().toISOString()}] WebSocket upgrade request: ${request.url}`);
  wss.handleUpgrade(request, socket, head, (client) => {
    console.log(`[${new Date().toISOString()}] Upgrade successful for room: ${request.url}`);
    wss.emit("connection", client, request);
  });
});

server.on("error", (error) => {
  console.error(`[${new Date().toISOString()}] HTTP server error:`, error);
});

server.listen(port, () => {
  console.log(`[${new Date().toISOString()}] y-websocket server listening on port ${port}`);
  console.log(`[${new Date().toISOString()}] Accepting connections on ws://0.0.0.0:${port}`);
});

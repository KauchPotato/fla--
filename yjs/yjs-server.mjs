import { WebSocketServer } from "ws";
import http from "http";
import { setupWSConnection } from "@y/websocket-server/utils";

const port = parseInt(process.env.YJS_WS_PORT || "1234");

const wss = new WebSocketServer({ noServer: true });
wss.on("connection", (ws, request) => {
  console.log(`[${new Date().toISOString()}] Client connected from ${request.socket.remoteAddress}`);
  setupWSConnection(ws, request);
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

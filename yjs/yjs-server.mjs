import ws from "ws";
const { Server: WebSocketServer } = ws;
import http from "http";
import { setupWSConnection } from "y-websocket/bin/utils";

const port = parseInt(process.env.YJS_WS_PORT || "1234");

const wss = new WebSocketServer({ noServer: true });
wss.on("connection", setupWSConnection);

const server = http.createServer((_req, res) => {
  console.log(`[${new Date().toISOString()}] HTTP request: ${_req.method} ${_req.url}`);
  res.writeHead(200, { "Content-Type": "text/plain" });
  res.end("y-websocket server running");
});

server.on("upgrade", (request, socket, head) => {
  console.log(`[${new Date().toISOString()}] WebSocket upgrade: ${request.url}`);
  wss.handleUpgrade(request, socket, head, (ws) => {
    console.log(`[${new Date().toISOString()}] Client connected to room: ${request.url}`);
    wss.emit("connection", ws, request);
  });
});

server.on("error", (error) => {
  console.error(`[${new Date().toISOString()}] Server error:`, error);
});

server.listen(port, () => {
  console.log(`[${new Date().toISOString()}] y-websocket server listening on port ${port}`);
});

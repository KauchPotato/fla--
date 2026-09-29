import ws from "ws";
const { Server: WebSocketServer } = ws;
import http from "http";
import { setupWSConnection } from "@y/websocket-server/utils";

const port = parseInt(process.env.YJS_WS_PORT || "1234");

const wss = new WebSocketServer({ noServer: true });
wss.on("connection", setupWSConnection);

const server = http.createServer((_req, res) => {
  res.writeHead(200, { "Content-Type": "text/plain" });
  res.end("y-websocket server running");
});

server.on("upgrade", (request, socket, head) => {
  wss.handleUpgrade(request, socket, head, (ws) => {
    wss.emit("connection", ws, request);
  });
});

server.listen(port, () => {
  console.log(`y-websocket server running on ws://localhost:${port}`);
});

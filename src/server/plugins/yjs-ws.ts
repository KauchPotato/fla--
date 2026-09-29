import { defineNitroPlugin } from "nitropack/runtime";
import ws from "ws";
const { Server: WebSocketServer } = ws;
import { setupWSConnection } from "@y/websocket-server/utils";

export default defineNitroPlugin((nitro) => {
  nitro.hooks.hook("listen", (_server, _listenInfo) => {
    const wss = new WebSocketServer({ noServer: true });
    wss.on("connection", setupWSConnection);

    _server.on("upgrade", (request, socket, head) => {
      const url = request.url || "";
      if (url.startsWith("/yjs-ws")) {
        _server.emit("upgrade", request, socket, head);
        return;
      }
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit("connection", ws, request);
      });
    });

    console.log("y-websocket server attached to Nitro");
  });
});

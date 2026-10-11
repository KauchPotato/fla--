import { defineNitroPlugin } from "nitropack/runtime";
import net from "node:net";

// The dedicated yjs container (yjs-server:1234) owns all rooms and their
// Postgres persistence. The app's only job is to forward WebSocket upgrades
// from its own origin to that container, so browser clients can keep using
// ws(s)://<site>/<roomId> regardless of TLS/proxy setup.
function parseUpstream(raw: string): { host: string; port: number } {
  const withScheme = /^[a-z]+:\/\//i.test(raw) ? raw : `ws://${raw}`;
  const url = new URL(withScheme);
  return { host: url.hostname, port: Number(url.port || 80) };
}

export default defineNitroPlugin((nitro) => {
  const upstream = parseUpstream(
    process.env.YJS_WS_UPSTREAM || "host.docker.internal:1234",
  );

  nitro.hooks.hook("listen", (server) => {
    server.on("upgrade", (req, socket, head) => {
      const upstreamSocket = net.connect(upstream.port, upstream.host, () => {
        // Replay the raw upgrade request verbatim, then pipe both directions
        const lines = [`GET ${req.url} HTTP/1.1`];
        for (let i = 0; i < req.rawHeaders.length; i += 2) {
          lines.push(`${req.rawHeaders[i]}: ${req.rawHeaders[i + 1]}`);
        }
        upstreamSocket.write(lines.join("\r\n") + "\r\n\r\n");
        if (head?.length) upstreamSocket.write(head);
        socket.pipe(upstreamSocket);
        upstreamSocket.pipe(socket);
      });
      const cleanup = () => {
        socket.destroy();
        upstreamSocket.destroy();
      };
      socket.on("error", cleanup);
      upstreamSocket.on("error", cleanup);
      socket.on("close", cleanup);
    });

    console.log(
      `[yjs] proxying websocket upgrades to ${upstream.host}:${upstream.port}`,
    );
  });
});

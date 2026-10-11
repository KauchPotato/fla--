import { WebSocketServer } from "ws";
import http from "http";
import * as Y from "yjs";
import dotenv from "dotenv";
import path from "path";
import pg from "pg";
import { setupWSConnection, setPersistence } from "@y/websocket-server/utils";

dotenv.config({ path: path.resolve(process.cwd(), ".env.local") });
dotenv.config();

const port = parseInt(process.env.YJS_WS_PORT || "1234");
const COMPACT_AFTER = parseInt(process.env.YJS_COMPACT_AFTER || "1000");

const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
});

const REPLAY_ORIGIN = Symbol("yjs-replay");

/**
 * bindState replays a room's persisted updates the first time the room is
 * opened after a (re)start. It is invoked fire-and-forget, so a very fast
 * first client may finish its initial sync before the replay lands — it still
 * receives every replayed update via the live broadcast, so content converges.
 */
async function bindState(roomName, ydoc) {
  // Attach the write log BEFORE the first await so updates applied while the
  // replay query is in flight (clients connecting in that window) are
  // persisted too. Replayed rows are tagged with REPLAY_ORIGIN and skipped.
  ydoc.on("update", (update, origin) => {
    if (origin === REPLAY_ORIGIN) return;
    pool
      .query("INSERT INTO yjs_updates (room_name, update) VALUES ($1, $2)", [
        roomName,
        update,
      ])
      .catch((err) =>
        console.error(`[yjs] failed to persist update for ${roomName}:`, err)
      );
  });

  try {
    const { rows } = await pool.query(
      "SELECT update FROM yjs_updates WHERE room_name = $1 ORDER BY id ASC",
      [roomName]
    );
    for (const row of rows) {
      Y.applyUpdate(ydoc, row.update, REPLAY_ORIGIN);
    }
    if (rows.length > 0) {
      console.log(`[yjs] restored room ${roomName} (${rows.length} updates)`);
    }

    if (rows.length > COMPACT_AFTER) {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        await client.query("DELETE FROM yjs_updates WHERE room_name = $1", [
          roomName,
        ]);
        await client.query(
          "INSERT INTO yjs_updates (room_name, update) VALUES ($1, $2)",
          [roomName, Y.encodeStateAsUpdate(ydoc)]
        );
        await client.query("COMMIT");
        console.log(`[yjs] compacted ${rows.length} updates for room ${roomName}`);
      } catch (err) {
        await client.query("ROLLBACK");
        throw err;
      } finally {
        client.release();
      }
    }
  } catch (err) {
    console.error(`[yjs] failed to restore room ${roomName}:`, err);
  }
}

async function writeState(_roomName, _ydoc) {
  // Every update is already persisted incrementally; nothing to flush.
}

setPersistence({ bindState, writeState });

const wss = new WebSocketServer({ noServer: true });
wss.on("connection", setupWSConnection);

const server = http.createServer((_req, res) => {
  res.writeHead(200, { "Content-Type": "text/plain" });
  res.end("y-websocket server running");
});

server.on("upgrade", (request, socket, head) => {
  wss.handleUpgrade(request, socket, head, (client) => {
    wss.emit("connection", client, request);
  });
});

server.listen(port, () => {
  console.log(
    `[yjs] y-websocket server listening on ws://localhost:${port} (persistence: postgres)`
  );
});

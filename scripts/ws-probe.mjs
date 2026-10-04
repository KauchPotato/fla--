import * as Y from "yjs";
import { WebsocketProvider } from "y-websocket";

const doc = new Y.Doc();
const ytext = doc.getText("codemirror");
const provider = new WebsocketProvider("ws://localhost:1234", "probe-room-1", doc);

provider.on("status", ({ status }) => console.log("status:", status));
provider.on("sync", (s) => {
  console.log("synced:", s, "| ytext:", JSON.stringify(ytext.toString()));
  if (s) {
    ytext.insert(0, "probe-hello");
    setTimeout(() => {
      console.log("after insert:", JSON.stringify(ytext.toString()));
      process.exit(0);
    }, 400);
  }
});

setTimeout(() => {
  console.log("FAILED: never synced within 5s");
  process.exit(1);
}, 5000);

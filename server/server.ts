import express from "express";
import cors from "cors";
import { toNodeHandler } from "better-auth/node";
import { auth } from "./auth.js";

const app = express();

app.use(
  cors({
    origin: "http://localhost:3001",
    credentials: true,
  })
);

// Better Auth
app.all("/api/auth/{*splat}", toNodeHandler(auth));

app.use(express.json());

app.listen(3002, () => {
  console.log("Server running on http://localhost:3002");
});
// src/routes/api/files/index.ts
import { auth } from "~/lib/auth";
import { pool } from "~/lib/db";
import { isValidSlug } from "~/lib/problemRepo";
import { randomUUID } from "crypto";
import path from "path";

const FILE_SERVER_URL = process.env.FILE_SERVER_URL!.replace(/\/$/, '');
const INTERNAL_SECRET = process.env.INTERNAL_SECRET!;
const MAX_UPLOAD_BYTES = 100 * 1024 * 1024; // adjust as needed

// GET /api/files — list all files owned by the user, with their latest version's metadata
export async function GET(event) {
  const session = await auth.api.getSession({ headers: event.request.headers });
  if (!session) return new Response("Unauthorized", { status: 401 });

  const result = await pool.query(
    `SELECT
        f.id, f.filename, f.created_at, f.updated_at, f.problem_slug,
        v.version_number, v.mime_type, v.size_bytes
     FROM user_files f
     JOIN LATERAL (
        SELECT version_number, mime_type, size_bytes
        FROM file_versions
        WHERE file_id = f.id
        ORDER BY version_number DESC
        LIMIT 1
     ) v ON true
     WHERE f.user_id = $1
     ORDER BY f.updated_at DESC`,
    [session.user.id]
  );

  return Response.json(result.rows);
}

// POST /api/files — create a new file (version 1)
// Expects multipart/form-data with a "file" field
export async function POST(event) {
  const session = await auth.api.getSession({ headers: event.request.headers });
  if (!session) return new Response("Unauthorized", { status: 401 });

  const formData = await event.request.formData();
  const file = formData.get("file");

  if (!(file instanceof File)) {
    return new Response("No file provided", { status: 400 });
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    return new Response("File too large", { status: 413 });
  }
  if (file.size === 0) {
    return new Response("Empty file", { status: 400 });
  }

  const ext = path.extname(file.name).slice(0, 20);
  const storagePath = `${randomUUID()}${ext}`;
  const buffer = Buffer.from(await file.arrayBuffer());

  // Set when the file is a solution saved from a problem page.
  const rawSlug = formData.get("problemSlug");
  const problemSlug = typeof rawSlug === "string" && isValidSlug(rawSlug) ? rawSlug : null;

  const upstream = await fetch(
    `${FILE_SERVER_URL}/internal/${session.user.id}/${storagePath}`,
    {
      method: "POST",
      headers: {
        "X-Internal-Key": INTERNAL_SECRET,
        "Content-Type": "application/octet-stream",
      },
      body: buffer,
    }
  );

  if (!upstream.ok) {
    return new Response("Upload to storage failed", { status: 502 });
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const fileResult = await client.query(
      `INSERT INTO user_files (user_id, filename, problem_slug) VALUES ($1, $2, $3) RETURNING *`,
      [session.user.id, file.name, problemSlug]
    );
    const newFile = fileResult.rows[0];

    const versionResult = await client.query(
      `INSERT INTO file_versions (file_id, version_number, storage_path, mime_type, size_bytes)
       VALUES ($1, 1, $2, $3, $4)
       RETURNING *`,
      [newFile.id, storagePath, file.type || "application/octet-stream", file.size]
    );

    await client.query("COMMIT");

    return Response.json(
      { ...newFile, ...versionResult.rows[0], file_id: newFile.id },
      { status: 201 }
    );
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

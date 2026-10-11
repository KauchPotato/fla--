// src/routes/api/files/[fileId].ts
import { auth } from "~/lib/auth";
import { pool } from "~/lib/db";
import { randomUUID } from "crypto";
import path from "path";

const FILE_SERVER_URL = process.env.FILE_SERVER_URL!.replace(/\/$/, '');
const INTERNAL_SECRET = process.env.INTERNAL_SECRET!;
const MAX_UPLOAD_BYTES = 100 * 1024 * 1024;
const MAX_VERSIONS_KEPT = 4;

async function deleteFromStorage(userId: string, storagePath: string) {
  try {
    const res = await fetch(`${FILE_SERVER_URL}/internal/${userId}/${storagePath}`, {
      method: "DELETE",
      headers: { "X-Internal-Key": INTERNAL_SECRET },
    });
    if (!res.ok && res.status !== 404) {
      console.error(`Failed to delete pruned version ${storagePath}: ${res.status}`);
    }
  } catch (err) {
    // Best-effort — the DB row is already gone at this point, so we just log
    // an orphaned file on disk rather than fail the user's save.
    console.error(`Error deleting pruned version ${storagePath}:`, err);
  }
}

async function getOwnedFile(fileId: string, userId: string) {
  const result = await pool.query(
    `SELECT * FROM user_files WHERE id = $1 AND user_id = $2`,
    [fileId, userId]
  );
  return result.rows[0] ?? null;
}

async function getLatestVersion(fileId: string) {
  const result = await pool.query(
    `SELECT * FROM file_versions WHERE file_id = $1 ORDER BY version_number DESC LIMIT 1`,
    [fileId]
  );
  return result.rows[0] ?? null;
}

// GET /api/files/:fileId — download the latest version's content.
// Readable by any signed-in user (shared links); all writes stay owner-only.
export async function GET(event) {
  const session = await auth.api.getSession({ headers: event.request.headers });
  if (!session) return new Response("Unauthorized", { status: 401 });

  const fileResult = await pool.query(
    `SELECT * FROM user_files WHERE id = $1`,
    [event.params.fileId]
  );
  const file = fileResult.rows[0];
  if (!file) return new Response("Not found", { status: 404 });

  const version = await getLatestVersion(file.id);
  if (!version) return new Response("Not found", { status: 404 });

  // Bytes live under the owner's storage folder, not the reader's
  const upstream = await fetch(
    `${FILE_SERVER_URL}/internal/${file.user_id}/${version.storage_path}`,
    { headers: { "X-Internal-Key": INTERNAL_SECRET } }
  );

  if (!upstream.ok) return new Response("Not found", { status: 404 });

  const headers: Record<string, string> = {
    "Content-Type": version.mime_type ?? "application/octet-stream",
    "Content-Disposition": `attachment; filename="${encodeURIComponent(file.filename)}"`,
    "X-Version-Number": String(version.version_number),
    "X-Owned": String(file.user_id === session.user.id),
  };
  // Tells the editor to reopen the statement this solution was written for.
  if (file.problem_slug) headers["X-Problem-Slug"] = file.problem_slug;

  return new Response(upstream.body, { headers });
}

// PUT /api/files/:fileId — save a new version (this is what "edit and save" calls)
// Expects multipart/form-data with a "file" field
export async function PUT(event) {
  const session = await auth.api.getSession({ headers: event.request.headers });
  if (!session) return new Response("Unauthorized", { status: 401 });

  const file = await getOwnedFile(event.params.fileId, session.user.id);
  if (!file) return new Response("Not found", { status: 404 });

  const formData = await event.request.formData();
  const newFile = formData.get("file");
  if (!(newFile instanceof File)) {
    return new Response("No file provided", { status: 400 });
  }
  if (newFile.size > MAX_UPLOAD_BYTES) {
    return new Response("File too large", { status: 413 });
  }
  if (newFile.size === 0) {
    return new Response("Empty file", { status: 400 });
  }

  const ext = path.extname(newFile.name || file.filename).slice(0, 20);
  const storagePath = `${randomUUID()}${ext}`; // new bytes, new path — old version's bytes stay untouched
  const buffer = Buffer.from(await newFile.arrayBuffer());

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

    const maxVersionResult = await client.query(
      `SELECT COALESCE(MAX(version_number), 0) AS max_version
       FROM file_versions WHERE file_id = $1`,
      [file.id]
    );
    const nextVersion = maxVersionResult.rows[0].max_version + 1;

    const versionResult = await client.query(
      `INSERT INTO file_versions (file_id, version_number, storage_path, mime_type, size_bytes)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING *`,
      [file.id, nextVersion, storagePath, newFile.type || "application/octet-stream", newFile.size]
    );

    await client.query(`UPDATE user_files SET updated_at = now() WHERE id = $1`, [file.id]);

    // Find versions beyond the retention limit (oldest first) and delete their DB rows now.
    // We delete the actual bytes AFTER commit, so we never end up with a DB row
    // pointing at bytes that no longer exist if something fails mid-way.
    const pruneResult = await client.query(
      `DELETE FROM file_versions
       WHERE file_id = $1
         AND version_number <= (
           SELECT version_number
           FROM file_versions
           WHERE file_id = $1
           ORDER BY version_number DESC
           OFFSET $2 LIMIT 1
         )
       RETURNING storage_path`,
      [file.id, MAX_VERSIONS_KEPT]
    );

    await client.query("COMMIT");

    // Best-effort cleanup of the pruned versions' bytes on disk, after DB commit succeeded
    for (const row of pruneResult.rows) {
      await deleteFromStorage(session.user.id, row.storage_path);
    }

    return Response.json(versionResult.rows[0]);
  } catch (err) {
    await client.query("ROLLBACK");
    console.error("PUT /api/files/:fileId error:", err);
    throw err;
  } finally {
    client.release();
  }
}

// PATCH /api/files/:fileId — rename the file
// Expects JSON body: { "filename": "new-name.pdf" }
export async function PATCH(event) {
  const session = await auth.api.getSession({ headers: event.request.headers });
  if (!session) return new Response("Unauthorized", { status: 401 });

  const body = await event.request.json().catch(() => null);
  const newFilename = body?.filename;

  if (typeof newFilename !== "string" || newFilename.trim().length === 0) {
    return new Response("Invalid filename", { status: 400 });
  }
  if (newFilename.length > 255) {
    return new Response("Filename too long", { status: 400 });
  }

  const result = await pool.query(
    `UPDATE user_files SET filename = $1 WHERE id = $2 AND user_id = $3 RETURNING *`,
    [newFilename.trim(), event.params.fileId, session.user.id]
  );

  const updated = result.rows[0];
  if (!updated) return new Response("Not found", { status: 404 });

  return Response.json(updated);
}

// DELETE /api/files/:fileId — delete the file AND all its versions (storage + metadata)
export async function DELETE(event) {
  const session = await auth.api.getSession({ headers: event.request.headers });
  if (!session) return new Response("Unauthorized", { status: 401 });

  const file = await getOwnedFile(event.params.fileId, session.user.id);
  if (!file) return new Response("Not found", { status: 404 });

  const versionsResult = await pool.query(
    `SELECT storage_path FROM file_versions WHERE file_id = $1`,
    [file.id]
  );

  // Delete every version's bytes from storage first
  for (const { storage_path } of versionsResult.rows) {
    const upstream = await fetch(
      `${FILE_SERVER_URL}/internal/${session.user.id}/${storage_path}`,
      { method: "DELETE", headers: { "X-Internal-Key": INTERNAL_SECRET } }
    );
    if (!upstream.ok && upstream.status !== 404) {
      return new Response("Failed to delete a file version from storage", { status: 502 });
    }
  }

  // ON DELETE CASCADE on file_versions.file_id cleans up version rows automatically
  await pool.query(`DELETE FROM user_files WHERE id = $1 AND user_id = $2`, [
    file.id,
    session.user.id,
  ]);

  // Best-effort: drop the collab room's persisted updates so a deleted file
  // cannot resurrect on the yjs server (FK cascade doesn't cover yjs_updates)
  try {
    await pool.query(`DELETE FROM yjs_updates WHERE room_name = $1`, [file.id]);
  } catch (err) {
    console.error("Failed to clean up yjs_updates:", err);
  }

  return new Response(null, { status: 204 });
}

// src/routes/api/files/[fileId]/versions/[versionId].ts
import { auth } from "~/lib/auth";
import { pool } from "~/lib/db";

const FILE_SERVER_URL = process.env.FILE_SERVER_URL!.replace(/\/$/, '');
const INTERNAL_SECRET = process.env.INTERNAL_SECRET!;

// GET /api/files/:fileId/versions/:versionId — download a specific version's content
export async function GET(event) {
  const session = await auth.api.getSession({ headers: event.request.headers });
  if (!session) return new Response("Unauthorized", { status: 401 });

  const result = await pool.query(
    `SELECT fv.*, f.filename, f.user_id
     FROM file_versions fv
     JOIN user_files f ON f.id = fv.file_id
     WHERE fv.id = $1 AND fv.file_id = $2 AND f.user_id = $3`,
    [event.params.versionId, event.params.fileId, session.user.id]
  );

  const version = result.rows[0];
  if (!version) return new Response("Not found", { status: 404 });

  const upstream = await fetch(
    `${FILE_SERVER_URL}/internal/${version.user_id}/${version.storage_path}`,
    { headers: { "X-Internal-Key": INTERNAL_SECRET } }
  );

  if (!upstream.ok) return new Response("Not found", { status: 404 });

  return new Response(upstream.body, {
    headers: {
      "Content-Type": version.mime_type ?? "application/octet-stream",
      "Content-Disposition": `attachment; filename="${encodeURIComponent(version.filename)}"`,
      "X-Version-Number": String(version.version_number),
    },
  });
}

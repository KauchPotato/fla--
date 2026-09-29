# File Storage API Reference

Internal file storage microservice that provides per-user file upload, download, and deletion. Runs on port `4000` and stores files under `/var/lib/app-storage/:userId/`.

---

## Authentication

All endpoints (except `/health`) require a shared secret passed in the request header.

| Header | Value |
|---|---|
| `x-internal-key` | The value of the `INTERNAL_SECRET` environment variable |

Requests without a valid key receive:

```
HTTP/1.1 403 Forbidden
Forbidden
```

---

## Endpoints

### Health Check

```
GET /health
```

Returns server liveness. No authentication required.

**Response**

```
HTTP/1.1 200 OK
OK
```

---

### Upload a File

```
POST /internal/:userId/:filename
```

Uploads a file by sending the raw file content as the request body (streaming). The user directory is created automatically if it does not exist. If a file with the same name already exists it is overwritten.

**Path Parameters**

| Parameter | Type | Description |
|---|---|---|
| `userId` | string | Owner of the file. Alphanumeric, no `/`, `\`, or `..`. |
| `filename` | string | Name of the file to create. Alphanumeric, no `/`, `\`, or `..`. |

**Request**

- **Content-Type**: any (raw binary stream)
- **Body**: raw file bytes

**Example**

```bash
curl -X POST http://localhost:4000/internal/user42/avatar.png \
  -H "x-internal-key: $INTERNAL_SECRET" \
  --data-binary @./avatar.png
```

**Responses**

| Status | Meaning |
|---|---|
| `201 Created` | File uploaded successfully. Body: `OK` |
| `400 Bad Request` | Invalid `userId` or `filename` (path traversal attempt). Body: `Invalid path` |
| `403 Forbidden` | Missing or invalid `x-internal-key`. Body: `Forbidden` |
| `500 Internal Server Error` | Disk write failed. Body: `Write failed` |

---

### Download a File

```
GET /internal/:userId/:filename
```

Streams the contents of a stored file back to the caller.

**Path Parameters**

| Parameter | Type | Description |
|---|---|---|
| `userId` | string | Owner of the file. |
| `filename` | string | Name of the file to retrieve. |

**Example**

```bash
curl http://localhost:4000/internal/user42/avatar.png \
  -H "x-internal-key: $INTERNAL_SECRET" \
  -o avatar.png
```

**Responses**

| Status | Meaning |
|---|---|
| `200 OK` | File streamed successfully. Body: raw file bytes. |
| `400 Bad Request` | Invalid `userId` or `filename`. Body: `Invalid path` |
| `403 Forbidden` | Missing or invalid `x-internal-key`. Body: `Forbidden` |
| `404 Not Found` | File does not exist. Body: `Not found` |

---

### Delete a File

```
DELETE /internal/:userId/:filename
```

Permanently removes a stored file.

**Path Parameters**

| Parameter | Type | Description |
|---|---|---|
| `userId` | string | Owner of the file. |
| `filename` | string | Name of the file to delete. |

**Example**

```bash
curl -X DELETE http://localhost:4000/internal/user42/avatar.png \
  -H "x-internal-key: $INTERNAL_SECRET"
```

**Responses**

| Status | Meaning |
|---|---|
| `200 OK` | File deleted. Body: `Deleted` |
| `400 Bad Request` | Invalid `userId` or `filename`. Body: `Invalid path` |
| `403 Forbidden` | Missing or invalid `x-internal-key`. Body: `Forbidden` |
| `404 Not Found` | File does not exist. Body: `Not found` |

---

## Path Validation

Both `userId` and `filename` are validated before any filesystem access. A segment is rejected when it:

- is empty
- contains `..`
- contains `/` or `\`

Rejected requests return `400 Invalid path` immediately.

---

## Environment Variables

| Variable | Required | Description |
|---|---|---|
| `INTERNAL_SECRET` | Yes | Shared secret used for authentication. The server exits on startup if unset. |

---

## Error Summary

| Status | When |
|---|---|
| `400` | Path parameter fails validation |
| `403` | Missing or wrong `x-internal-key` header |
| `404` | Requested file does not exist |
| `500` | Filesystem write error during upload |

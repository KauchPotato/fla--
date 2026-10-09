// Simple mock file server for local development
// Run with: node file-server.mjs

import express from 'express';
import cors from 'cors';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 4000;
const INTERNAL_SECRET = process.env.INTERNAL_SECRET || 'dev-secret-key';
const STORAGE_DIR = path.join(__dirname, '.file-storage');

// Ensure storage directory exists
if (!fs.existsSync(STORAGE_DIR)) {
  fs.mkdirSync(STORAGE_DIR, { recursive: true });
}

app.use(cors());
app.use(express.raw({ type: '*/*', limit: '100mb' }));

// Auth middleware
function checkAuth(req, res, next) {
  const key = req.headers['x-internal-key'];
  if (key !== INTERNAL_SECRET) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  next();
}

// POST /internal/:userId/:storagePath - upload file
app.post('/internal/:userId/:storagePath', checkAuth, (req, res) => {
  const { userId, storagePath } = req.params;
  const userDir = path.join(STORAGE_DIR, userId);
  
  if (!fs.existsSync(userDir)) {
    fs.mkdirSync(userDir, { recursive: true });
  }
  
  const filePath = path.join(userDir, storagePath);
  
  fs.writeFile(filePath, req.body, (err) => {
    if (err) {
      console.error('Error writing file:', err);
      return res.status(500).json({ error: 'Failed to write file' });
    }
    console.log(`✓ Stored: ${userId}/${storagePath} (${req.body.length} bytes)`);
    res.status(201).json({ success: true, path: filePath });
  });
});

// GET /internal/:userId/:storagePath - download file
app.get('/internal/:userId/:storagePath', checkAuth, (req, res) => {
  const { userId, storagePath } = req.params;
  const filePath = path.join(STORAGE_DIR, userId, storagePath);
  
  if (!fs.existsSync(filePath)) {
    return res.status(404).json({ error: 'File not found' });
  }
  
  console.log(`✓ Serving: ${userId}/${storagePath}`);
  res.sendFile(filePath);
});

// DELETE /internal/:userId/:storagePath - delete file
app.delete('/internal/:userId/:storagePath', checkAuth, (req, res) => {
  const { userId, storagePath } = req.params;
  const filePath = path.join(STORAGE_DIR, userId, storagePath);
  
  if (!fs.existsSync(filePath)) {
    return res.status(404).json({ error: 'File not found' });
  }
  
  fs.unlink(filePath, (err) => {
    if (err) {
      console.error('Error deleting file:', err);
      return res.status(500).json({ error: 'Failed to delete file' });
    }
    console.log(`✓ Deleted: ${userId}/${storagePath}`);
    res.status(204).send();
  });
});

// Health check
app.get('/health', (req, res) => {
  res.json({ status: 'ok', storage: STORAGE_DIR });
});

app.listen(PORT, () => {
  console.log(`\n📁 Mock File Server running on http://localhost:${PORT}`);
  console.log(`📂 Storage directory: ${STORAGE_DIR}`);
  console.log(`🔑 Internal secret: ${INTERNAL_SECRET}\n`);
});

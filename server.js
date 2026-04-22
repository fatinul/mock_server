/**
 * door-detect-server
 * Express REST API that forwards images to the Python WebSocket inference server.
 *
 * POST /detect          – body: multipart/form-data  (field: "image")
 * POST /detect/base64   – body: JSON { "image": "<base64 string>" }
 * GET  /health          – liveness check
 */

const express    = require('express');
const multer     = require('multer');
const WebSocket  = require('ws');
const fs         = require('fs');
const path       = require('path');
const sharp      = require('sharp');

// ── Config ───────────────────────────────────────────────────────────────────

const HOST        = process.env.HOST        || '0.0.0.0';  // Bind to all interfaces
const PORT        = process.env.PORT        || 3000;
const PY_WS_URL   = process.env.PY_WS_URL   || 'ws://127.0.0.1:8765';
const WS_TIMEOUT  = parseInt(process.env.WS_TIMEOUT || '15000', 10); // ms

// ── Helpers ───────────────────────────────────────────────────────────────────

/**
 * Compress image to reduce WebSocket payload size.
 * Resizes to max 1280px on longest side and outputs JPEG at 85% quality.
 */
async function compressImage(buffer) {
  try {
    const compressed = await sharp(buffer)
      .resize(1280, 1280, { 
        fit: 'inside',
        withoutEnlargement: true 
      })
      .jpeg({ quality: 85 })
      .toBuffer();
    
    return compressed;
  } catch (err) {
    // If sharp fails, return original buffer
    console.warn('Image compression failed, using original:', err.message);
    return buffer;
  }
}

/**
 * Send image (Buffer or base64 string) to the Python WS server,
 * wait for the JSON response, then resolve.
 */
function queryPython(imageBase64) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(PY_WS_URL);
    let timer;

    ws.on('open', () => {
      timer = setTimeout(() => {
        ws.terminate();
        reject(new Error('Python WS server timed out'));
      }, WS_TIMEOUT);

      ws.send(JSON.stringify({ image: imageBase64 }));
    });

    ws.on('message', (data) => {
      clearTimeout(timer);
      ws.close();
      try {
        resolve(JSON.parse(data.toString()));
      } catch {
        reject(new Error('Invalid JSON from Python server'));
      }
    });

    ws.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });

    ws.on('close', (code, reason) => {
      if (code !== 1000 && code !== 1001) {
        clearTimeout(timer);
        reject(new Error(`WS closed unexpectedly: ${code} ${reason}`));
      }
    });
  });
}

// ── Express app ───────────────────────────────────────────────────────────────

const app    = express();
const upload = multer({ storage: multer.memoryStorage() });

app.use(express.json({ limit: '20mb' }));
app.use(express.static('public'));  // Serve static files from public/

// Health check
app.get('/health', (_req, res) => {
  res.json({ status: 'ok', pythonWs: PY_WS_URL });
});

// Upload via multipart/form-data
app.post('/detect', upload.single('image'), async (req, res) => {
  if (!req.file) {
    return res.status(400).json({ success: false, error: 'No image file provided (field: "image")' });
  }

  try {
    // Compress image to reduce WebSocket payload size
    const compressed = await compressImage(req.file.buffer);
    const base64 = compressed.toString('base64');
    
    const result = await queryPython(base64);
    return res.json(result);
  } catch (err) {
    return res.status(502).json({ success: false, error: err.message });
  }
});

// Upload via JSON { "image": "<base64>" }
app.post('/detect/base64', async (req, res) => {
  const { image } = req.body;
  if (!image) {
    return res.status(400).json({ success: false, error: 'Missing "image" field in JSON body' });
  }

  try {
    // Decode base64, compress, re-encode
    const buffer = Buffer.from(image, 'base64');
    const compressed = await compressImage(buffer);
    const base64 = compressed.toString('base64');
    
    const result = await queryPython(base64);
    return res.json(result);
  } catch (err) {
    return res.status(502).json({ success: false, error: err.message });
  }
});

// ── Start ─────────────────────────────────────────────────────────────────────

app.listen(PORT, HOST, () => {
  console.log(`Door-detect API running on http://${HOST}:${PORT}`);
  console.log(`Forwarding inference to Python at ${PY_WS_URL}`);
  console.log(`Test UI available at http://${HOST}:${PORT}`);
});
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const DIST_DIR = path.join(ROOT_DIR, 'dist');
const PS_SCRIPT = path.join(__dirname, 'convert-office.ps1');

const PORT = Number(process.env.PORT || 4173);
const HOST = process.env.HOST || '127.0.0.1';
const MAX_UPLOAD_BYTES = 50 * 1024 * 1024; // 50 MB

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.wasm': 'application/wasm',
};

const VALID_MODES = new Map([
  [
    'pdf-to-word',
    {
      defaultInExt: '.pdf',
      outExt: '.docx',
      outMime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    },
  ],
  [
    'word-to-pdf',
    {
      defaultInExt: '.docx',
      outExt: '.pdf',
      outMime: 'application/pdf',
    },
  ],
  [
    'excel-to-pdf',
    {
      defaultInExt: '.xlsx',
      outExt: '.pdf',
      outMime: 'application/pdf',
    },
  ],
]);

// Serialize Office COM calls so concurrent requests don't collide in Word/Excel
let conversionQueue = Promise.resolve();
function enqueueConversion(task) {
  const next = conversionQueue.then(task, task);
  conversionQueue = next.catch(() => {});
  return next;
}

function runPowerShellConvert(mode, inputPath, outputPath) {
  return new Promise((resolve, reject) => {
    execFile(
      'powershell.exe',
      [
        '-NoProfile',
        '-NonInteractive',
        '-ExecutionPolicy',
        'Bypass',
        '-File',
        PS_SCRIPT,
        '-Mode',
        mode,
        '-InputPath',
        inputPath,
        '-OutputPath',
        outputPath,
      ],
      { timeout: 120_000, windowsHide: true },
      (error, stdout, stderr) => {
        if (error) {
          const detail = (stderr || stdout || error.message || '').trim();
          reject(new Error(`Konversi Microsoft Office gagal: ${detail}`));
        } else {
          resolve({ stdout, stderr });
        }
      }
    );
  });
}

function readRequestBody(req, maxBytes) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;

    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new Error('Ukuran file melebihi batas maksimal 50 MB.'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

async function handleConvert(req, res, urlObj) {
  const mode = urlObj.searchParams.get('mode') || '';
  const modeInfo = VALID_MODES.get(mode);
  if (!modeInfo) {
    sendJson(res, 400, { error: `Mode konversi tidak dikenal: "${mode}".` });
    return;
  }

  let body;
  try {
    body = await readRequestBody(req, MAX_UPLOAD_BYTES);
  } catch (err) {
    sendJson(res, 413, { error: err instanceof Error ? err.message : 'Gagal membaca file.' });
    return;
  }

  if (!body || body.length === 0) {
    sendJson(res, 400, { error: 'File kosong.' });
    return;
  }

  const rawName = urlObj.searchParams.get('filename') || `dokumen${modeInfo.defaultInExt}`;
  const safeBase = path
    .basename(rawName, path.extname(rawName))
    .replace(/[^a-zA-Z0-9._ -]/g, '_')
    .slice(0, 80) || 'dokumen';
  const rawExt = path.extname(rawName).toLowerCase();
  const safeInExt = /^\.[a-z0-9]{2,5}$/.test(rawExt) ? rawExt : modeInfo.defaultInExt;

  const workDir = path.join(os.tmpdir(), `mudahsaja-${crypto.randomUUID()}`);
  const inputPath = path.join(workDir, `input${safeInExt}`);
  const outputPath = path.join(workDir, `output${modeInfo.outExt}`);

  try {
    await fs.mkdir(workDir, { recursive: true });
    await fs.writeFile(inputPath, body);

    await enqueueConversion(() => runPowerShellConvert(mode, inputPath, outputPath));

    const outBuffer = await fs.readFile(outputPath);
    const outFilename = `${safeBase}${modeInfo.outExt}`;

    res.writeHead(200, {
      'Content-Type': modeInfo.outMime,
      'Content-Length': String(outBuffer.length),
      'Content-Disposition': `attachment; filename="${encodeURIComponent(outFilename)}"`,
      'X-MudahSaja-Engine': 'microsoft-office-com',
      'Cache-Control': 'no-store',
    });
    res.end(outBuffer);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Konversi gagal di server lokal.';
    sendJson(res, 500, { error: message });
  } finally {
    await fs.rm(workDir, { recursive: true, force: true }).catch(() => {});
  }
}

async function serveStatic(res, pathname) {
  let reqPath = pathname === '/' ? '/index.html' : pathname;
  try {
    reqPath = decodeURIComponent(reqPath);
  } catch {
    res.writeHead(400);
    res.end('Bad Request');
    return;
  }

  const normalized = path.normalize(reqPath).replace(/^(\.\.(\/|\\|$))+/, '');
  let filePath = path.join(DIST_DIR, normalized);

  try {
    const stat = await fs.stat(filePath);
    if (stat.isDirectory()) {
      filePath = path.join(filePath, 'index.html');
    }
  } catch {
    filePath = path.join(DIST_DIR, 'index.html');
  }

  try {
    const data = await fs.readFile(filePath);
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
      'Content-Length': String(data.length),
    });
    res.end(data);
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Build dist/ belum tersedia. Jalankan "npm run build" terlebih dahulu.');
  }
}

const server = http.createServer(async (req, res) => {
  const urlObj = new URL(req.url || '/', `http://${req.headers.host || `${HOST}:${PORT}`}`);

  if (urlObj.pathname === '/api/health' && req.method === 'GET') {
    sendJson(res, 200, {
      ok: true,
      engine: 'microsoft-office-com',
      capabilities: ['pdf-to-word', 'word-to-pdf', 'excel-to-pdf'],
    });
    return;
  }

  if (urlObj.pathname === '/api/convert' && req.method === 'POST') {
    await handleConvert(req, res, urlObj);
    return;
  }

  if (req.method === 'GET' || req.method === 'HEAD') {
    await serveStatic(res, urlObj.pathname);
    return;
  }

  res.writeHead(405);
  res.end('Method Not Allowed');
});

server.listen(PORT, HOST, () => {
  console.log(`MudahSaja server + Microsoft Office Engine aktif di http://${HOST}:${PORT}/`);
});

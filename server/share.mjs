import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SERVER_ENTRY = path.join(__dirname, 'index.mjs');
const PORT = process.env.PORT || '4173';
const LOCAL_URL = `http://127.0.0.1:${PORT}`;

function findCloudflaredBin() {
  const candidates = [
    'C:\\Program Files (x86)\\cloudflared\\cloudflared.exe',
    'C:\\Program Files\\cloudflared\\cloudflared.exe',
  ];
  for (const bin of candidates) {
    if (fs.existsSync(bin)) {
      return bin;
    }
  }
  return 'cloudflared';
}

async function isServerAlreadyRunning() {
  try {
    const res = await fetch(`${LOCAL_URL}/api/health`);
    return res.ok;
  } catch {
    return false;
  }
}

async function main() {
  let serverProc = null;

  if (await isServerAlreadyRunning()) {
    console.log(`Server lokal sudah aktif di ${LOCAL_URL}`);
  } else {
    console.log(`Menyalakan server MudahSaja di ${LOCAL_URL}...`);
    serverProc = spawn(process.execPath, [SERVER_ENTRY], {
      stdio: 'inherit',
      env: { ...process.env, PORT },
    });
    // Give server a brief moment to bind
    await new Promise((r) => setTimeout(r, 1200));
  }

  const cfBin = findCloudflaredBin();
  console.log('Membuka Cloudflare Quick Tunnel (Gratis, HTTPS)...');
  const tunnelProc = spawn(cfBin, ['tunnel', '--url', LOCAL_URL, '--no-autoupdate'], {
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  const handleOutput = (chunk) => {
    const text = chunk.toString();
    const match = text.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/i);
    if (match) {
      console.log('\n============================================================');
      console.log('LINK ONLINE MUDAHSAJA (Microsoft Office Engine Aktif):');
      console.log(`>>>  ${match[0]}  <<<`);
      console.log('Bagikan link ini ke HP atau komputer lain. Biarkan terminal ini terbuka.');
      console.log('============================================================\n');
    }
  };

  tunnelProc.stdout.on('data', handleOutput);
  tunnelProc.stderr.on('data', handleOutput);

  tunnelProc.on('error', (err) => {
    console.error('Gagal menjalankan cloudflared:', err.message);
    console.error('Pastikan cloudflared terpasang: winget install Cloudflare.cloudflared');
    if (serverProc) serverProc.kill();
    process.exit(1);
  });

  const cleanup = () => {
    tunnelProc.kill();
    if (serverProc) serverProc.kill();
    process.exit(0);
  };

  process.on('SIGINT', cleanup);
  process.on('SIGTERM', cleanup);
}

main();

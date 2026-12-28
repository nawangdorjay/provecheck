import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

let cached;

export function ffmpegMissingMessage() {
  return (
    'ffmpeg not found. Install ffmpeg (https://ffmpeg.org/download.html), set PROVECHECK_FFMPEG to the ffmpeg binary path, ' +
    'or — if provecheck is a dependency of this project — add the optional package with "npm i -D ffmpeg-static".'
  );
}

/**
 * Resolution order: PROVECHECK_FFMPEG / FFMPEG_PATH -> optional ffmpeg-static
 * package (present in dev/CI or if the user installed it) -> "ffmpeg" on PATH.
 */
export async function resolveFfmpeg() {
  if (cached !== undefined) return cached;
  const env = process.env.PROVECHECK_FFMPEG || process.env.FFMPEG_PATH;
  if (env) {
    cached = env;
    return cached;
  }
  try {
    const mod = await import('ffmpeg-static');
    if (mod && mod.default) {
      cached = mod.default;
      return cached;
    }
  } catch {
    // ffmpeg-static is an optional convenience; fall through to PATH.
  }
  cached = 'ffmpeg';
  return cached;
}

function spawnResult(bin, args, timeoutMs = 60000) {
  return new Promise((resolve) => {
    let child;
    try {
      child = spawn(bin, args, { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    } catch (err) {
      resolve({ code: -1, stdout: '', stderr: '', spawnError: err });
      return;
    }
    let stdout = '';
    let stderr = '';
    let settled = false;
    const finish = (r) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ stdout, stderr, ...r });
    };
    const timer = setTimeout(() => {
      try {
        child.kill('SIGKILL');
      } catch {
        /* ignore */
      }
      finish({ code: null, spawnError: null, timedOut: true });
    }, timeoutMs);
    child.stdout.on('data', (d) => {
      stdout += d.toString('utf8');
    });
    child.stderr.on('data', (d) => {
      stderr += d.toString('utf8');
    });
    child.on('error', (err) => finish({ code: -1, spawnError: err }));
    child.on('close', (code) => finish({ code, spawnError: null }));
  });
}

function ensureRunning(res) {
  if (res.spawnError) {
    if (res.spawnError.code === 'ENOENT') throw new Error(ffmpegMissingMessage());
    throw new Error(`could not run ffmpeg: ${res.spawnError.message}`);
  }
}

export async function probeDuration(file) {
  const bin = await resolveFfmpeg();
  const res = await spawnResult(bin, ['-hide_banner', '-i', file]);
  ensureRunning(res);
  const m = res.stderr.match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/);
  if (!m) {
    throw new Error(`could not read video duration (is "${path.basename(file)}" a valid video file?)`);
  }
  const seconds = Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]);
  return seconds;
}

export function makeTempDir(prefix = 'provecheck-') {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

export async function extractFrame(video, t, outFile) {
  const bin = await resolveFfmpeg();
  const res = await spawnResult(bin, [
    '-hide_banner',
    '-loglevel',
    'error',
    '-ss',
    String(t),
    '-i',
    video,
    '-frames:v',
    '1',
    '-y',
    outFile,
  ]);
  ensureRunning(res);
  if (!fs.existsSync(outFile) || fs.statSync(outFile).size === 0) {
    throw new Error(`no frame at ${t}s (${res.stderr.trim() || 'seek past the end of the video?'})`);
  }
  return outFile;
}

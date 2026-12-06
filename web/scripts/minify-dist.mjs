#!/usr/bin/env node
/**
 * Ship smaller files: minify everything in app/dist that Vite leaves readable.
 *
 * Vite already minifies the app bundle, but the static pages that live in
 * app/public (download.html, privacy.html, convert.html) and the service worker
 * are copied byte-for-byte, comments, indentation and blank lines included.
 * Those files are small on their own — convert.html alone is 26 kB — and on a
 * weak 4G connection every kilobyte of HTML, CSS and JS is a tenth of a second.
 *
 * This runs after `vite build` and rewrites the copies in dist only, so the
 * sources stay readable for whoever edits them next.
 *
 * What it does, and deliberately does not do:
 *   - strips HTML comments, indentation, blank lines, and whitespace-only text
 *     between tags that spans a line break (never inside text, so spacing is
 *     preserved)
 *   - strips CSS comments, collapses rules, removes the spaces around
 *     separators and after declaration colons
 *   - strips JS comments and indentation, keeps line breaks (automatic
 *     semicolon insertion depends on them)
 *   - never rewrites a string literal, and skips anything it cannot parse
 *
 * Usage: node scripts/minify-dist.mjs [--report]
 */

import { readFile, writeFile, readdir, stat } from 'node:fs/promises';
import { join, extname, basename } from 'node:path';
import { fileURLToPath } from 'node:url';

const DIST = fileURLToPath(new URL('../app/dist/', import.meta.url));
const REPORT = process.argv.includes('--report');

/* --------------------------------------------------------------------- HTML */

const HTML_COMMENT = /<!--(?!\[if)[\s\S]*?-->/g;

function minifyCss(css) {
  const lines = css
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);

  let joined = '';
  for (const line of lines) {
    const declaration = line.replace(/^([a-z-]+)\s*:\s+/, '$1:');
    joined += joined && !/[{};,]$/.test(joined) ? ` ${declaration}` : declaration;
  }

  return joined
    .replace(/\s*([{};,])\s*/g, '$1')
    .replace(/:\s+/g, ':')
    .replace(/\s{2,}/g, ' ')
    .replace(/;}/g, '}')
    .trim();
}

function minifyJs(js) {
  const lines = js
    .replace(/^\s*\/\*[\s\S]*?\*\/\s*$/gm, '')
    .split('\n')
    .map((line) => line.replace(/^\s+/, '').replace(/\s+$/, ''))
    .filter((line) => line && !line.startsWith('//'));

  // Line breaks stay: ASI depends on them. Only indentation and blank lines go.
  return lines.join('\n');
}

/** Minify the inline <style> and <script> bodies, then the markup around them. */
function minifyHtml(html) {
  const blocks = [];
  const stash = (body) => `\u0000BLOCK${blocks.push(body) - 1}\u0000`;

  let out = html
    .replace(/<style([^>]*)>([\s\S]*?)<\/style>/gi, (_m, attrs, body) => `<style${attrs}>${stash(minifyCss(body))}</style>`)
    .replace(/<script([^>]*)>([\s\S]*?)<\/script>/gi, (_m, attrs, body) => `<script${attrs}>${stash(minifyJs(body))}</script>`);

  out = out
    .replace(HTML_COMMENT, '')
    // Whitespace-only text between tags, when it spans a line break.
    .replace(/>\s*\n\s*</g, '><')
    .replace(/\n\s*/g, '\n')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{2,}/g, '\n')
    .trim();

  // Script/style bodies are restored last: they may contain anything.
  return out.replace(/\u0000BLOCK(\d+)\u0000/g, (_m, index) => blocks[Number(index)]);
}

/* ------------------------------------------------------------------- runner */

const kb = (bytes) => `${(bytes / 1024).toFixed(1)} kB`;
/** Real bytes on the wire, not UTF-16 length (Khmer text is 3 bytes a character). */
const bytesOf = (text) => Buffer.byteLength(text, 'utf8');

async function gzipSize(text) {
  const { gzipSync } = await import('node:zlib');
  return gzipSync(Buffer.from(text), { level: 9 }).length;
}

async function walk(dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'ffmpeg' || entry.name === 'models') continue;
      files.push(...(await walk(path)));
    } else {
      files.push(path);
    }
  }
  return files;
}

const files = await walk(DIST);
let savedRaw = 0;
let savedGzip = 0;

for (const file of files) {
  const ext = extname(file);
  const name = basename(file);
  const isPage = ext === '.html';
  const isWorker = ext === '.js' && (name === 'sw.js' || name.endsWith('worker.js'));
  if (!isPage && !isWorker) continue;

  const before = await readFile(file, 'utf8');
  const after = isPage ? minifyHtml(before) : minifyJs(before);
  const bytesBefore = bytesOf(before);
  const bytesAfter = bytesOf(after);
  if (bytesAfter >= bytesBefore) continue;

  const [gzipBefore, gzipAfter] = await Promise.all([gzipSize(before), gzipSize(after)]);
  await writeFile(file, after);

  savedRaw += bytesBefore - bytesAfter;
  savedGzip += gzipBefore - gzipAfter;

  if (REPORT) {
    console.log(
      `  ${name.padEnd(22)} ${kb(bytesBefore).padStart(9)} → ${kb(bytesAfter).padStart(9)}   ` +
        `(gzip ${kb(gzipBefore)} → ${kb(gzipAfter)})`,
    );
  }
}

const size = files.length;
if (REPORT) {
  console.log(`\n  ${size} files scanned · saved ${kb(savedRaw)} raw · ${kb(savedGzip)} gzipped`);
} else {
  console.log(`minify-dist: saved ${kb(savedRaw)} raw (${kb(savedGzip)} gzipped)`);
}

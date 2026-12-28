import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { pass, fail, textSnippet } from './results.js';
import { rangeCheck } from './ranges.js';

const norm = (s) => String(s).replace(/\s+/g, ' ').trim();

export async function run(check, ctx) {
  const abs = path.resolve(ctx.baseDir, check.path);
  if (!fs.existsSync(abs)) return { assertions: [], error: `file not found: ${check.path}` };

  let totalPages;
  let pagesText;
  try {
    const { getDocumentProxy, extractText } = await import('unpdf');
    const buf = await fsp.readFile(abs);
    const pdf = await getDocumentProxy(new Uint8Array(buf));
    const res = await extractText(pdf, { mergePages: false });
    totalPages = res.totalPages;
    pagesText = (res.text || []).map(norm);
  } catch (err) {
    return { assertions: [], error: `cannot read PDF ${check.path}: ${err.message}` };
  }

  const assertions = [];
  if (check.pages) {
    const r = rangeCheck(totalPages, check.pages);
    if (r.ok) assertions.push(pass('pages', totalPages, r.expected));
    else assertions.push(fail('pages', totalPages, r.expected));
  }

  const all = norm(pagesText.join(' '));
  for (const s of check.contains || []) {
    const needle = norm(s);
    if (all.includes(needle)) assertions.push(pass(`pdf contains ${JSON.stringify(s)}`, 'present'));
    else
      assertions.push(
        fail(
          `pdf contains ${JSON.stringify(s)}`,
          'missing',
          'present',
          `PDF does not contain ${JSON.stringify(s)} (text found: "${textSnippet(all, 200)}")`,
        ),
      );
  }
  for (const s of check.not_contains || []) {
    const needle = norm(s);
    if (!all.includes(needle)) assertions.push(pass(`pdf not_contains ${JSON.stringify(s)}`, 'absent'));
    else assertions.push(fail(`pdf not_contains ${JSON.stringify(s)}`, 'present', 'absent', `PDF contains forbidden text ${JSON.stringify(s)}`));
  }
  for (const [pageStr, needles] of Object.entries(check.page_text || {})) {
    const pageNo = Number(pageStr);
    if (pageNo > totalPages) {
      assertions.push(
        fail(`page ${pageNo}`, `missing (document has ${totalPages} pages)`, 'page present', `page ${pageNo} does not exist — the PDF has ${totalPages} pages`),
      );
      continue;
    }
    const ptext = pagesText[pageNo - 1] || '';
    for (const s of needles) {
      const needle = norm(s);
      if (ptext.includes(needle)) assertions.push(pass(`page ${pageNo} contains ${JSON.stringify(s)}`, 'present'));
      else
        assertions.push(
          fail(
            `page ${pageNo} contains ${JSON.stringify(s)}`,
            'missing',
            'present',
            `page ${pageNo} does not contain ${JSON.stringify(s)} (page text: "${textSnippet(ptext, 200)}")`,
          ),
        );
    }
  }

  return { assertions };
}

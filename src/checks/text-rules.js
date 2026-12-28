import { pass, fail, textSnippet } from './results.js';

/**
 * Evaluate { contains, not_contains, matches, not_matches } against a string.
 * All expectations are arrays (normalized during spec validation).
 */
export function textRuleAssertions(text, rule, prefix, { label = 'output' } = {}) {
  const out = [];
  for (const s of rule.contains || []) {
    const q = JSON.stringify(s);
    if (text.includes(s)) out.push(pass(`${prefix} contains ${q}`, 'present'));
    else
      out.push(
        fail(
          `${prefix} contains ${q}`,
          'missing',
          'present',
          `${prefix} does not contain ${q} (${label}: "${textSnippet(text)}")`,
        ),
      );
  }
  for (const s of rule.not_contains || []) {
    const q = JSON.stringify(s);
    if (!text.includes(s)) out.push(pass(`${prefix} not_contains ${q}`, 'absent'));
    else
      out.push(
        fail(
          `${prefix} not_contains ${q}`,
          'present',
          'absent',
          `${prefix} contains forbidden text ${q} (${label}: "${textSnippet(text)}")`,
        ),
      );
  }
  for (const s of rule.matches || []) {
    if (new RegExp(s).test(text)) out.push(pass(`${prefix} matches /${s}/`, 'matched'));
    else
      out.push(
        fail(
          `${prefix} matches /${s}/`,
          'no match',
          'matched',
          `${prefix} does not match /${s}/ (${label}: "${textSnippet(text)}")`,
        ),
      );
  }
  for (const s of rule.not_matches || []) {
    if (!new RegExp(s).test(text)) out.push(pass(`${prefix} not_matches /${s}/`, 'no match'));
    else
      out.push(
        fail(
          `${prefix} not_matches /${s}/`,
          'matched',
          'no match',
          `${prefix} matches forbidden pattern /${s}/ (${label}: "${textSnippet(text)}")`,
        ),
      );
  }
  return out;
}

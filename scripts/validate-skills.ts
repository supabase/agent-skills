#!/usr/bin/env npx tsx
/**
 * Validate skill manifests under skills/.
 *
 * Root cause: skills are discovered by directory and the frontmatter of
 * SKILL.md is what an agent sees before deciding whether to load the skill.
 * A skill with an empty description, a name that disagrees with its folder,
 * or a copied-in TODO body is technically "published" by build-release.ts but
 * is unusable to an agent - and no CI step notices.
 *
 * Dependency-free, read-only. Exit 1 on validation errors, 2 when nothing was
 * found (so a broken --root does not silently pass).
 *
 *   npx tsx scripts/validate-skills.ts --check
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const REPO = join(import.meta.dirname ?? process.cwd(), '..');
const ROOT_FLAG = process.argv.indexOf('--root');
const ROOT = ROOT_FLAG > -1 ? join(REPO, process.argv[ROOT_FLAG + 1]) : join(REPO, 'skills');
const AS_JSON = process.argv.includes('--json');

const PLACEHOLDER = /\b(TODO|TBD|FIXME|lorem ipsum|placeholder|coming soon)\b/i;
const NAME_RE = /^[a-z][a-z0-9-]{1,63}$/;
const MAX_DESC = 1024;

function skillDirs(): string[] {
  let entries: string[];
  try { entries = readdirSync(ROOT); } catch { return []; }
  return entries
    .filter((e) => !e.startsWith('.'))
    .map((e) => join(ROOT, e))
    .filter((p) => { try { return statSync(p).isDirectory(); } catch { return false; } });
}

function frontmatter(body: string): Record<string, string> {
  const match = /^---\s*\n([\s\S]*?)\n---/.exec(body);
  if (!match) return {};
  const out: Record<string, string> = {};
  for (const line of match[1].split('\n')) {
    const m = /^([A-Za-z][\w-]*)\s*:\s*(.*)$/.exec(line.trim());
    if (m) out[m[1]] = m[2].trim().replace(/^["']|["']$/g, '');
  }
  return out;
}

const errors: string[] = [];
const skills: { name: string; description: string; lines: number }[] = [];

for (const dir of skillDirs()) {
  const folder = dir.split(/[\\/]/).pop() ?? '';
  const file = join(dir, 'SKILL.md');
  let body: string;
  try { body = readFileSync(file, 'utf8'); } catch { errors.push(`${folder}: missing SKILL.md`); continue; }
  const fm = frontmatter(body);
  if (!Object.keys(fm).length) errors.push(`${folder}: missing YAML frontmatter`);
  const name = fm.name ?? '';
  const description = fm.description ?? '';
  if (!NAME_RE.test(name)) errors.push(`${folder}: invalid or missing frontmatter name`);
  else if (name !== folder) errors.push(`${folder}: name "${name}" does not match folder`);
  if (!description) errors.push(`${folder}: empty description (agents use this to select the skill)`);
  else if (description.length > MAX_DESC) errors.push(`${folder}: description exceeds ${MAX_DESC} chars`);
  else if (PLACEHOLDER.test(description)) errors.push(`${folder}: placeholder description`);
  const content = body.replace(/^---\s*\n[\s\S]*?\n---/, '').trim();
  if (content.length < 40) errors.push(`${folder}: SKILL.md body is empty or too short`);
  if (PLACEHOLDER.test(content)) errors.push(`${folder}: placeholder text in SKILL.md body`);
  skills.push({ name: name || folder, description: description.slice(0, 80), lines: body.split('\n').length });
}

const report = { root: relative(REPO, ROOT), skills: skills.length, errors };
if (AS_JSON) console.log(JSON.stringify(report, null, 2));
else {
  console.log(`Skills: ${skills.length} in ${report.root}`);
  for (const s of skills) console.log(`  ${s.name} (${s.lines} lines) - ${s.description}`);
  if (errors.length) { for (const e of errors) console.error(`  - ${e}`); console.error(`\n${errors.length} problem(s).`); }
  else console.log('OK: frontmatter complete, names aligned, bodies non-placeholder.');
}
process.exitCode = errors.length ? 1 : skills.length === 0 ? 2 : 0;

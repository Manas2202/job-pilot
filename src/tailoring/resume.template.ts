import { escapeHtml as e } from '../common/text';
import { FactBank } from '../fact-bank/fact-bank.schema';

export interface ResumeContent {
  bulletsByRole: Record<string, string[]>; // roleId -> bullet texts, in order
  skills: { category: string; items: string[] }[];
}

function monthLabel(ym: string | null): string {
  if (!ym) return 'Present';
  const [y, m] = ym.split('-').map(Number);
  return `${new Date(Date.UTC(y, m - 1, 1)).toLocaleString('en-US', { month: 'short', timeZone: 'UTC' })} ${y}`;
}

/** Single-column, text-only layout: ATS parsers read it top to bottom with no tables or images. */
export function renderResumeHtml(fb: FactBank, content: ResumeContent): string {
  const p = fb.profile;
  const contact = [p.location, p.phone, p.email, ...Object.values(p.links)].filter((v) => v && !/TODO/i.test(v));
  const roles = fb.roles
    .filter((r) => (content.bulletsByRole[r.id] ?? []).length > 0)
    .map(
      (r) => `
    <div class="role">
      <div class="row"><span class="b">${e(r.title)} · ${e(r.company)}</span><span>${monthLabel(r.start)} – ${monthLabel(r.end)}</span></div>
      <ul>${content.bulletsByRole[r.id].map((t) => `<li>${e(t)}</li>`).join('')}</ul>
    </div>`,
    )
    .join('');

  return `<!doctype html>
<html><head><meta charset="utf-8"><title>${e(p.name)} — Resume</title>
<style>
  @page { size: A4; margin: 12mm 14mm; }
  * { box-sizing: border-box; }
  body { font-family: Arial, Helvetica, sans-serif; font-size: 10.5pt; line-height: 1.32; color: #111; margin: 0; }
  h1 { font-size: 18pt; margin: 0; }
  .headline { font-size: 11pt; margin: 2px 0 4px; }
  .contact { font-size: 9.5pt; color: #333; }
  h2 { font-size: 11pt; text-transform: uppercase; letter-spacing: .04em; border-bottom: 1px solid #999; margin: 10px 0 4px; padding-bottom: 1px; }
  .row { display: flex; justify-content: space-between; gap: 8px; }
  .b { font-weight: bold; }
  ul { margin: 2px 0 6px 16px; padding: 0; }
  li { margin: 0 0 2px; }
  p { margin: 0 0 3px; }
</style></head>
<body>
  <h1>${e(p.name)}</h1>
  <div class="headline">${e(p.headline)}</div>
  <div class="contact">${contact.map(e).join(' | ')}</div>
  ${p.summary ? `<h2>Summary</h2><p>${e(p.summary)}</p>` : ''}
  <h2>Skills</h2>
  ${content.skills.map((s) => `<p><span class="b">${e(s.category)}:</span> ${s.items.map(e).join(', ')}</p>`).join('')}
  <h2>Experience</h2>
  ${roles}
  <h2>Education</h2>
  ${fb.education
    .map(
      (ed) =>
        `<div class="row"><span class="b">${e(ed.degree)} · ${e(ed.institution)}${ed.grade ? ` · ${e(ed.grade)}` : ''}</span><span>${e(ed.start)} – ${e(ed.end)}</span></div>`,
    )
    .join('')}
</body></html>`;
}

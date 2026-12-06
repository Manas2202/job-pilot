import { z } from 'zod';

const YearMonth = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'expected YYYY-MM');

export const BulletSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/, 'bullet ids are lowercase-kebab'),
  onResume: z.boolean().default(true),
  text: z.string().min(10).max(450),
  skills: z.array(z.string()).default([]),
  metrics: z.array(z.string()).default([]),
  /** Real project names for prep briefs. Never rendered on the resume. */
  privateContext: z.string().optional(),
});

export const RoleSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  title: z.string().min(1),
  company: z.string().min(1),
  start: YearMonth,
  end: YearMonth.nullable(),
  bullets: z.array(BulletSchema).min(1),
});

export const SkillSchema = z.object({
  name: z.string().min(1),
  aliases: z.array(z.string()).default([]),
});

export const FactBankSchema = z
  .object({
    version: z.number().int(),
    profile: z.object({
      name: z.string().min(1),
      headline: z.string().min(1),
      email: z.string(),
      phone: z.string(),
      location: z.string(),
      links: z.record(z.string(), z.string()).default({}),
      yearsExp: z.number().positive(),
      noticePeriodDays: z.number().int().optional(),
      /** Fixed text. The tailor never rewrites the summary. */
      summary: z.string().optional(),
    }),
    skills: z
      .array(z.object({ category: z.string().min(1), items: z.array(SkillSchema).min(1) }))
      .min(1),
    excludedSkills: z.array(z.string()).default([]),
    roles: z.array(RoleSchema).min(1),
    education: z
      .array(
        z.object({
          degree: z.string(),
          institution: z.string(),
          start: z.string(),
          end: z.string(),
          grade: z.string().optional(),
        }),
      )
      .default([]),
  })
  .superRefine((fb, ctx) => {
    const skillNames = new Set(fb.skills.flatMap((c) => c.items.map((i) => i.name)));
    const ids = new Set<string>();

    fb.roles.forEach((role, ri) => {
      if (role.end !== null && role.end < role.start) {
        ctx.addIssue({ code: 'custom', path: ['roles', ri, 'end'], message: `${role.id}: end is before start` });
      }
      role.bullets.forEach((b, bi) => {
        const path = ['roles', ri, 'bullets', bi];
        if (ids.has(b.id)) ctx.addIssue({ code: 'custom', path, message: `duplicate bullet id "${b.id}"` });
        ids.add(b.id);
        for (const s of b.skills) {
          if (!skillNames.has(s)) {
            ctx.addIssue({ code: 'custom', path, message: `bullet "${b.id}" references unknown skill "${s}"` });
          }
        }
        for (const m of b.metrics) {
          if (!b.text.includes(m)) {
            ctx.addIssue({ code: 'custom', path, message: `bullet "${b.id}": metric "${m}" is not in its text` });
          }
        }
      });
    });

    const current = fb.roles.filter((r) => r.end === null);
    if (current.length > 1) {
      ctx.addIssue({ code: 'custom', path: ['roles'], message: 'only one role can have end = null' });
    }

    for (const ex of fb.excludedSkills) {
      if (skillNames.has(ex)) {
        ctx.addIssue({ code: 'custom', path: ['excludedSkills'], message: `"${ex}" is both a skill and excluded` });
      }
    }
  });

export type FactBank = z.infer<typeof FactBankSchema>;
export type FactBullet = z.infer<typeof BulletSchema>;
export type FactRole = z.infer<typeof RoleSchema>;

export function parseFactBank(raw: unknown): FactBank {
  const r = FactBankSchema.safeParse(raw);
  if (!r.success) {
    const lines = r.error.issues.map((i) => `  ${i.path.join('.')}: ${i.message}`);
    throw new Error(`Fact bank is invalid:\n${lines.join('\n')}`);
  }
  return r.data;
}

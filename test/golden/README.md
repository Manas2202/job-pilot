# Golden set

Real job descriptions with the fit range you expect. `npm run cli -- golden` scores each one with the
current prompt and fails if any score falls outside its range, so a prompt change that breaks scoring
shows up before it reaches your digest.

Aim for 20 files: ~6 you'd definitely apply to, ~8 borderline, ~6 clear rejects (wrong stack, 8+ years,
frontend, wrong city). Paste real JDs; the two samples here are synthetic placeholders.

```json
{
  "title": "Senior Backend Engineer",
  "company": "Example",
  "location": "Pune",
  "remote": false,
  "salaryText": "₹30–40L",
  "rawJD": "...full description...",
  "expected": { "minFit": 75, "maxFit": 100 }
}
```

This calls the LLM, so it costs a little each run.

// Summarises today's LLM calls from MongoDB. Run inside the app container:
//   docker compose exec -T app node - < scripts/llm-report.js
const mongoose = require('mongoose');
(async () => {
  await mongoose.connect(process.env.MONGO_URI);
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: process.env.TZ_NAME || 'Asia/Kolkata' }).format(new Date());
  const calls = mongoose.connection.db.collection('llmcalls');
  console.log('Day:', day);
  console.table(await calls.aggregate([
    { $match: { day } },
    { $group: { _id: { purpose: '$purpose', model: '$model', ok: '$ok' }, calls: { $sum: 1 }, avgIn: { $avg: '$inputTokens' }, avgOut: { $avg: '$outputTokens' }, cost: { $sum: '$costUsd' } } },
  ]).toArray().then((r) => r.map((x) => ({ ...x._id, calls: x.calls, avgIn: Math.round(x.avgIn), avgOut: Math.round(x.avgOut), cost: x.cost.toFixed(3) }))));
  const errs = await calls.aggregate([
    { $match: { day, ok: false } },
    { $group: { _id: { $substrCP: ['$error', 0, 160] }, n: { $sum: 1 } } },
    { $sort: { n: -1 } }, { $limit: 5 },
  ]).toArray();
  console.log('Top errors:'); for (const e of errs) console.log(`${e.n}x  ${e._id}`);
  await mongoose.disconnect();
})().catch((e) => { console.error(e); process.exit(1); });

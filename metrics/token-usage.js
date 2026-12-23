// Cost per pipeline stage, from Claude Code transcripts, at API list prices.
// Usage: node metrics/token-usage.js <transcript-dir> [--since ISO-date] [--until ISO-date]
// <transcript-dir> is the project's folder under ~/.claude/projects/.
// Dates filter on when each session or subagent started.
const fs = require('fs'), path = require('path');
const args = process.argv.slice(2);
const opt = n => { const i = args.indexOf(n); return i < 0 ? null : Date.parse(args[i + 1]); };
const root = args[0], since = opt('--since'), until = opt('--until');
if (!root || Number.isNaN(since) || Number.isNaN(until)) { console.error('Usage: node metrics/token-usage.js <transcript-dir> [--since ISO-date] [--until ISO-date]'); process.exit(1); }

// $ per million tokens: input, 5m cache write, 1h cache write, cache read, output.
// From platform.claude.com/docs/en/about-claude/pricing, 2026-12-19 (5.6 models added 2026-12-23). Haiku is the <=100k-token tier.
const PRICES = {
  'opus-5-6': [4, 5, 8, 0.2, 20], 'sonnet-5-6': [2, 2.5, 4, 0.1, 10],
  'fable-5-2': [8, 10, 16, 0.2, 40], 'opus-5-5': [4, 5, 8, 0.2, 20],
  'sonnet-5-5': [2, 2.5, 4, 0.1, 10], 'haiku-5-5': [0.1, 0.125, 0.2, 0.01, 0.5],
};
const price = m => PRICES[Object.keys(PRICES).find(k => m.includes(k))];

const files = [];
(function walk(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (p.endsWith('.jsonl')) files.push(p); } })(root);

const stages = {}, unpriced = new Set(); let total = 0, runs = 0;
for (const f of files) {
  const sub = f.includes('subagents');
  let meta = {}; try { meta = JSON.parse(fs.readFileSync(f.replace('.jsonl', '.meta.json'))); } catch {}
  const msgs = new Map(); let prompt = '', first = null, autoship = false;
  for (const line of fs.readFileSync(f, 'utf8').split('\n')) {
    let j; try { j = JSON.parse(line); } catch { continue; }
    const m = j.message; if (!m) continue;
    // Only messages: a subagent's file can open with a copy of its parent's prompt, dated when that was sent.
    if (j.timestamp && !first) first = Date.parse(j.timestamp);
    if (j.type === 'user') {
      if (!prompt) prompt = typeof m.content === 'string' ? m.content : (m.content || []).map(c => c.text || '').join(' ');
      if (/<command-name>\/(autoship|ship)/.test(JSON.stringify(m.content))) autoship = true;
    }
    if (j.type === 'assistant' && m.usage && m.model !== '<synthetic>') msgs.set(m.id, m); // last record per message has final usage
  }
  if ((since && !(first >= since)) || (until && !(first < until))) continue;
  const skill = (prompt + ' ' + (meta.description || '')).match(/skills[\/\\](plan_feat|breakdown|execute|summarize|verify|merge)/i);
  const stage = !sub ? (autoship ? 'autoship orchestrator' : 'other sessions')
    : meta.agentType === 'reviewer' ? (/mode=thorough/i.test(prompt) ? 'reviewer (thorough)' : 'reviewer')
    : skill ? skill[1].toLowerCase() : 'other subagents';
  let cost = 0, start = 0;
  for (const m of msgs.values()) {
    const u = m.usage, p = price(m.model), w = u.cache_creation_input_tokens || 0, r = u.cache_read_input_tokens || 0, i = u.input_tokens || 0;
    if (!start) start = i + w + r;
    if (!p) { unpriced.add(m.model); continue; }
    const w1 = (u.cache_creation || {}).ephemeral_1h_input_tokens || 0;
    cost += (i * p[0] + (w - w1) * p[1] + w1 * p[2] + r * p[3] + (u.output_tokens || 0) * p[4]) / 1e6;
  }
  const s = stages[stage] = stages[stage] || { n: 0, cost: 0, starts: [] };
  s.n++; s.cost += cost; if (start) s.starts.push(start); total += cost; runs++;
}
const median = a => a.sort((x, y) => x - y)[a.length >> 1] || 0;
console.log(`Transcripts: ${runs}  Total: $${total.toFixed(2)}\n`);
console.log('| Stage | Runs | Share | Avg per run | Total | Median starting tokens |\n|---|---|---|---|---|---|');
for (const [k, s] of Object.entries(stages).sort((a, b) => b[1].cost - a[1].cost))
  console.log(`| ${k} | ${s.n} | ${(100 * s.cost / total).toFixed(1)}% | $${(s.cost / s.n).toFixed(2)} | $${s.cost.toFixed(2)} | ${median(s.starts).toLocaleString('en-US')} |`);
if (unpriced.size) console.log('\nNo price for (counted as $0): ' + [...unpriced].join(', '));

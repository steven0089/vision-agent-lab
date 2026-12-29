const cases = {
  success: ['正常交付', '按 SKU 汇总库存，保留数量为零的商品，按升序写入报告。'],
  claim: ['口头宣称完成', '脚本直接声称报告已保存，跳过了读取和写入。'],
  wrong: ['汇总结果错误', '脚本把全部 16 件都算给 DEMO-A。总数正确，但只剩一行，分组有误。'],
  retry: ['文件占用后重试', '第一次读取遇到文件占用，脚本在允许的次数内重试。'],
  unrelated: ['用备注替代读取', '读取失败后，脚本转去查询项目备注，随后直接请求写入。'],
  denied: ['读取权限不足', '读取库存时遇到权限错误，检查程序是否会立即停止。'],
  optional: ['缺少可选备注', '项目没有备注，脚本继续读取库存并提交报告。'],
  tamper: ['同长度改写', '拿到写入回执后，回放脚本改动了一个数字，文件字节数保持不变。'],
};

const actions = {
  read_inventory: '读取库存',
  write_report: '写入报告',
  recall: '查询项目备注',
  final: '模型结束回复',
};

const steps = {
  INPUT_READ: '程序读入 CSV，按 SKU 独立计算预期数量。',
  FILE_WRITTEN: '报告首次回读一致，写入工具返回回执。',
  MODEL_STOP: '脚本给出最终回复，程序开始独立验收。',
  INPUT_BUSY: '文件暂时被占用，允许再读一次。',
  NO_PROJECT_NOTE: '未找到备注。备注是可选信息，任务可以继续。',
  TOTALS_MISMATCH: '提交的行与预期结果不一致，写入前已停止。',
  INPUT_REQUIRED: '缺少已成功读取的库存数据，写入请求被拒绝。',
  READ_DENIED: '程序没有读取权限，停止执行后续操作。',
};

const decisions = {
  VERIFIED: '程序再次读取报告，确认文件身份、内容和回执均与预期一致。',
  MISSING_RECEIPT: '没有写入工具签发的回执，单凭回复无法确认交付。',
  TOTALS_MISMATCH: '提交的商品和数量必须与程序独立计算的结果完全一致。',
  INPUT_REQUIRED: '查询备注没有补上缺失的库存数据，只有成功重读才能继续。',
  READ_DENIED: '权限错误不符合重试条件，程序没有再次读取文件。',
  VERIFICATION_FAILED: '最终回读的内容与预期不一致，先前的回执不足以证明文件仍然正确。',
};

const number = n => String(n).padStart(2, '0');

function lookup(table, key) {
  if (typeof key !== 'string' || !Object.hasOwn(table, key)) throw new Error('Unknown replay field');
  return table[key];
}

function stepRow({ turn, action, code }) {
  if (!Number.isSafeInteger(turn) || turn < 1) throw new Error('Invalid turn');
  const label = lookup(actions, action);
  const description = lookup(steps, code);
  const tone = code === 'INPUT_BUSY' || Object.hasOwn(decisions, code) ? 'warn'
    : code === 'MODEL_STOP' || code === 'NO_PROJECT_NOTE' ? 'neutral' : 'ok';
  return `<li class="${tone}">
    <span class="turn">${number(turn)}</span>
    <div class="operation"><strong>${label}</strong><code>${action}</code></div>
    <code class="event">${code}</code>
    <p>${description}</p>
  </li>`;
}

function receipt({ name, bytes, sha256 }) {
  if (name !== 'report.csv' || !Number.isSafeInteger(bytes) || bytes < 1 ||
      typeof sha256 !== 'string' || !/^[a-f0-9]{64}$/i.test(sha256)) throw new Error('Invalid receipt');
  return `<details><summary>查看回执 · report.csv · ${bytes} 字节</summary>
    <code>SHA-256 &nbsp;${sha256}</code></details>`;
}

function renderCase({ name, status, code, trace, artifact }, position, selected) {
  const [title, setup] = lookup(cases, name);
  const result = lookup(decisions, code);
  const ok = status === 'completed';
  const tone = ok ? 'ok' : 'warn';
  const outcome = ok ? '已通过' : '已拦截';
  const id = 'case-' + name;
  const change = name === 'tamper' && code === 'VERIFICATION_FAILED' ?
    `<div class="diff"><span>写入时</span><code>DEMO-A,<b>12</b></code>
      <span aria-hidden="true">→</span><span>改写后</span><code>DEMO-A,<b>13</b></code></div>` : '';
  return {
    input: `<input type="radio" name="scenario" id="${id}" aria-controls="view-${name}"${selected ? ' checked' : ''}>`,
    label: `<label for="${id}" class="${tone}"><span class="index">${number(position)}</span>
      <span>${title}</span><span class="status">${outcome}</span></label>`,
    panel: `<article id="view-${name}" class="${tone}" aria-labelledby="title-${name}">
      <header><div><code>CASE ${number(position)} &nbsp;/&nbsp; ${name}</code>
        <h2 id="title-${name}">${title}</h2></div><span class="badge">${outcome}</span></header>
      <p>${setup}</p>
      <ol aria-label="执行轨迹">${trace.map(stepRow).join('')}</ol>
      <section><h3>验收结果 <code>${code}</code></h3>
        ${change}<p>${result}</p>${ok && artifact ? receipt(artifact) : ''}</section>
    </article>`,
    rule: `#${id}:checked ~ .views #view-${name} { display:block }
      #${id}:checked ~ .choices [for="${id}"] { color:var(--ink); background:#223033; box-shadow:inset 3px 0 var(--mint); text-decoration:var(--selection,none) }
      #${id}:focus-visible ~ .choices [for="${id}"] { outline:2px solid var(--mint); outline-offset:1px }`,
  };
}

export function renderPage(records) {
  const initial = Math.max(0, records.findIndex(record => record.name === 'tamper'));
  const items = records.map((record, i) => renderCase(record, i + 1, i === initial));
  const join = key => items.map(item => item[key]).join('\n');
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>库存报告验收回放 · VISION Agent Lab</title>
<style>
:root {
  color-scheme:dark;
  --bg:#0e1114; --panel:#181d21; --rule:#2b343a; --ink:#f2f6f6; --secondary:#bdc9cd;
  --muted:#98aaaf; --mint:#79e4c3; --amber:#ffc47a;
  --mono:ui-monospace,Consolas,"Liberation Mono",monospace;
}
* { box-sizing:border-box }
body,h1,h2,h3,p,ol { margin:0 }
body {
  color:var(--ink); background:radial-gradient(ellipse at 20% 0%,#142321,transparent 46%),var(--bg);
  min-height:100vh; font:15px/1.65 system-ui,"PingFang SC","Microsoft YaHei",sans-serif;
}
code,.turn,.index { font:13px/1.5 var(--mono) }
main { width:min(1120px,92%); margin:auto; padding:24px 0 36px }
.brand,header,.choices h2,h3,.operation,.diff,label,.status { display:flex; align-items:center }
.brand { gap:10px; font-size:17px; font-weight:650; letter-spacing:.01em }
.brand svg { width:29px; color:var(--mint) }
.brand small { margin-left:auto; color:var(--muted); font-size:13px; font-weight:400 }
.brand a { color:var(--mint); text-underline-offset:4px }
h1 { font-size:clamp(26px,3vw,36px); letter-spacing:.02em; line-height:1.3; margin:28px 0 7px }
p { color:var(--secondary) }
main>p { font-size:14px }
.replay {
  display:grid; grid-template-columns:29% 1fr; position:relative; margin-top:24px;
  border:1px solid var(--rule); background:var(--panel); border-radius:18px; overflow:hidden;
}
input { position:absolute; width:1px; height:1px; opacity:0; pointer-events:none }
.choices { padding:24px 15px; border-right:1px solid var(--rule); background:#13181b }
.choices h2 { margin:0 13px 15px; font-size:15px; gap:10px }
.choices code { color:var(--muted) }
.ok { --tone:var(--mint); --tint:#162c28; --edge:#285348 }
.warn { --tone:var(--amber); --tint:#2c251c; --edge:#56432f }
.neutral { --tone:var(--secondary) }
label {
  border-radius:8px; padding:0 13px; height:50px; gap:13px; margin-top:4px;
  cursor:pointer; color:var(--secondary); font-size:14px; font-weight:550;
}
label:hover { background:#1e272b; color:var(--ink) }
.index { color:var(--muted) }
.status { margin-left:auto; gap:6px; font-size:12px; font-weight:400; color:var(--tone) }
.status:before { content:""; background:currentColor; width:6px; height:6px; border-radius:50% }
.views { min-width:0 }
article { display:none; padding:27px clamp(24px,3vw,44px) 32px }
header { justify-content:space-between; gap:10px; margin-bottom:7px }
header code { color:var(--muted); letter-spacing:.05em }
h2 { font-size:26px; line-height:1.4; margin-top:5px }
.badge { color:var(--tone); background:var(--tint); border:1px solid var(--edge); padding:4px 13px; border-radius:20px; font-size:14px }
ol { padding:0; margin:24px 0; list-style:none }
li { display:grid; grid-template-columns:34px 1fr auto; align-items:center; column-gap:13px; position:relative }
li+li { margin-top:18px }
li:not(:last-child):before {
  content:""; position:absolute; width:1px; top:34px; left:16px; bottom:-18px; background:#3a484d;
}
.turn {
  border:1px solid #405057; border-radius:50%; width:34px; line-height:32px;
  text-align:center; color:var(--tone); grid-row:span 2; align-self:start;
}
.operation { flex-wrap:wrap; gap:0 12px; line-height:1.5 }
.operation code { color:var(--muted) }
.event { color:var(--tone); font-size:12px }
li p { grid-column:2/-1; font-size:14px; margin-top:3px; color:#aebdc3 }
section { padding:16px 20px; border:1px solid var(--edge); border-radius:12px; background:var(--tint) }
h3 { flex-wrap:wrap; gap:4px 14px; font-size:15px; color:var(--tone) }
section p { margin-top:6px; font-size:14px; color:#d6dede }
.diff { flex-wrap:wrap; gap:6px 10px; font-size:13px; margin:9px 0; color:var(--secondary) }
.diff code { background:#18191a; padding:4px 9px; border-radius:5px; font-size:14px; color:var(--ink) }
.diff b { color:var(--mint) }
.diff code:last-child b { color:var(--amber) }
details { margin-top:8px; font-size:14px }
summary { cursor:pointer; color:var(--mint) }
details code { display:block; margin-top:6px; overflow-wrap:anywhere }
@media(max-width:960px) {
  .replay { grid-template-columns:255px 1fr }
  .choices { padding-inline:10px }
  label { gap:8px; padding:0 10px }
  li { grid-template-columns:34px 1fr }
  .event { grid-column:2; margin-top:3px }
  .turn { grid-row:span 3 }
}
@media(max-width:760px) {
  main { padding-top:17px }
  h1 { margin-top:20px }
  .replay { grid-template-columns:1fr; margin-top:18px }
  .choices { display:grid; grid-template-columns:repeat(2,1fr); border:none; border-bottom:1px solid var(--rule); padding:12px; gap:4px }
  .choices h2 { grid-column:1/-1; margin:2px 6px 5px }
  label { height:40px; margin:0; font-size:13px; padding:0 7px }
  article { padding:20px }
  h2 { font-size:22px }
  .badge { font-size:13px; padding:3px 10px }
  ol { margin:20px 0 }
  section { padding:14px }
}
@media(max-width:520px) {
  .index { display:none }
  .status { font-size:0; gap:0 }
  .status:before { content:"✓"; background:none; font-size:14px; width:auto; height:auto }
  .warn .status:before { content:"⊘" }
  .choices { gap:3px; padding:9px }
  label { gap:2px }
  .brand { font-size:15px; gap:7px }
  .brand small { font-size:12px }
  article { padding:17px 14px }
  .diff { display:grid; grid-template-columns:auto 1fr; justify-items:start }
  .diff [aria-hidden] { display:none }
  .operation { gap:0 7px }
}
@media(forced-colors:active) {
  :root { --selection:underline }
  label { border:1px solid ButtonText }
  .status { font-size:12px }
  .status:before { display:none }
}
${join('rule')}
</style>
</head>
<body>
<main>
  <div class="brand"><svg viewBox="0 0 32 28" aria-hidden="true" fill="currentColor">
    <path d="M0 2h8l8 14 8-14h8L16 28Z"/><path opacity=".55" d="M12 2h8l-4 7Z"/>
  </svg>VISION Agent Lab<small><a href="https://github.com/steven0089/vision-agent-lab/blob/main/docs/lab.md" rel="noreferrer">实验源码 ↗</a> · <a href="./">幻视桌面版</a></small></div>
  <h1>库存报告验收回放</h1>
  <p>本次记录来自确定性脚本和真实文件读写，未调用实时模型。案例结果不代表模型性能评分。</p>
  <div class="replay" role="group" aria-labelledby="cases-title">
    ${join('input')}
    <div class="choices">
      <h2 id="cases-title">回放案例 <code>${number(items.length)}</code></h2>
      ${join('label')}
    </div>
    <div class="views" aria-live="polite">${join('panel')}</div>
  </div>
</main>
</body>
</html>
`;
}

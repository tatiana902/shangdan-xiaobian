const $ = id => document.getElementById(id);
const {sample, sampleResult, instruction, validateScript, parseResult} = OpeningDesk;
let provider = '';
let version = 0;
let review;
let reviewedScript;
function message(value) { $('status').textContent = value; }
function clearReview() {
  version++;
  review = null;
  $('result').hidden = $('record').hidden = true;
  $('empty').hidden = false;
  $('source').textContent = '待分析';
  $('analyze').disabled = false;
  $('note').value = '';
  $('count').textContent = $('script').value.length + ' / 6000';
  message('');
}
function renderReview(script, value, source) {
  review = value;
  reviewedScript = script;
  $('source').textContent = source;
  $('decision').textContent = value.action === 'keep' ? '建议保留原开场' : '建议从正文前置';
  $('quote').textContent = value.quote;
  $('reason').textContent = value.reason;
  const index = script.indexOf(value.quote);
  const mark = document.createElement('mark');
  mark.textContent = value.quote;
  $('context').replaceChildren(script.slice(0, index),mark,script.slice(index + value.quote.length));
  $('empty').hidden = $('record').hidden = true;
  $('note').value = '';
  $('result').hidden = false;
  message('');
}
function example() {
  $('script').value = sample;
  clearReview();
  renderReview(sample,sampleResult,'预设示例');
}
function mode() {
  $('analyze').textContent='分析开场';
  $('mode').textContent=provider?'生成服务 · '+provider:'从本机工作台提交分析。';
}
async function analyze() {
  if(location.protocol==='file:')throw Error('请从 http://127.0.0.1:4179/opening.html 打开工具。');
  const script = validateScript($('script').value);
  const current = ++version;
  $('analyze').disabled = true;
  message('正在核对原稿中的开场候选句…');
  try {
    const res = await fetch('/api/review',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({script})});
    const data = await res.json();
    if (current !== version) return;
    if (!res.ok) throw new Error(data.error || '分析暂时失败，请重试。');
    renderReview(script,parseResult(JSON.stringify(data),script),(data.provider||'AI')+' 分析');
  } catch (error) {
    if (current === version) message(error.message);
  } finally {
    if (current === version) $('analyze').disabled = false;
  }
}
function choose(adopt) {
  if (!review) return;
  const firstLine = reviewedScript.split('\n')[0];
  const opening = firstLine.match(/^.*?[。！？!?](?:[”」』])?/)?.[0] || firstLine;
  $('choice').textContent = adopt ? '采用建议' : '保留原开头';
  $('finalText').value = adopt ? review.quote : opening;
  $('record').hidden = false;
  $('saved').textContent = '';
  $('finalText').focus();
}
function save() {
  if (!$('finalText').value.trim()) { $('saved').textContent = '请先填写你决定使用的开头。'; return; }
  const text = [
    '# 商单小编 · 改稿记录', '日期：' + new Date().toLocaleDateString('zh-CN'), '来源：' + $('source').textContent,
    '## 原稿', reviewedScript, '## 建议', $('decision').textContent, review.quote, review.reason,
    '## 作者决定', $('choice').textContent, '最终开头：' + $('finalText').value.trim(), '理由：' + ($('note').value.trim() || '未填写')
  ].join('\n\n');
  const url = URL.createObjectURL(new Blob(['\uFEFF',text],{type:'text/markdown;charset=utf-8'}));
  const link = document.createElement('a');
  link.href = url; link.download = '开场改稿记录-' + Date.now() + '.md'; link.click();
  setTimeout(() => URL.revokeObjectURL(url),1000);
  $('saved').textContent = '已生成改稿记录。';
}
function handle(id, action) {
  $(id).addEventListener('click',async () => {
    try { await action(); } catch (error) { message(error.message); }
  });
}
handle('example',example);
handle('analyze',analyze);
handle('adopt',() => choose(true));
handle('retain',() => choose(false));
handle('save',save);
$('script').addEventListener('input',clearReview);
$('scriptFile').onchange=async()=>{
  const file=$('scriptFile').files[0];if(!file)return;
  try{
    const text=await MaterialReader.read(file,'samples');
    if(text.length>6000)throw Error('这份稿件超过 6000 字，请选取要分析的段落。');
    $('script').value=text;clearReview();message('已导入 '+file.name);
  }catch(error){message(error.message);}finally{$('scriptFile').value='';}
};
example();
mode();
if (location.protocol === 'http:' || location.protocol === 'https:') {
  fetch('/api/status').then(r => r.json()).then(data => {provider = data.provider||''; mode();}).catch(() => {});
}

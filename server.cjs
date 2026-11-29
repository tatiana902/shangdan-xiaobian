const http = require('node:http');
const fs = require('node:fs/promises');
const path = require('node:path');
const {execFile} = require('node:child_process');
const { instruction, validateScript, parseResult } = require('./dist/core.js');
const studio = require('./dist/studio-core.js');

const {connection,codexText} = require('./model.cjs');
let generating = 0;
const port = Number(process.env.PORT || 4179);
const assets = new Map([
  ['/', ['index.html', 'text/html']], ['/index.html',['index.html','text/html']],
  ['/style.css',['style.css','text/css']], ['/core.js',['core.js','text/javascript']], ['/app.js',['app.js','text/javascript']],
  ['/opening.html',['opening.html','text/html']], ['/studio.css',['studio.css','text/css']],
  ['/studio-core.js',['studio-core.js','text/javascript']], ['/studio.js',['studio.js','text/javascript']],
  ...['imports.js','word.js','voice.js','workflow.js','vendor/jszip.min.js'].map(file=>['/'+file,[file,'text/javascript']])
]);
function json(res, status, value) {
  res.writeHead(status, {'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});
  res.end(JSON.stringify(value));
}
async function readBytes(req, limit) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw new Error('文件或材料超出单次导入上限。');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}
async function readBody(req) {
  let data;
  try { data = JSON.parse((await readBytes(req,1600000)).toString('utf8')); }
  catch { throw new Error('无法读取脚本，请重新提交。'); }
  return data;
}
async function pdfText(req,res) {
  try {
    const input=await readBytes(req,32*1024*1024);
    if(!input.subarray(0,1024).includes('%PDF-'))throw Error('所选文件缺少 PDF 标识。');
    const text=await new Promise((resolve,reject)=>{
      const child=execFile('pdftotext',['-layout','-enc','UTF-8','-','-'],{encoding:'utf8',timeout:35000,maxBuffer:4000000,windowsHide:true},(err,stdout)=>{
        if(err)reject(Error(err.code==='ENOENT'?'本机缺少 pdftotext，请先导出文本再上传。':'无法读取这份 PDF，请检查是否带密码或内容过大。'));
        else resolve(stdout.trim());
      });
      child.stdin.on('error',()=>{});child.stdin.end(input);
    });
    if(!text)throw Error('没有文字层，请先对扫描件进行文字识别。');
    json(res,200,{text});
  } catch(err){json(res,422,{error:err.message});}
}
async function review(req, res, isStudio) {
  let script, system, user;
  try {
    const body = await readBody(req);
    if (isStudio) {
      ({system,user} = studio.request(body?.task,body?.data));
    } else {
      script = validateScript(body?.script);
      system = instruction;
      user = JSON.stringify({script});
    }
  }
  catch (err) { return json(res,400,{error:err.message}); }
  if(generating>=3)return json(res,429,{error:'已有任务正在生成，请稍后重试。'});
  const cancel=new AbortController();
  res.once('close',()=>{if(!res.writableEnded)cancel.abort();});
  generating++;
  try {
    const {live,provider}=await connection();
    if(!live)return json(res,503,{error:'生成服务未连接。请在本机登录 Codex 后重试。'});
    let content;
    if(provider==='Codex'){
      content=await codexText(system,user,cancel.signal);
    }else{
      const upstream=await fetch('https://api.deepseek.com/chat/completions',{
        method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+process.env.DEEPSEEK_API_KEY},
        body:JSON.stringify({model:process.env.DEEPSEEK_MODEL||'deepseek-flash',thinking:{type:'disabled'},
          ...(isStudio?{}:{response_format:{type:'json_object'}}),max_tokens:isStudio?8192:600,
          messages:[{role:'system',content:system},{role:'user',content:user}]}),
        signal:AbortSignal.any([cancel.signal,AbortSignal.timeout(isStudio?150000:50000)])
      });
      if(!upstream.ok)throw Error('模型服务返回 '+upstream.status+'。'+({401:'请核对本地 API Key。',402:'请检查模型账户余额。',429:'请稍后重试。'}[upstream.status]||'请稍后重试。'));
      const data=await upstream.json(),choice=data.choices?.[0];
      if(choice?.finish_reason==='length')throw Error('模型输出超过单次长度，请缩短要求后重试。');
      content=choice?.message?.content;
    }
    if(!res.destroyed)json(res,200,isStudio?{text:studio.result(content),provider}:{...parseResult(content,script),provider});
  }catch(error){if(!res.destroyed)json(res,502,{error:error.message||'生成未完成，请重试。'});}
  finally{generating--;}
}
const server = http.createServer(async (req,res) => {
  const host = req.headers.host;
  if (host !== '127.0.0.1:' + port && host !== 'localhost:' + port) return json(res,403,{error:'请从本机地址打开。'});
  const route = new URL(req.url,'http://127.0.0.1').pathname;
  try {
    if (req.method === 'GET' && route === '/api/status') return json(res,200,{...(await connection()),studio:true});
    if (req.method === 'POST' && route === '/api/pdf') {
      if ((req.headers.origin && req.headers.origin !== 'http://' + host) || req.headers['content-type'] !== 'application/pdf')
        return json(res,403,{error:'请从工作台导入 PDF。'});
      return await pdfText(req,res);
    }
    if (req.method === 'POST' && ['/api/review','/api/studio'].includes(route)) {
      if ((req.headers.origin && req.headers.origin !== 'http://' + host) ||
          req.headers['content-type']?.split(';')[0] !== 'application/json') return json(res,403,{error:'请从本页面提交。'});
      return await review(req,res,route === '/api/studio');
    }
    if (req.method !== 'GET' || !assets.has(route)) return json(res,404,{error:'没有这个页面。'});
    const [file,type] = assets.get(route);
    const body = await fs.readFile(path.join(__dirname,'dist',file));
    res.writeHead(200,{'Content-Type':type + '; charset=utf-8','Cache-Control':'no-store'});
    res.end(body);
  } catch { json(res,502,{error:'连接暂时失败或超时，请重试。'}); }
});
server.on('error',error => { console.error('启动失败：',error.message); process.exitCode = 1; });
server.listen(port,'127.0.0.1',() => console.log('商单小编 http://127.0.0.1:' + port));

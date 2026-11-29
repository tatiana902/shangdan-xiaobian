'use strict';
const $ = id => document.getElementById(id);
const all = selector => Array.from(document.querySelectorAll(selector));
const key = 'opening-studio.commercial.v1';
const styleInputs = ['samples','persona'];
const readingInputs = ['brief','scope','singleScope','format','template','idea','resources','reference'];
const fields = [...styleInputs,...readingInputs,'style','reading','draft','feedback','original','changes','edited','kind','attach'];
const tasks = {
  style:['style','style','提炼风格卡'], brief:['brief','reading','解读需求与稿件'],
  draft:['draft','draft','生成初稿'], rewrite:['revise','draft','修改当前脚本'],
  editOriginal:['revise','edited','以原稿为底修改'], editLatest:['revise','edited','继续修改已有稿件']
};
const defaults = () => ({...Object.fromEntries(fields.map(id=>[id,''])),kind:'脚本',attach:false,singleScope:false,history:{draft:[],edited:[]},styleBasis:'',autoStyle:false,readingBasis:'',page:'voice'});
const signature = (doc, keys) => JSON.stringify(keys.map(key=>doc[key]));
const creatorFields=['samples','persona','style','styleBasis','autoStyle','modelStyle','earlierStyle'];
function loadUser() {
  const doc = {...defaults(),creatorID:'first',creators:[{id:'first',name:'我的风格卡'}],modelStyle:'',earlierStyle:''};
  try {
    const old = JSON.parse(localStorage.getItem(key));
    if (!old) return doc;
    for (const field of [...fields,'styleBasis','autoStyle','modelStyle','earlierStyle','readingBasis','page']) {
      if (typeof old[field] === typeof doc[field]) doc[field] = old[field];
    }
    if(Array.isArray(old.creators) && old.creators.every(c=>typeof c?.id==='string' && typeof c.name==='string') && old.creators.some(c=>c.id===old.creatorID)){
      doc.creatorID=old.creatorID;doc.creators=old.creators;
    }
    if(doc.reading && doc.readingBasis===signature(doc,readingInputs.filter(k=>k!=='format')))doc.readingBasis=signature(doc,readingInputs);
    for (const target of ['draft','edited']) {
      if (Array.isArray(old.history?.[target])) doc.history[target] = old.history[target].filter(x=>x && typeof x.text === 'string' && typeof x.label === 'string');
    }
  } catch { /* Blank workspace if browser storage is unavailable. */ }
  return doc;
}
const doc=loadUser();
let live=false,timer;
const sequence={};
function toast(message) {
  $('notice').textContent = message; $('notice').hidden = false;
  clearTimeout(timer); timer = setTimeout(()=>{$('notice').hidden=true;},6500);
}
function persist() {
  try { localStorage.setItem(key,JSON.stringify(doc)); $('saveStatus').textContent='已保存到本机'; }
  catch { $('saveStatus').textContent='浏览器存储不可用，请下载稿件'; }
}
function setPage(page) {
  if (!['voice','brand','writing','existing'].includes(page)) page='voice';
  for (const section of all('[data-section]')) section.hidden = section.id !== page;
  for (const btn of all('[data-page]')) {
    if (btn.dataset.page === page) btn.setAttribute('aria-current','step');
    else btn.removeAttribute('aria-current');
  }
  doc.page=page;
  $('notice').hidden=true;
  persist();
}
function changed(id, keys) {
  return Boolean(doc[id] && doc[id+'Basis'] !== signature(doc,keys));
}
function refreshMaterials() {
  const hasEdit=Boolean(doc.edited.trim());
  $('reviseExisting').dataset.task=hasEdit?'editLatest':'editOriginal';
  $('reviseExisting').textContent=hasEdit?'继续修改并下载 Word':'修改并下载 Word';
  $('restartOriginal').hidden=!hasEdit;
  for(const b of all('[data-export]'))b.disabled=!doc[b.dataset.export].trim();
  const staleStyle = changed('style',styleInputs), staleBrief = changed('reading',readingInputs);
  $('checkStyle').hidden=!staleStyle;
  $('checkReading').hidden=!staleBrief;
  $('styleHint').textContent=staleStyle?'风格素材已更新。请重新提炼，或核对并编辑这张卡。':'可以编辑模型的总结，也可以直接填写自己的风格要求。';
  $('readingHint').textContent=staleBrief?'合作资料已更新。请重新解读，或核对并编辑这份解读。':'逐项核对后直接编辑。写初稿时将同时参考这份解读和 brief 原文。';
  $('brandCarry').textContent=doc.style.trim()?'写稿时会使用当前博主的风格卡':'写稿前可以补充博主风格卡';
  $('writeCarry').textContent=doc.brief.trim()?'根据本单资料生成新稿':'生成新稿前请先添加品牌 brief';
  const items=[['品牌原文',doc.brief?'已添加':'待添加'],['执行范围',doc.scope || (doc.singleScope?'待选定':'未指定')],['需求解读',staleBrief?'资料有更新':doc.reading?'已带入':'生成脚本时自动解读'],['风格卡',staleStyle?'素材有更新':doc.style?'已填写':'未填写'],['交付类型',doc.format || '跟随本单 brief'],['脚本模板',doc.template?'使用本单模板':'按交付类型组织'],['创意与拍摄条件',[doc.idea,doc.resources].filter(Boolean).length+' / 2 项']];
  $('materials').replaceChildren(...items.map(([label,value])=>{
    const row=document.createElement('div'),state=document.createElement('span');
    row.className='material';state.textContent=value;row.append(label,state);return row;
  }));
}
function renderHistory(target) {
  const entries=doc.history[target], box=$(target+'History');box.replaceChildren();
  if (!entries.length) return;
  const list=document.createElement('details'),title=document.createElement('summary');
  list.className='history';title.textContent='查看版本记录（'+entries.length+'）';list.append(title);
  entries.forEach((item,i)=>{
    const entry=document.createElement('article'),label=document.createElement('strong'),text=document.createElement('pre');
    label.textContent='V'+(i+1)+' · '+item.label;text.textContent=item.text;entry.append(label,text);
    if(item.note){const note=document.createElement('p');note.textContent='修改意见：'+item.note;entry.append(note);}
    list.prepend(entry);
  });
  list.prepend(title);box.append(list);
}
function previewTable(id) {
  const box=$(id+'Table'), table=ScriptStudio.storyboard(doc[id]);
  box.replaceChildren();
  if(!table)return;
  const toggle=document.createElement('details'),label=document.createElement('summary');
  toggle.className='history';
  label.id=id+'TableLabel';
  label.textContent='分镜表预览 · '+table.rows.length+' 镜'+(table.seconds===null?'':' · 合计 '+table.seconds+' 秒');
  const scroll=document.createElement('div'), grid=document.createElement('table');
  scroll.className='tableScroll';
  scroll.tabIndex=0;
  scroll.setAttribute('role','region');
  scroll.setAttribute('aria-labelledby',label.id);
  for (const [i,row] of [table.columns,...table.rows].entries()){
    const tr=grid.insertRow();
    for (const value of row) {
      const cell=document.createElement(i===0?'th':'td');
      if(i===0)cell.scope='col';
      cell.textContent=value;tr.append(cell);
    }
  }
  scroll.append(grid);toggle.append(label,scroll);box.append(toggle);
}
for (const id of ['original','draft','edited']){
  const box=document.createElement('div');box.id=id+'Table';$(id).after(box);
}
function hydrate() {
  for (const id of fields) {if($(id).type==='checkbox') $(id).checked=doc[id];else $(id).value=doc[id];}
  updateProfile();
  for (const id of ['original','draft','edited'])previewTable(id);
  refreshMaterials();renderHistory('draft');renderHistory('edited');setPage(doc.page);
}
for (const id of fields) {
  $(id).addEventListener('input',()=>{
    if(id==='original' && doc.original!==$(id).value && doc.edited.trim()){
      remember('edited',doc.edited,'上份稿件的编辑稿','');
      doc.edited='';$('edited').value='';previewTable('edited');renderHistory('edited');
    }
    doc[id]=$(id).type==='checkbox'?$(id).checked:$(id).value;
    if(['original','draft','edited'].includes(id))previewTable(id);
    if(id==='style'){doc.modelStyle='';doc.autoStyle=false;doc.styleBasis=signature(doc,styleInputs);updateProfile();}
    if(styleInputs.includes(id))updateProfile();
    if(id==='reading')doc.readingBasis=signature(doc,readingInputs);
    refreshMaterials();persist();
  });
  if ($(id).tagName==='TEXTAREA') $(id).maxLength=id==='samples'?160000:24000;
}
for(const button of all('[data-page],[data-next]'))button.addEventListener('click',()=>{
  setPage(button.dataset.page || button.dataset.next);
  window.scrollTo({top:0});
});
for(const [id,field,inputs] of [['checkStyle','style',styleInputs],['checkReading','reading',readingInputs]]){
  $(id).onclick=()=>{doc[field+'Basis']=signature(doc,inputs);refreshMaterials();persist();};
}
$('useTemplate').onclick=()=>{
  const standard='镜号｜景别｜画面内容｜口播｜花字｜预估时长（S）｜备注';
  if(doc.template && doc.template!==standard && !confirm('用七列分镜模板替换当前模板？'))return;
  $('template').value=doc.template=standard;refreshMaterials();persist();
};
$('compare').onclick=()=>{
  if(!doc.original.trim())return toast('先放入需要核对的脚本或大纲。');
  if(doc.reference && doc.reference!==doc.original && !confirm('用这篇原稿替换需求解读中的对照稿？'))return;
  $('reference').value=doc.reference=doc.original;refreshMaterials();setPage('brand');$('brief').focus();
};
function prepare(action) {
  const [task,target,title]=tasks[action];
  const external=action==='editOriginal'||action==='editLatest';
  const shared=!external||doc.attach;
  const values=shared?{...doc}:{};
  if(shared && changed('reading',readingInputs))values.reading='';
  values.singleScope=shared && doc.singleScope ? '是' : '';
  if(task==='revise') {
    values.manuscript=external?(action==='editOriginal'?doc.original:doc.edited):doc.draft;
    values.feedback=external?doc.changes:doc.feedback;
    values.kind=external?doc.kind:(doc.format || '沿用当前稿件形式');
  }
  const req=ScriptStudio.request(task,values);
  return {action,target,title,req,before:doc[target],creatorID:doc.creatorID};
}
function remember(target,text,label,note) {
  const history=doc.history[target];
  if(text.trim() && history.at(-1)?.text!==text)history.push({text,label,note});
}
function applyOutput(job,raw,source,quiet=false) {
  const fresh=prepare(job.action);
  if(fresh.req.user!==job.req.user || fresh.before!==job.before || (fresh.creatorID!==job.creatorID && (job.target==='style'||job.target==='draft'||doc.attach)))throw Error('博主、材料或底稿已更新，请用最新内容重新发起本轮任务。');
  const target=job.target;
  let text=ScriptStudio.result(raw);
  if(target==='style'){
    const answer=VoiceProfile.modelAnswer(text,VoiceProfile.sources(doc.samples,doc.persona));
    doc.modelStyle=text;
    text=VoiceProfile.asText(answer);
  }
  if(['draft','edited'].includes(target)){
    remember(target,doc[target],'上次编辑稿','');
    if(job.action==='editOriginal')remember(target,doc.original,'导入的原稿','');
    remember(target,text,job.title+' · '+source,job.req.data.feedback||'');
  }
  doc[target]=text;$(target).value=text;
  if(target==='style'){doc.autoStyle=false;doc.styleBasis=signature(doc,styleInputs);updateProfile();$('styleEditor').open=false;}
  if(target==='reading')doc.readingBasis=signature(doc,readingInputs);
  if(job.req.task==='revise'){const field=target==='draft'?'feedback':'changes';doc[field]='';$(field).value='';}
  refreshMaterials();if(doc.history[target]){renderHistory(target);previewTable(target);}persist();
  if(quiet)return;
  if(!$(target).closest('[data-section]').hidden){if(target==='style')$('profilePanel').scrollIntoView({block:'start'});else $(target).focus();}
  if(target==='style'||target==='reading')toast('已写入'+(target==='style'?'风格卡':'需求解读')+'，可以继续编辑。');
}
function report(message, failed=false){
  const status=$('generationStatus');
  status.hidden=!message;status.textContent=message;status.classList.toggle('failed',failed);
}
async function exportWord(target){
  const title=target==='draft'?'商单脚本':doc.kind+'修改稿';
  const blob=await ScriptWord.create(doc[target],title);
  const url=URL.createObjectURL(blob),link=document.createElement('a');
  link.href=url;link.download=title+'-'+new Date().toISOString().replace(/[:.]/g,'-')+'.docx';
  document.body.append(link);link.click();link.remove();
  setTimeout(()=>URL.revokeObjectURL(url),60000);
}
async function generate(job,quiet=false){
  const id=(sequence[job.target]||0)+1;sequence[job.target]=id;
  if(location.protocol==='file:')throw Error('请从本机工作台 http://127.0.0.1:4179 打开网页后生成。');
  const res=await fetch('/api/studio',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({task:job.req.task,data:job.req.data})});
  const data=await res.json();
  if(!res.ok)throw Error(data.error||'模型暂时不可用，请重试。');
  if(id!==sequence[job.target])throw Error('当前材料已切换，请重新提交。');
  applyOutput(job,data.text,data.provider||'AI',quiet);
}
let activeTask=false;
let filesReading=0;
const clearGroups={
  voice:{fields:creatorFields,targets:['style'],message:'清空当前博主的上传素材、风格总结和旧风格卡？清空后无法恢复。'},
  brand:{fields:[...readingInputs,'reading','readingBasis'],targets:['reading'],message:'清空本单 brief、模板、创意、拍摄条件、对照稿及需求解读？清空后无法恢复。'},
  writing:{fields:['draft','feedback'],targets:['draft'],message:'清空当前脚本、修改意见及全部脚本版本记录？清空后无法恢复。'},
  existing:{fields:['original','changes','edited','kind','attach'],targets:['edited'],message:'清空已有原稿、修改意见、修改稿及全部改稿版本记录？清空后无法恢复。'}
};
function clearSection(section){
  if(activeTask||filesReading)return;
  const group=clearGroups[section];
  if(!confirm(group.message))return;
  const empty={...defaults(),modelStyle:'',earlierStyle:''};
  for(const field of group.fields)doc[field]=empty[field];
  for(const target of group.targets){
    sequence[target]=(sequence[target]||0)+1;
    if(doc.history[target])doc.history[target]=[];
  }
  if(section==='voice'){
    delete doc.creators.find(c=>c.id===doc.creatorID).saved;
    $('styleEditor').open=false;$('earlierStyle').open=false;
  }
  for(const item of all('#'+section+' .uploadLog'))item.replaceChildren();
  for(const item of all('#'+section+' input[type=file]'))item.value='';
  hydrate();
  report('本模块内容已清空');
}
for(const button of all('[data-clear]'))button.onclick=()=>clearSection(button.dataset.clear);
function updateTaskButtons(){
  for(const b of all('[data-task]'))b.disabled=activeTask || filesReading>0;
  for(const b of all('[data-clear],#deleteCreator'))b.disabled=activeTask || filesReading>0;
}
async function run(button,automatic=false){
  if(activeTask||filesReading)return;
  const action=button.dataset.task;
  const label=button.textContent;
  activeTask=true;updateTaskButtons();
  try{
    const initial=prepare(action);
    const delivers=['draft','edited'].includes(initial.target);
    if(action==='draft'){
      if(doc.page!=='writing'){
        setPage('writing');
        window.scrollTo({top:0});
      }
      if(!doc.reading.trim()||changed('reading',readingInputs)){
        report('正在解读本单 brief，完成后自动写稿…');
        button.textContent='正在解读…';
        await generate(prepare('brief'),true);
        if(initial.before!==doc.draft || initial.creatorID!==doc.creatorID || initial.req.data.style!==prepare(action).req.data.style)
          throw Error('写稿期间风格卡或底稿已更新，请重新生成。');
      }
    }
    button.textContent='正在生成…';
    report(({draft:'正在按本单模板写稿，完成后自动下载 Word…',rewrite:'正在按本轮意见修改脚本…',brief:'正在逐项核对本单要求…',style:'正在从这位博主的作品中提炼风格…'})[action]||'正在修改稿件…');
    await generate(prepare(action));
    if(delivers){
      await exportWord(initial.target);
      report('稿件已保存到工作区，已发起 Word 下载。编辑后可点击「下载当前 Word」再次导出。');
    }else report(action==='brief'?'需求解读已生成，可直接核对或生成脚本。':'风格总结已更新，写稿时会自动带入。');
  }catch(error){
    const message=(automatic?'深入分析未完成，已保留本地风格总结。':'')+(error.message==='Failed to fetch'?'连接工作台失败，请检查本机服务后重试。':error.message);
    report(message,true);toast(message);
  }finally{
    activeTask=false;updateTaskButtons();button.textContent=label;refreshMaterials();
  }
}
for(const btn of all('[data-task]'))btn.onclick=()=>run(btn);
for(const btn of all('[data-export]'))btn.onclick=()=>exportWord(btn.dataset.export).catch(err=>toast(err.message));
wireImports();
hydrate();
if(location.protocol==='file:'){
  const entry=document.createElement('a');entry.href='http://127.0.0.1:4179/';entry.textContent='打开本机工作台生成 Word';
  $('connection').replaceChildren(entry);
}else{
  fetch('/api/status').then(r=>r.json()).then(status=>{
    live=status.live===true && status.studio===true;
    $('autoAnalyzeOption').hidden=!live;
    $('connection').textContent=live?'生成服务 · '+status.provider+'（提交时处理本轮材料）':'生成服务未连接 · 请检查本机模型登录状态';
  }).catch(()=>{$('connection').textContent='本机生成服务暂时无法连接';});
}

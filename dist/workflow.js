let profile;
function renderCreatorList(){
  $('creatorSelect').replaceChildren(...doc.creators.map(c=>{
    const option=document.createElement('option');option.value=c.id;option.textContent=c.name;return option;
  }));
  $('creatorSelect').value=doc.creatorID;
}
function switchCreator(id){
  const next=doc.creators.find(c=>c.id===id);
  if(!next || next.id===doc.creatorID)return;
  const prior=doc.creators.find(c=>c.id===doc.creatorID);
  prior.saved=Object.fromEntries(creatorFields.map(k=>[k,doc[k]]));
  for(const field of creatorFields){
    const fallback=field==='autoStyle'?true:'';
    doc[field]=typeof next.saved?.[field]===typeof fallback?next.saved[field]:fallback;
  }
  delete next.saved;
  doc.creatorID=id;
  sequence.style=(sequence.style||0)+1;
  for(const field of ['samples','persona','style'])$(field).value=doc[field];
  const log=document.querySelector('#voice .uploadLog');if(log)log.replaceChildren();
  $('creatorForm').hidden=true;$('styleEditor').open=false;$('earlierStyle').open=false;
  renderCreatorList();updateProfile();refreshMaterials();persist();
}
function updateProfile(){
  const basis=signature(doc,styleInputs);
  if(!doc.autoStyle && doc.styleBasis && doc.styleBasis!==basis){
    if(doc.style.trim())doc.earlierStyle=doc.style;
    doc.style='';doc.modelStyle='';doc.autoStyle=true;
  }
  profile=VoiceProfile.analyze(doc.samples,doc.persona);
  const current=doc.creators.find(c=>c.id===doc.creatorID);
  const box=$('voiceCards');box.replaceChildren();
  $('earlierStyle').hidden=!doc.earlierStyle;$('earlierText').textContent=doc.earlierStyle;
  let answer=profile, mode='本地原文分析';
  if(doc.modelStyle && doc.styleBasis===basis){
    try{answer=VoiceProfile.modelAnswer(doc.modelStyle,profile.inputs);mode='AI 风格总结';}
    catch{doc.modelStyle='';}
  }
  if(doc.autoStyle || (!doc.style.trim() && !doc.styleBasis)){
    doc.style=profile.active;doc.autoStyle=true;doc.styleBasis=basis;$('style').value=doc.style;
  }else if(!doc.modelStyle){
    mode='自行编辑';
  }
  $('profileStats').textContent=(current?.name||'')+' · '+mode;
  if(mode==='自行编辑'){
    const text=document.createElement('pre');text.textContent=doc.style||'当前风格卡为空。';
    box.append(text);return;
  }
  if(!profile.inputs.length){
    const empty=document.createElement('p');empty.className='emptyProfile';
    empty.textContent='上传当前博主的作品后，这里会显示写作习惯和对应原句。';box.append(empty);return;
  }
  const intro=document.createElement('p');intro.className='profileIntro';intro.textContent=answer.overview;box.append(intro);
  const grid=document.createElement('div');grid.className='profileGrid';
  for(const card of answer.cards){
    const item=document.createElement('article'),h=document.createElement('h4'),p=document.createElement('p');
    h.textContent=card.title;p.textContent=card.observation;item.append(h,p);
    for(const ex of card.examples){
      const quote=document.createElement('blockquote'),cite=document.createElement('cite');
      quote.textContent=ex.quote.length>155?ex.quote.slice(0,155)+'…':ex.quote;
      cite.textContent=ex.name;item.append(quote,cite);
    }
    grid.append(item);
  }
  box.append(grid);
}
const fileRoles={
  samples:'历史作品', persona:'人设资料', brief:'品牌 brief', template:'脚本模板',reference:'对照稿件',
  draft:'当前草稿', feedback:'本轮反馈',original:'已有脚本或大纲',changes:'改稿意见'
};
function wireImports() {
  renderCreatorList();
  $('creatorSelect').onchange=()=>switchCreator($('creatorSelect').value);
  $('newCreator').onclick=()=>{$('creatorForm').hidden=false;$('creatorName').focus();};
  $('cancelCreator').onclick=()=>{$('creatorForm').hidden=true;};
  $('deleteCreator').onclick=()=>{
    if(activeTask||filesReading)return;
    const current=doc.creators.find(c=>c.id===doc.creatorID);
    if(!confirm('删除博主「'+current.name+'」及其上传素材、风格总结和旧风格卡？删除后无法恢复。'))return;
    const removedID=current.id;
    let next=doc.creators.find(c=>c.id!==removedID);
    if(!next){
      next={id:crypto.randomUUID(),name:'我的风格卡'};
      doc.creators.push(next);
    }
    switchCreator(next.id);
    doc.creators=doc.creators.filter(c=>c.id!==removedID);
    renderCreatorList();persist();
    report('已删除博主「'+current.name+'」');
  };
  $('creatorForm').onsubmit=e=>{
    e.preventDefault();const name=$('creatorName').value.trim();if(!name)return;
    const id=crypto.randomUUID();doc.creators.push({id,name});$('creatorName').value='';switchCreator(id);
    document.querySelector('#voice .uploader').scrollIntoView({block:'start'});
  };
  for(const box of all('[data-upload]')){
    const roles=box.dataset.upload.split(',');
    const picker=document.createElement('input'), role=document.createElement('select'), choose=document.createElement('button');
    const bar=document.createElement('div'), hint=document.createElement('p'),log=document.createElement('ul');
    box.className='uploader';bar.className='uploadBar';role.setAttribute('aria-label','本次文件用途');
    for(const id of roles){const opt=document.createElement('option');opt.value=id;opt.textContent=fileRoles[id];role.append(opt);}
    picker.type='file';picker.multiple=true;picker.accept=MaterialReader.supported;picker.hidden=true;
    picker.id='upload-'+roles[0];choose.type='button';choose.className='soft';choose.textContent='选择文件';
    choose.onclick=()=>picker.click();hint.className='uploadHint';
    hint.textContent='可多选或拖入 · DOCX、XLSX、文字 PDF、TXT、MD、CSV、TSV';
    log.className='uploadLog';log.setAttribute('aria-live','polite');
    const tag=document.createElement('label');tag.textContent='文件用途';tag.append(role);
    bar.append(tag,choose);box.append(bar,hint,picker,log);
    let busy=false;
    async function ingest(files){
      if(!files.length || busy)return;
      const target=role.value, startingCreator=doc.creatorID;
      const originalValue=doc[target],append=target==='samples'||target==='persona';
      if(!append && originalValue.trim() && !confirm('用选中的文件替换「'+fileRoles[target]+'」中的当前内容？'))return;
      busy=true;filesReading++;updateTaskButtons();role.disabled=true;choose.disabled=true;choose.textContent='正在读取…';log.replaceChildren();
      let analyzeStyle=false;
      const accepted=[];const seen=new Set();
      const limit=target==='samples'?160000:24000;
      let size=append?originalValue.length:0;
      function report(msg,ok){const li=document.createElement('li');li.className=ok?'ok':'error';li.textContent=msg;log.append(li);}
      try{
        for(const file of files){
          try {
            const text=await MaterialReader.read(file,target);
            const title=file.name.replace(/[\r\n]/g,' ');
            const content=target==='samples'?'【作品：'+title+'】\n'+text:target==='persona'?'【人设：'+title+'】\n'+text:text;
            if(seen.has(content)||(append && originalValue.includes(content))){report(file.name+' · 已导入，跳过重复内容',true);continue;}
            if(size+content.length+2>limit)throw Error('超过本栏 '+limit+' 字上限，请减少篇数或分批精简。');
            seen.add(content);size+=content.length+2;accepted.push(content);report(file.name+' · 已读取 '+text.length+' 字',true);
          }catch(error){report(file.name+' · '+error.message,false);}
        }
        if(!accepted.length)return;
        if(styleInputs.includes(target)&&startingCreator!==doc.creatorID){log.replaceChildren();toast('当前博主已变更，请为当前博主重新选择文件。');return;}
        if(!append && doc[target]!==originalValue){report('读取期间正文已变动，保留了当前编辑。请重新选择文件。',false);return;}
        const combined=[append?doc[target]:'',...accepted].filter(Boolean).join('\n\n');
        if(combined.length>limit){report('当前内容已超过本栏上限，请缩短后重试。',false);return;}
        if(target==='draft')remember('draft',doc.draft,'导入前的编辑稿','');
        $(target).value=combined;$(target).dispatchEvent(new Event('input',{bubbles:true}));
        if(target==='draft'){remember('draft',combined,'上传的草稿','');renderHistory('draft');}
        persist();
        if(styleInputs.includes(target) && doc.page==='voice'){
          $('profilePanel').scrollIntoView({behavior:'smooth',block:'start'});
          toast('素材已读入，风格总结已更新。');
        }else{toast('已写入「'+fileRoles[target]+'」。');}
        analyzeStyle=styleInputs.includes(target) && live && $('autoAnalyze').checked;
      }finally{busy=false;filesReading--;updateTaskButtons();choose.disabled=false;role.disabled=false;choose.textContent='选择文件';picker.value='';}
      if(analyzeStyle)await run(document.querySelector('[data-task="style"]'),true);
    }
    picker.onchange=()=>ingest(Array.from(picker.files)).catch(e=>toast(e.message));
    box.ondragover=e=>{e.preventDefault();box.classList.add('over');};
    box.ondragleave=()=>box.classList.remove('over');
    box.ondrop=e=>{e.preventDefault();box.classList.remove('over');ingest(Array.from(e.dataTransfer.files)).catch(err=>toast(err.message));};
  }
}

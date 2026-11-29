const MaterialReader = (() => {
  const supported = '.docx,.xlsx,.pdf,.txt,.md,.csv,.tsv';
  const spoken = /^(?:口播(?:台词|文案|内容)?|口播[／/＋+].*|台词|旁白|配音(?:文案)?|发布正文|文案|字幕|解说词|台词[／/].*)$/;
  const feedback = /(?:品牌|客户|供应商|编导|审核|平台|修改|铂乾).*(?:意见|建议|反馈)|^(?:反馈|修改意见|批注)$/;
  const header = /^(镜号|镜头号|分镜|序号|镜头序号|景别|拍摄场景|画面(?:内容|信息|描述)?|口播.*|旁白|花字|时长.*|预估时长.*|备注.*|图片顺序|配图|图序|文案)$/;
  const heading = /^(?:[一二三四五六七八九十\d]+[、.．]\s*)?(标题|封面|内容方向|内容大纲|脚本大纲|正文|开头|开场|引入|结尾|主题|植入(?:方式)?|画面内容|视频标题|发布文案|话题|图片规划|图文框架|拍摄思路)(?:[：:\s]|$)/;
  function xml(text) {
    const tree = new DOMParser().parseFromString(text,'application/xml');
    if (tree.getElementsByTagName('parsererror').length) throw Error('文档结构无法读取，请重新另存文件。');
    return tree;
  }
  const elements=(node,name)=>Array.from(node.getElementsByTagNameNS('*',name));
  const words=node=>elements(node,'t').map(x=>x.textContent).join('');
  async function part(zip,name) {
    const entry=zip.file(name);
    if(!entry)return null;
    if(entry._data?.uncompressedSize>24000000)throw Error('文档中的文本表过大，请分开导入。');
    return xml(await entry.async('string'));
  }
  async function word(zip){
    const file=await part(zip,'word/document.xml');
    if(!file)throw Error('找不到 Word 正文。');
    const body=elements(file,'body')[0], blocks=[];
    for(const child of body.children){
      if(child.localName==='tbl'){
        blocks.push(elements(child,'tr').map(row=>Array.from(row.children).filter(c=>c.localName==='tc').map(c=>elements(c,'p').map(words).filter(Boolean).join(' '))));
      }else{
        const pars=child.localName==='p'?[child]:elements(child,'p');
        for(const p of pars){const line=words(p).trim();if(line)blocks.push(line);}
      }
    }
    const notes=await part(zip,'word/comments.xml');
    return {blocks,notes:notes?elements(notes,'comment').map(words).filter(Boolean):[]};
  }
  async function excel(zip){
    const book=await part(zip,'xl/workbook.xml'), links=await part(zip,'xl/_rels/workbook.xml.rels');
    if(!book||!links)throw Error('找不到 Excel 工作表。');
    const shared=await part(zip,'xl/sharedStrings.xml'), strings=shared?elements(shared,'si').map(words):[];
    const lookup=new Map(elements(links,'Relationship').filter(x=>x.getAttribute('TargetMode')!=='External').map(x=>[x.getAttribute('Id'),x.getAttribute('Target')]));
    const blocks=[];
    for(const sheet of elements(book,'sheet')){
      if(['hidden','veryHidden'].includes(sheet.getAttribute('state')))continue;
      const target=lookup.get(sheet.getAttribute('r:id'));if(!target)continue;
      const name=new URL(target,'https://office.invalid/xl/').pathname.slice(1);
      const file=await part(zip,name);if(!file)continue;
      const rows=[];
      for(const row of elements(file,'row')){
        const cells=[];
        for(const cell of elements(row,'c')){
          const ref=cell.getAttribute('r')?.match(/^[A-Z]+/)?.[0];
          const i=ref?Array.from(ref).reduce((n,c)=>n*26+c.charCodeAt(0)-64,0)-1:cells.length;
          const raw=elements(cell,'v')[0]?.textContent ?? '';
          const value=cell.getAttribute('t')==='s'?strings[Number(raw)] : cell.getAttribute('t')==='inlineStr'?words(cell):raw;
          if(value?.trim() && i<256)cells[i]=value.trim().replace(/[\r\n]+/g,' ');
        }
        if(cells.length)rows.push(Array.from(cells,v=>v||''));
      }
      if(rows.length){
        const start=Math.min(...rows.slice(0,10000).map(r=>r.findIndex(Boolean)));
        blocks.push('〔工作表 '+sheet.getAttribute('name')+'〕',rows.map(r=>r.slice(start)));
      }
    }
    return {blocks,notes:[]};
  }
  function extract({blocks,notes},role,filename){
    const full=[], voice=[], headers=[], comments=[...notes], prose=[], outline=[];
    for(const block of blocks){
      if(typeof block==='string'){
        full.push(block);
        if(!block.startsWith('〔工作表'))prose.push(block);
        const label=block.match(heading);if(label)headers.push(label[1]);
        const columns=block.split(/[|｜\t,]/).map(c=>c.trim()).filter(Boolean);
        if(columns.filter(c=>header.test(c)).length>=2 && columns.every(c=>c.length<36))headers.push(columns.join('｜'));
        continue;
      }
      let voiceCol=-1, feedbackCols=[];
      for(const cells of block){
        const row=cells.map(c=>c.trim()), visible=row.filter(Boolean);
        const line=row.join('\t');full.push(line);
        if(visible.length===1 && visible[0].length>24)prose.push(visible[0]);
        if(visible.length>=2 && /^(内容方向|内容大纲|视频达人结构|叙事结构|文案结构|创意方向|开头|引入|转折|收尾|结尾|植入方式)/.test(visible[0])){
          if(visible[1].length>10)outline.push(visible[0]+'：'+visible[1]);
          headers.push(visible[0].split(/[（(]/)[0].trim());
        }
        const names=row.map(c=>c.replace(/[（(].*?[)）]/g,'').replace(/\s+/g,''));
        const index=names.findIndex(c=>spoken.test(c));
        const isHeader=visible.length>=2 && visible.every(c=>c.length<35) && (index>=0||names.filter(c=>header.test(c)).length>=2);
        if(isHeader){
          const version=names.findIndex(v=>/^V\d+(?:\.\d+)?$/i.test(v));
          voiceCol=names[index]==='文案' && version>=0?version:index;
          feedbackCols=names.flatMap((v,i)=>feedback.test(v)?[i]:[]);
          headers.push(visible.join('｜'));continue;
        }
        if(/^(?:话题|评论区|图片规划|顺序|总时长|图片[（【])/.test(visible[0])){voiceCol=-1;feedbackCols=[];}
        if(voiceCol>=0 && row[voiceCol]?.length>7 && !/^(?:话题|评论|供应商|品牌建议|顺序|达人|图片|根据给到)/.test(visible[0]))voice.push(row[voiceCol].replace(/^(?:口播后期配音?|在教室对镜口播|对镜口播)[：:]\s*/,''));
        else if(voiceCol<0 && visible.length===2 && spoken.test(visible[0]))voice.push(visible[1]);
        if(feedbackCols.length){
          const last=feedbackCols.at(-1);
          for(const i of feedbackCols.slice(0,-1))if(row[i]?.length>3)comments.push(row[i]);
          for(const cell of row.slice(last))if(cell.length>3)comments.push(cell);
        }
        if(feedback.test(visible[0]||''))comments.push(...visible.slice(1));
        if(visible.length<4 && heading.test(visible[0]||''))headers.push(visible[0].match(heading)[1]);
      }
    }
    if(role==='template'){
      const structure=Array.from(new Set(headers));
      if(!structure.length)throw Error('没有识别到模板栏目，请把需要的表头或段落名粘到模板框。');
      return structure.join('\n');
    }
    if(['feedback','changes'].includes(role)&&comments.length)return [...new Set(comments)].join('\n');
    if(role==='persona' && voice.length){
      const self=full.filter(line=>/^(?:博主)?(?:人设|受众|达人类型|身份|账号定位|语气|表达偏好)[：:\t]/.test(line));
      return [...new Set(self),...Array.from(new Set(voice),line=>'〔口播原文〕'+line)].join('\n');
    }
    if(role==='samples'){
      if(voice.length)return [...new Set(voice)].join('\n');
      if(outline.length)return [...new Set(outline)].map(line=>'〔大纲结构〕'+line).join('\n');
      const candidates=prose.flatMap(p=>p.split(/\n/)).filter(s=>s.trim()&&!/https?:\/\/|^〔工作表|^(达人昵称|达人类型|账号名称|主页链接|发布档期|反馈|备注|品牌要求|修改意见|参考链接|必提|必须|拍摄要求|画面[：:]|参考标题|发布话题)/i.test(s));
      if(/大纲|框架|模板/.test(filename)){
        const plans=candidates.filter(s=>s.trim().length>12 && !/^(合作博主|合作品牌|合作形式|提交时间)/.test(s));
        if(plans.length)return plans.map(line=>'〔大纲结构〕'+line).join('\n');
      }
      if(!candidates.length)throw Error('没有识别到作者正文。可直接粘贴作品原文，或选用含口播、文案列的稿件。');
      return candidates.join('\n');
    }
    return full.join('\n');
  }
  async function read(file,role){
    if(file.size>32*1024*1024)throw Error('文件超过 32 MB，请另存精简版。');
    const ext=file.name.split('.').pop().toLowerCase();
    let material;
    if(['docx','xlsx'].includes(ext)){
      const zip=await JSZip.loadAsync(await file.arrayBuffer());
      material=ext==='docx'?await word(zip):await excel(zip);
    }else if(ext==='pdf'){
      if(location.protocol==='file:')throw Error('请在本机预览地址打开工作台后导入 PDF。');
      const res=await fetch('/api/pdf',{method:'POST',headers:{'Content-Type':'application/pdf'},body:file});
      let data;try{data=await res.json();}catch{throw Error('请启动新版本机服务后导入 PDF。');}
      if(!res.ok)throw Error(data.error||'PDF 解析失败。');
      material={blocks:data.text.split(/\n/),notes:[]};
    }else if(['txt','md','tsv','csv'].includes(ext)){
      const bytes=await file.arrayBuffer();let value;
      try{value=new TextDecoder('utf-8',{fatal:true}).decode(bytes);}catch{value=new TextDecoder('gb18030').decode(bytes);}
      material={blocks:value.split(/\r?\n/),notes:[]};
    }else throw Error('请将旧版 Office 或 WPS 文件另存为 DOCX 或 XLSX，再导入。');
    const text=extract(material,role,file.name).trim();
    if(!text)throw Error('没有可读取的文字。扫描件请先识别文字。');
    return text;
  }
  return {supported,read};
})();

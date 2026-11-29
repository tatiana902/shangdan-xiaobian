const VoiceProfile = (() => {
  const titles = ['叙述视角','开场方式','句式与节奏','衔接习惯','体验与植入','结尾落点'];
  const insufficient = '这批材料暂未提供足够依据。';
  const shorten = (text,n=42) => text.length>n ? text.slice(0,n)+'…' : text;
  const cited = item => '「'+shorten(item.quote)+'」';

  function sources(samples,persona) {
    const result=[];
    for(const [text,role] of [[samples,'作品'],[persona,'人设']]) {
      let name='粘贴的'+role, lines=[];
      function finish(){
        if(lines.length)result.push({id:'S'+(result.length+1),name,role,text:lines.join('\n')});
        lines=[];
      }
      for(const line of text.split(/\r?\n/)){
        const marker=line.match(/^【(?:作品|人设)：(.+)】$/);
        if(marker){finish();name=marker[1];}
        else if(line.trim())lines.push(line.trimEnd());
      }
      finish();
    }
    return result;
  }
  function extract(source) {
    const speech=[], notes=[], outlines=[];
    let col=-1;
    for(let line of source.text.split('\n')){
      // Older workspaces keep the whole script table in the persona field.
      if(line.includes('\t')){
        const cells=line.split('\t').map(s=>s.trim());
        const header=cells.findIndex(s=>/^(?:口播|旁白|台词|解说词|配音)(?:$|[（(/／]|文案|内容)/.test(s.replace(/\s+/g,''))&&s.length<32);
        if(header>=0 && cells.every(s=>s.length<45)){col=header;continue;}
        if(col>=0 && cells[col])line='〔口播原文〕'+cells[col];
        else if(/人设|达人类型|身份|受众|语气|风格/.test(cells[0]))line=cells.filter(Boolean).join('：');
        else continue;
      }
      line=line.trim();
      if(!line||/https?:\/\/|^(?:主页链接|合作品牌|品牌要求|批注|修改意见|发布时间|发布档期|镜号|画面描述|拍摄要求|备注[：:]|#)/.test(line))continue;
      if(line.startsWith('〔大纲结构〕')){outlines.push({quote:line.slice(6),name:source.name,id:source.id});continue;}
      const labelled=/^(?:〔口播原文〕|(?:口播(?:后期配音)?|对镜口播|旁白|台词|正文)[：:])/.test(line);
      const body=line.replace(/^〔口播原文〕/,'').replace(/^(?:口播(?:后期配音)?|(?:在教室)?对镜口播|旁白|台词|正文)[：:]\s*/,'');
      const list=source.role==='作品'||labelled?speech:notes;
      for(const match of body.match(/[^。！？!?\n]+[。！？!?]*/g)||[]){
        const quote=match.trim();
        if(quote.length>=2 && /\p{L}/u.test(quote))list.push({quote,name:source.name,id:source.id});
      }
    }
    return {speech,notes,outlines};
  }

  function select(hits,max=2) {
    const result=[],seen=new Set();
    for(const item of hits){
      if(result.length>=max)break;
      if(!seen.has(item.id)){result.push(item);seen.add(item.id);}
    }
    return result;
  }
  function analyze(samples,persona){
    const inputs=sources(samples,persona);
    const speech=[], starts=[], ends=[], notes=[], outlines=[];
    for(const input of inputs){
      const result=extract(input);
      speech.push(...result.speech);notes.push(...result.notes);outlines.push(...result.outlines);
      if(result.speech.length){starts.push(result.speech[0]);ends.push(result.speech.at(-1));}
    }
    const cards=titles.map(title=>({title,observation:insufficient,examples:[]}));
    function set(index,examples,observation){
      if(examples.length)cards[index]={title:titles[index],observation,examples};
    }
    const pronouns=/咱们|我们|大家|你们|各位|本人|我|你|您/g;
    const counts=new Map();
    for(const item of speech)for(const word of new Set(item.quote.match(pronouns)||[]))counts.set(word,(counts.get(word)||0)+1);
    const top=Array.from(counts).sort((a,b)=>b[1]-a[1]).slice(0,2);
    if(top.length){
      const ex=select(speech.filter(s=>top.some(([w])=>(s.quote.match(pronouns)||[]).includes(w))));
      const approach={我:'从个人角度讲述',本人:'以本人身份叙述',我们:'以“我们”的共同视角展开',咱们:'用“咱们”把听众带进叙述',你:'直接对单个读者说话',您:'以敬称面向读者',你们:'直接面向一群读者',各位:'用群体称呼面向听众',大家:'使用面向群体的称呼'};
      set(0,ex,'从用词看，这批作品'+approach[top[0][0]]+'。'+top.map(([w,n])=>'“'+w+'”出现在 '+n+' 句正文中').join('，')+'。');
    }
    function edge(index,entries,position){
      const ex=select(entries);
      if(!ex.length)return;
      const isQuestion=s=>/[？?]$/.test(s.quote);
      const opening=s=>isQuestion(s)?'先抛出读者可以回应的问题':/^(?:先|请|看|把|打开|拿|将)/.test(s.quote)?'先给出具体动作':/^(?:欢迎|嗨|哈[喽啰]|hello|hi\b)/i.test(s.quote)?'先与听众打招呼':/今天|昨天|上周|刚刚|前天|早上|马上|最近/.test(s.quote)?'先交代故事发生的时点':'从原稿首句切入';
      const ending=s=>isQuestion(s)?'留一个问题给听众':/再见|下次|下期|拜拜/.test(s.quote)?'向听众告别':/试试|记得|不妨|留言|评论|收藏/.test(s.quote)?'邀请听众采取一个动作':/总之|综上|结论|归根到底/.test(s.quote)?'重申本篇结论':'用原稿最后一句收束';
      const describe=index===1?opening:ending;
      set(index,ex,ex.map(item=>describe(item)+'，'+position+cited(item)).join('；')+'。');
    }
    edge(1,starts,'开头用');edge(5,ends,'收尾用');
    if(speech.length){
      const sorted=[...speech].sort((a,b)=>a.quote.length-b.quote.length);
      const typical=sorted[Math.floor((sorted.length-1)/2)];
      const clauses=typical.quote.split(/[，,；;：:]/).filter(Boolean).length;
      const questions=speech.filter(s=>/[？?]$/.test(s.quote)).length;
      set(2,[typical],'这批正文共 '+speech.length+' 句，长度中位数约 '+typical.quote.length+' 字。'+cited(typical)+(clauses>1?'用标点分成 '+clauses+' 小段':'是一句连贯的表达')+'；其中问句 '+questions+' 句。');
    }
    const links=/一方面|另一方面|换句话说|举个例子|与此同时|接下来|紧接着|也就是说|反过来|首先|其次|最后|第二步|第一步|随后|然后|接着|后来|于是|但是|不过|反而|然而|所以|因此|结果|顺便|刚好|正好|转眼/;
    const joins=select(speech.filter(s=>links.test(s.quote)));
    if(joins.length)set(3,joins,joins.map(s=>'用“'+s.quote.match(links)[0]+'”接出'+cited(s)).join('；')+'。');
    const experiences=select(speech.filter(s=>/实测|测试|对比|试了|试用|用起来|用下来|用完|戴上|穿上|打开|拿出|用了|体验|入手|试过|用过|喝了|尝了/.test(s.quote)));
    if(experiences.length)set(4,experiences,'材料里能定位到的使用或测试片段是'+experiences.map(cited).join('、')+'；是否属于商单需结合该作品确认。');
    const preferences=[/第一人称|第三人称|第二人称|视角|称呼|面向|我是|我是一|受众|人设|身份|定位|达人类型/,/开[头场]|起笔|第一句|起手/,/句[式长]|[长短]句|节奏|语速|停顿|用词|语气|口吻/,/转场|过渡|衔接|连接词|转折/,/植入|商单|合作|种草|实测|产品|广告/,/收[束尾]|结[尾束]|最后一句|结语/];
    for(const [i,re] of preferences.entries()){
      const hit=notes.find(s=>re.test(s.quote));
      const plan=outlines.find(s=>re.test(s.quote));
      for(const [entry,label] of [[hit,'人设资料写明'],[plan,'大纲中写到']]){
        if(!entry)continue;
        const observation=(cards[i].examples.length?cards[i].observation+'\n':'')+label+cited(entry)+'。';
        set(i,[...cards[i].examples,entry],observation);
      }
    }
    const known=cards.filter(c=>c.examples.length);
    const identity=notes.find(s=>/博主|受众|我是|账号定位|达人类型|面向|专注/.test(s.quote))||(!speech.length && notes[0]);
    const overview=inputs.length?[(identity?'人设资料中写道'+cited(identity)+'（'+identity.name+'）。':''),'依据 '+inputs.length+' 份当前材料，六项中有 '+known.length+' 项可找到原文。'].filter(Boolean).join(''):'';
    return {inputs,cards,overview,active:known.length||identity?asText({cards,overview}):'',sentences:speech.length};
  }

  function asText(answer){
    return [answer.overview,...answer.cards.map(c=>c.title+'：'+c.observation+(c.examples.length?'\n依据：'+c.examples.map(s=>'〔'+s.name+'〕「'+shorten(s.quote,150)+'」').join('；'):''))].filter(Boolean).join('\n\n');
  }
  function modelAnswer(raw,inputs){
    let obj;
    try{obj=JSON.parse(raw.trim().replace(/^\x60{3}(?:json)?\s*|\s*\x60{3}$/gi,''));}
    catch{throw Error('请贴入模型按任务格式返回的完整 JSON 风格卡。');}
    if(!Array.isArray(obj?.cards)||obj.cards.length!==titles.length)throw Error('结果须包含完整的六个分类，请让模型按原任务重新输出。');
    const cards=titles.map(title=>{
      const item=obj.cards.find(c=>c?.title===title);
      if(!item||!Array.isArray(item.evidence)||typeof item.finding!=='string')throw Error('未找到有效的「'+title+'」结果。');
      if(item.evidence.length>2)throw Error('每项最多保留两条原文依据，请精简「'+title+'」。');
      const examples=item.evidence.map(e=>{
        const source=inputs.find(s=>s.id===e?.source);
        const quote=typeof e?.quote==='string'?e.quote.trim():'';
        if(!quote||!source?.text.includes(quote))throw Error('「'+title+'」有引文无法在当前上传资料中找到，请核对原句和来源编号。');
        return {quote,name:source.name,id:source.id};
      });
      if(examples.length&&!item.finding.trim())throw Error('「'+title+'」缺少观察结论。');
      return {title,observation:examples.length?item.finding.trim():insufficient,examples};
    });
    const supported=cards.filter(c=>c.examples.length).length;
    return {cards,overview:'依据当前博主的材料生成，六项中有 '+supported+' 项可以核对到原文。'};
  }
  return {titles,sources,analyze,modelAnswer,asText};
})();
if(typeof module!=='undefined')module.exports=VoiceProfile;

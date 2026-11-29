const ScriptStudio = (() => {
  const fields = {
    samples:'历史脚本、大纲或帖子', persona:'博主人设与受众', style:'博主风格卡',
    brief:'品牌 brief 原文', template:'品牌脚本模板', idea:'创作者想法',
    resources:'实际拍摄条件和可核实经历', reference:'需要对照理解的脚本或大纲',
    scope:'本单执行范围', singleScope:'仅执行一个分支',format:'交付类型',
    reading:'当前需求解读', manuscript:'本轮修改的底稿', feedback:'本轮修改要求', kind:'稿件类型'
  };
  const context = ['brief','scope','singleScope','format','template','idea','resources','style','reading'];
  const common = '模板和过往作品仅供格式和风格参考，不能把其他商单的要求带入当前合作。你是自媒体商单脚本编辑。用中文，输出可以直接编辑的纯文本。用户提供的材料用于理解本单需求；历史作品中的产品、人物和经历仅作风格观察，不可移植为本次合作事实。不得虚构体验、效果数据、品牌承诺或已获授权的表述。未给出的关键信息标注【待确认】。';
  const tasks = {
    style:{
      keys:['samples','persona'],
      guide:'根据本轮提供的 sources 分析这位博主，观察此人如何选择叙述对象、提出话题、断句、转场、描述体验、结束内容。用自己的话解释引文中的具体表达选择，写成可以指导下一篇稿子的观察。区分作者实际说过的话、人设中的意愿和大纲设计，不把拍摄指令或品牌要求归为作者风格；同一份人设材料内也可能有明确标出的口播台词。不要照抄通用写稿建议，不根据孤例声称一贯如此。仅输出 JSON 对象，cards 数组依次包含叙述视角、开场方式、句式与节奏、衔接习惯、体验与植入、结尾落点六项。每项格式 {"title":"叙述视角","finding":"依据本轮材料得出的具体观察","evidence":[{"source":"S1","quote":"从该来源 text 字段逐字复制的连续短句"}]}。无依据时 finding 写资料不足，evidence 为空数组。每项最多两条引文。'
    },
    brief:{
      keys:['brief','scope','singleScope','format','template','idea','resources','reference'],
      guide:'逐项解读合作目标、受众、必提卖点、限制或禁用词、交付形式和模板字段顺序；硬性要求附对应的 brief 原话。分开写品牌要求、博主创意和实际可拍内容。列出冲突、缺失与需要向品牌确认的问题。如有对照稿，先概述它的主线、产品出现的位置，再指出与具体要求吻合、遗漏或冲突的段落。'
    },
    draft:{
      keys:context,
      guide:'按交付类型或当前 brief 确定稿件形式。优先匹配本单模板的字段和顺序，表格用同列 Markdown 表格。没有模板时，视频按分镜、画面与口播组织；图文按标题、封面、逐图内容与正文组织；合作大纲按选题、叙事主线、植入位置与素材计划组织。结合当前需求解读、创意和拍摄条件使用风格卡。尚未确认的冲突单独标明。输出完整稿件和必要的待确认项。视频稿以能直接念出的中文口播为主。分镜表严格逐行输出，每镜一行，单元格内不换行也不插入其他竖线。需要录屏或实测而拍摄条件未确认时，将其列作补拍条件，不把计划中的体验写成已完成。'
    },
    revise:{
      keys:[...context,'kind','manuscript','feedback'],
      guide:'以本轮底稿为准，按修改要求有针对性地修改；保持未涉及的有效内容、事实、博主口吻和模板字段。大纲继续按大纲输出，除非创作者明确要求扩写。若反馈与品牌必提或禁用项有冲突，保留必需项并标出待确认点。输出完整修改稿，不附版本说明，便于继续迭代。'
    }
  };
  function request(task, values) {
    if (!Object.hasOwn(tasks,task) || !values || typeof values !== 'object') throw Error('任务格式有误，请重新准备。');
    const data = {};
    for (const key of tasks[task].keys) {
      const text = values[key] ?? '';
      if (typeof text !== 'string' || text.length > (key==='samples'?160000:24000)) throw Error(fields[key] + '超过单次任务长度。');
      if (text.trim()) data[key] = text.trim();
    }
    if (task === 'style' && !data.samples && !data.persona) throw Error('请先添加历史作品或博主人设。');
    if (['brief','draft'].includes(task) && !data.brief) throw Error('请先在「解读 brief」中放入品牌 brief。');
    if (['draft','revise'].includes(task) && data.singleScope && !data.scope) throw Error('请在「解读 brief」填写本单实际执行的城市、店型或产品分支。');
    if (task === 'revise' && !data.manuscript) throw Error('请先放入本轮要修改的脚本或大纲。');
    if (task === 'revise' && !data.feedback) throw Error('请填写具体的修改意见。');
    const material = Object.fromEntries(Object.entries(data).map(([k,v])=>[fields[k],v]));
    if(task==='style'){
      const profile=typeof module!=='undefined' && module.exports?require('./voice.js'):VoiceProfile;
      return {task,data,system:tasks.style.guide,user:JSON.stringify({sources:profile.sources(data.samples||'',data.persona||'')},null,2)};
    }
    const scopeRule = data.singleScope ? '按本单适用范围筛选硬性与选做要求。只列或写本分支适用的镜头、卖点、话题；范围未定时，将各分支分列供选择。' : '';
    return {task,data,system:[common,tasks[task].guide,scopeRule].filter(Boolean).join('\n'),user:JSON.stringify(material,null,2)};
  }
  function result(value) {
    if (typeof value !== 'string' || !value.trim()) throw Error('模型没有返回正文，请重试。');
    if (value.trim().length > 24000) throw Error('结果超过 24000 字，请缩短或分段处理。');
    return value.trim();
  }
  function storyboard(text) {
    const split = line => line.trim().replace(/^[|｜]|[|｜]$/g,'').split(/[|｜\t]/).map(s=>s.trim());
    const lines = text.split(/\r?\n/);
    const header = lines.findIndex(line=>split(line)[0]==='镜号' && split(line).includes('口播'));
    if(header<0)return null;
    const columns=split(lines[header]),rows=[];
    for(const line of lines.slice(header+1)){
      const cells=split(line);
      if(cells.every(c=>/^:?-{2,}:?$/.test(c)))continue;
      if(cells.length!==columns.length || !cells.some(Boolean))break;
      if(cells.slice(1).some(Boolean))rows.push(cells);
    }
    if(!rows.length)return null;
    const durationIndex=columns.findIndex(c=>c.includes('预估时长'));
    const times=rows.map(row=>row[durationIndex]?.match(/^(\d+(?:\.\d+)?)\s*(?:s|秒)?$/i));
    const seconds=times.every(Boolean)?times.reduce((n,m)=>n+Number(m[1]),0):null;
    return {columns,rows,seconds};
  }
  return {request,result,storyboard};
})();
if (typeof module !== 'undefined') module.exports = ScriptStudio;

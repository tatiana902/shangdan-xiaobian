const ScriptWord=(()=>{
  const ns='http://schemas.openxmlformats.org/wordprocessingml/2006/main';
  const rel='http://schemas.openxmlformats.org/package/2006/relationships';
  function escape(value){return String(value).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g,'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');}
  function plain(value){return value.replace(/\*\*([^*]+)\*\*/g,'$1').replace(/__([^_]+)__/g,'$1').replace(/^\s*[-*]\s+/,'• ').trim();}
  function cells(line){
    const delim=line.includes('|')?'|':line.includes('｜')?'｜':line.includes('\t')?'\t':'';
    if(!delim)return [];
    let raw=line.trim();
    if(raw.startsWith(delim))raw=raw.slice(1);
    if(raw.endsWith(delim))raw=raw.slice(0,-1);
    return (delim==='|'?raw.split(/(?<!\\)\|/):raw.split(delim)).map(x=>plain(x.replace(/\\\|/g,'|')));
  }
  function blocks(text){
    const lines=text.replace(/\r\n?/g,'\n').split('\n'),items=[];
    for(let i=0;i<lines.length;){
      const line=lines[i].trim();if(!line){i++;continue;}
      const header=cells(line),next=cells(lines[i+1]||'');
      if(header.length>1 && next.length===header.length){
        const rows=[header];i++;
        if(next.every(c=>/^:?-{2,}:?$/.test(c)))i++;
        while(i<lines.length){const row=cells(lines[i]);if(row.length!==header.length)break;rows.push(row);i++;}
        items.push({rows});continue;
      }
      items.push({text:plain(line.replace(/^#{1,6}\s+/,'')),heading:/^(?:#{1,6}\s+|(?:视频标题|封面文案|发布配文|分镜脚本|置顶评论|待确认项|拍摄说明)(?:[：:]|$))/.test(line)});
      i++;
    }
    return items;
  }
  function para(text,{bold=false,size=22,color='172D28',after=85,heading=false,style=''}={}){
    const run='<w:rPr><w:rFonts w:ascii="Arial" w:eastAsia="Microsoft YaHei"/>'+(bold?'<w:b/>':'')+'<w:color w:val="'+color+'"/><w:sz w:val="'+size+'"/></w:rPr>';
    return '<w:p><w:pPr>'+(style?'<w:pStyle w:val="'+style+'"/>':'')+(heading?'<w:keepNext/>':'')+'<w:spacing w:after="'+after+'" w:line="276" w:lineRule="auto"/></w:pPr><w:r>'+run+text.split(/<br\s*\/?>/i).map(t=>'<w:t xml:space="preserve">'+escape(t)+'</w:t>').join('<w:br/>')+'</w:r></w:p>';
  }
  function table(rows,width){
    const weights=rows[0].map(h=>/口播|台词|文案|正文/.test(h)?3.8:/画面|镜头内容|描述/.test(h)?2.7:/备注|花字/.test(h)?1.65:/时长|镜号|序号/.test(h)?0.8:1.45);
    const sum=weights.reduce((a,b)=>a+b,0),w=weights.map(v=>Math.floor(width*v/sum));
    w[w.length-1]+=width-w.reduce((a,b)=>a+b,0);
    const borders=['top','bottom','left','right','insideH','insideV'].map(b=>'<w:'+b+' w:val="single" w:sz="4" w:color="C9D4CE"/>').join('');
    const props='<w:tblPr><w:tblW w:w="'+width+'" w:type="dxa"/><w:tblBorders>'+borders+'</w:tblBorders><w:tblLayout w:type="fixed"/><w:tblCellMar>'+['top','bottom','left','right'].map(k=>'<w:'+k+' w:w="85" w:type="dxa"/>').join('')+'</w:tblCellMar></w:tblPr>';
    return '<w:tbl>'+props+'<w:tblGrid>'+w.map(n=>'<w:gridCol w:w="'+n+'"/>').join('')+'</w:tblGrid>'+rows.map((r,i)=>'<w:tr><w:trPr><w:cantSplit/>'+(i===0?'<w:tblHeader/>':'')+'</w:trPr>'+r.map((c,j)=>'<w:tc><w:tcPr><w:tcW w:w="'+w[j]+'" w:type="dxa"/>'+(i===0?'<w:shd w:fill="DDEBDC"/>':'')+'</w:tcPr>'+para(c,{bold:i===0,size:19,after:30})+'</w:tc>').join('')+'</w:tr>').join('')+'</w:tbl>';
  }
  async function create(text,title='商单脚本',type='blob'){
    if(!text.trim())throw Error('请先生成或导入稿件。');
    const items=blocks(text),wide=items.some(b=>b.rows?.[0].length>=5);
    const coverTitles=new Set([title,'商单脚本','脚本修改稿','大纲修改稿']);
    while(items[0]?.text && coverTitles.has(items[0].text))items.shift();
    const width=wide?16838:11906,height=wide?11906:16838,margin=880;
    const body=para(title,{style:'Title',color:'000000',size:34,bold:true,after:220,heading:true})+items.map(b=>b.rows?table(b.rows,width-2*margin):para(b.text,{bold:b.heading,size:b.heading?24:22,heading:b.heading})).join('');
    const xml='<'+'?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
    const zip=new JSZip();
    zip.file('[Content_Types].xml',xml+'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>');
    zip.file('word/styles.xml',xml+'<w:styles xmlns:w="'+ns+'"><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style><w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/></w:style></w:styles>');
    zip.file('word/_rels/document.xml.rels',xml+'<Relationships xmlns="'+rel+'"><Relationship Id="rStyle" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>');
    zip.file('_rels/.rels',xml+'<Relationships xmlns="'+rel+'"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
    zip.file('word/document.xml',xml+'<w:document xmlns:w="'+ns+'"><w:body>'+body+'<w:sectPr><w:pgSz w:w="'+width+'" w:h="'+height+'"'+(wide?' w:orient="landscape"':'')+'/>'+'<w:pgMar w:top="'+margin+'" w:right="'+margin+'" w:bottom="'+margin+'" w:left="'+margin+'" w:header="360" w:footer="360" w:gutter="0"/></w:sectPr></w:body></w:document>');
    return zip.generateAsync({type,compression:'DEFLATE',mimeType:'application/vnd.openxmlformats-officedocument.wordprocessingml.document'});
  }
  return {create};
})();
if(typeof module!=='undefined')module.exports=ScriptWord;

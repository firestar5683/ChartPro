function slideTextSize(canvas,lines,role){
  canvas.font=(role==='Leader'?'italic 500 ':role?'800 ':'500 ')+'100px "CMG Sans", Arial, sans-serif'
  return Math.max(1,Math.min(role?80:78,Math.floor(540/lines.length),
    Math.floor(164000/Math.max(...lines.map(s=>canvas.measureText(s).width)))))
}

function powerPointFile(groups){
  const deck=new PptxGenJS()
  deck.layout='LAYOUT_WIDE'
  deck.author=deck.company='ChartPro'
  deck.defineSlideMaster({title:'Projection',background:{color:'000000'},objects:[]})
  const canvas=document.createElement('canvas').getContext('2d')
  for(const {slides,role} of groups)for(const lines of slides){
    const slide=deck.addSlide({masterName:'Projection'})
    if(!lines.length)continue
    slide.addText(lines.join('\n'),{
      x:'4%',y:'10%',w:'92%',h:'80%',margin:0,align:'center',valign:'middle',
      fontFace:'CMG Sans',fontSize:slideTextSize(canvas,lines,role)/2,color:'FFFFFF',
      bold:role==='Congregation',italic:role==='Leader',paraSpaceAfter:0,wrap:false,fit:'shrink'
    })
  }
  return deck.write({outputType:'base64',compression:true})
}

function proFile(title,groups){
  const enc=new TextEncoder()
  function int(n){
    const a=[]
    while(n>=128){a.push(128+n%128);n=Math.floor(n/128)}
    return [...a,n]
  }
  function msg(...fields){
    return fields.flatMap(([n,v,type])=>{
      if(type){
        const data=new DataView(new ArrayBuffer(type===1?8:4))
        if(type===1)data.setFloat64(0,v,true)
        else data.setFloat32(0,v,true)
        return [...int(n*8+type),...new Uint8Array(data.buffer)]
      }
      if(typeof v==='number')return [...int(n*8),...int(v)]
      const bytes=typeof v==='string'?enc.encode(v):v
      return [...int(n*8+2),...int(bytes.length),...bytes]
    })
  }
  const id=()=>msg([1,crypto.randomUUID().toUpperCase()])
  const xy=(x,y)=>msg([1,x,1],[2,y,1])
  const color=(r,g,b,alpha=1)=>msg([1,r,5],[2,g,5],[3,b,5],[4,alpha,5])
  const black=color(0,0,0),white=color(1,1,1)
  const path=msg([1,1],...[xy(0,0),xy(1,0),xy(1,1),xy(0,1)].map(p=>[2,msg([1,p],[2,p],[3,p])]),[3,msg([1,1])])
  const canvas=document.createElement('canvas').getContext('2d')
  function element(lines,role){
    const font=role==='Leader'?'MediumItalic':role==='Congregation'?'ExtraBold':'Medium'
    const size=slideTextSize(canvas,lines,role)
    const face='CMGSans-'+font
    const escape=s=>s.replace(/[\\{}]|[^\x20-\x7e]/g,c=>c.charCodeAt(0)>126?'\\u'+(c.charCodeAt(0)<<16>>16)+'?':'\\'+c)
    const rtf='{\\rtf1\\ansi{\\fonttbl\\f0\\fnil '+face+';}{\\colortbl;\\red255\\green255\\blue255;\\red0\\green0\\blue0;}\\pard\\qc\\sl360\\slmult1\\f0\\fs'+size*2+'\\cf1\\strokewidth-20\\strokec2 '+lines.map(escape).join('\\\n')+'}'
    const attrs=msg([1,msg([1,face],[2,size,1],[9,'CMG Sans'])],[3,white],[6,msg([1,2],[5,1.5,1])],[11,-1,1],[12,black])
    const shadow=msg([2,318,1],[3,6,1],[4,7,1],[5,black],[6,1,1],[7,1])
    const text=msg([3,attrs],[4,shadow],[5,rtf],[6,1],[8,[]],[9,1])
    const box=msg([1,id()],[2,'Lyrics'],[3,msg([1,xy(30,45)],[2,xy(1860,990)])],[5,1,1],[8,path],[13,text])
    return [1,msg([1,box],[4,3])]
  }
  const fields=[[1,msg([1,1],[3,1],[4,msg([1,7],[2,13])])],[2,id()],[3,title],[8,msg([1,[]])]]
  const cues=[]
  for(const {name,slides,role} of groups){
    const tint=/chorus|congregation/i.test(name)?color(.1,.55,.35):/verse|leader/i.test(name)?color(.15,.38,.8):color(.45,.3,.6)
    const group=[[1,msg([1,id()],[2,name],[3,tint])]]
    for(const lines of slides){
      const uuid=id()
      group.push([2,uuid])
      const slide=msg(...(lines.length?[element(lines,role)]:[]),[5,color(0,0,0,0)],[6,xy(1920,1080)],[7,id()])
      const action=msg([1,id()],[6,1],[9,11],[23,msg([2,msg([1,slide])])])
      cues.push([13,msg([1,uuid],[10,action],[12,1])])
    }
    fields.push([12,msg(...group)])
  }
  const data=msg(...fields,...cues)
  let bytes=''
  for(let i=0;i<data.length;i+=16384)bytes+=String.fromCharCode(...data.slice(i,i+16384))
  return btoa(bytes)
}

function slideLyrics(s){
  return s.replace(/\bnew\s+born\b/gi,w=>w.replace(/\s+/g,'')).replace(/(\p{L})\s*[-‐‑­–—]+\s*(?=\p{L})/gu,'$1').replace(/\s+/g,' ').trim()
}
function proSongs(chart){
  return (chart.custom?chart.order:chart.parts).map(part=>{
    const lines=[]
    layout({...chart,parts:[{...part,squeeze:false}],custom:false},false,row=>{
      const text=slideLyrics(row.lyrics)
      if(text)lines.push(text)
    },true)
    return {name:part.name,lines}
  })
}
function presentationSource(plan,row){
  const file=row.band
  if(row.detection?.file===file)return row.detection.result
  const path=row.source||plan.path+'/all_attachments/'+file.id+'/open'
  const filename=file.attributes.filename
  const result=planCall({op:/\.docx$/i.test(filename)?'folderWord':'folderPDF',path})
    .then(proRows).then(rows=>({rows,reading:detectReading(rows,row.title,filename)}))
  row.detection={file,result}
  result.catch(()=>{if(row.detection?.result===result)delete row.detection})
  return result
}

function slideTypeLabel(reading,automatic){
  return (automatic?'Auto · ':'')+(reading?'Responsive Reading':'Song')
}

function detectReading(rows,title='',filename=''){
  if(rows.some(r=>/^\s*responsive reading\b/i.test(r.text)))return true
  if(rows.some(r=>/[|¦]\s*[<\[]?[A-G](?:[#b]|m|sus|\s|$)/.test(r.text)))return false
  if(rows.some(r=>/^\s*(leader|reader|congregation|people|response|all)\s*:/i.test(r.text)))return true
  if(/\b(responsive reading|liturgy)\b/i.test(title+' '+filename))return true
  const lines=rows.filter(r=>r.text.trim().split(/\s+/).length>=3)
  return lines.filter((r,i)=>i&&!!r.bold!==!!lines[i-1].bold).length>=2
}

function songPhrase(text){
  const words=text.trim().split(/\s+/)
  const beats=words.map(w=>Math.max(1,(w.toLowerCase().replace(/([^aeiou])e\b/,'$1').match(/[aeiouy]+/g)||[]).length))
  const total=beats.reduce((a,b)=>a+b,0)
  let best=Infinity,cut=0,left=0
  for(let i=1;i<words.length;i++){
    left+=beats[i-1]
    if(words.length>=4&&(i<2||i>words.length-2))continue
    const before=words[i-1],after=words[i]
    let cost=Math.abs(total-2*left)+.28*Math.abs(words.length-2*i)
    if(/^(a|an|the|to|my|your|our|his|her|of|in|on|and|or|let|will|so|for|with|that|be|from|by)$/i.test(before))cost+=9
    if(/^(and|but|let|cast|lift|that|who|when|before|to|in|for|now|as|so|yet|draw|come|sing|shepherds)$/i.test(after))cost-=3
    if(/[,;.!?]$/.test(before))cost-=3
    if(cost<best){best=cost;cut=i}
  }
  if(!cut)return [text]
  return [words.slice(0,cut).join(' '),words.slice(cut).join(' ').replace(/^\p{Ll}/u,c=>c.toUpperCase())]
}

function proReading(rows){
  const groups=[]
  let role
  const heading=rows.findIndex(r=>/^responsive reading\b/i.test(r.text.trim()))
  if(heading>=0)rows=rows.slice(heading+1)
  for(const row of rows){
    let text=row.text.trim()
    if(/^responsive reading\b|^\((?:based on|worship sourcebook)|^[-–—]\s*.*\d+:\d+/i.test(text))continue
    if(!text||/^\d+$/.test(text))continue
    const label=text.match(/^(leader|reader|all|people|congregation|response)\s*:\s*/i)
    if(label){
      role=/leader|reader/i.test(label[1])?'Leader':'Congregation'
      text=text.slice(label[0].length)
    }
    if(!text)continue
    const name=role||(row.bold?'Congregation':'Leader')
    if(groups.at(-1)?.name!==name)groups.push({name,role:name,lines:[]})
    groups.at(-1).lines.push(text)
  }
  if(!groups.length)throw Error('No reading text found.')
  return groups.map(g=>({...g,lines:[g.lines.join(' ').replace(/\s+/g,' ')]}))
}

function proBreaks(groups){
  const ctx=document.createElement('canvas').getContext('2d')
  ctx.font='bold 80px "CMG Sans", Arial, sans-serif'
  const widths=new Map()
  const width=s=>{
    if(!widths.has(s))widths.set(s,ctx.measureText(s).width)
    return widths.get(s)
  }
  const weak=/\b(a|an|the|to|of|for|in|on|and|or|but|by|with|from|that|his|their|our|my|your|who|will|shall|has|have|he|she|is|are|was|be|all|those|may|would|through)$/i
  function pair(text){
    if(width(text)<=1750)return [text]
    let best=Infinity,result
    for(const m of text.matchAll(/ /g)){
      const l=text.slice(0,m.index),r=text.slice(m.index+1)
      const w=Math.max(width(l),width(r))
      if(w>2100)continue
      const score=w+(weak.test(l)?600:0)-(/[,;:]$/.test(l)?380:0)-(/^(and|so|before|who)\b/i.test(r)?480:0)
      if(score<best){best=score;result=[l,r]}
    }
    return result
  }
  function phrases(text){
    if(text.length>4000)throw Error("Check the sentence breaks in this reading.")
    const whole=pair(text)
    if(whole)return [whole]
    const words=text.split(' '),dp=new Map([[words.length,{cost:0,slides:[]}]])
    if(words.length>500)throw Error('Check the sentence breaks in this reading.')
    for(let i=words.length-1;i>=0;i--){
      for(let j=i+1;j<=Math.min(words.length,i+40);j++){
        const s=words.slice(i,j).join(' '),tail=dp.get(j)
        if(width(s)>4900)break
        if(!tail||j<words.length&&(weak.test(s)||j-i<4))continue
        const lines=pair(s)
        if(!lines)continue
        const pause=/[,;:—]$/.test(s)||/^(and|but|so|that|for|who|when|to|yet|because|then|which)$/i.test(words[j])
        const cost=tail.cost+1000+(j===words.length||pause?0:950)+Math.max(0,Math.max(...lines.map(width))-1800)*1.25+Math.max(0,7-(j-i))*150
        if(cost<(dp.get(i)?.cost??Infinity))dp.set(i,{cost,slides:[lines,...tail.slides]})
      }
    }
    if(!dp.has(0))throw Error('Choose a shorter phrase near “'+text.slice(0,40)+'…”')
    return dp.get(0).slides
  }
  const result=groups.map(({name,lines,role})=>{
    const slides=[]
    if(role){
      for(const sentence of lines.join(' ').split(/(?<=[.!?])\s+/)){
        const prev=slides.at(-1)
        const combined=prev&&pair([...prev,sentence].join(' '))
        if(combined&&combined.every(line=>width(line)<1970))slides[slides.length-1]=combined
        else slides.push(...phrases(sentence))
      }
    }else{
      for(let i=0;i<lines.length;){
        const line=lines[i++]
        if(width(line)>2050){
          const pair=songPhrase(line)
          if(pair.every(s=>width(s)<=2130))slides.push(pair)
          else slides.push(...phrases(line))
        }
        else slides.push(i<lines.length&&width(lines[i])<=2050?[line,lines[i++]]:[line])
      }
    }
    return {name,role,slides:slides.length?slides:[[]]}
  })
  if(!result.some(g=>g.slides.some(s=>s.length)))throw Error('No readable words found.')
  if(result[0].slides[0].length)result.unshift({name:'Opening',slides:[[]]})
  if(result.at(-1).slides.at(-1).length)result.push({name:'Closing',slides:[[]]})
  return result
}

function proPDFRow(items){
  let text='',prev
  const words=items.filter(a=>a.s.trim())
  if(!words.length)return null
  for(const a of items){
    if(prev&&a.x-prev.x-prev.w>Math.min(prev.h,a.h)*.15)text+=' '
    text+=a.s
    prev=a
  }
  return {text:text.replace(/\s+/g,' ').trim(),bold:words.every(a=>a.bold),italic:words.every(a=>a.italic)}
}

async function proRows(data){
  if(Array.isArray(data))return data
  if(data.xml)return paragraphs(data.xml)
  const doc=await pdfjsLib.getDocument({data:Uint8Array.from(atob(data),c=>c.charCodeAt(0)),isEvalSupported:false,disableFontFace:true,fontExtraProperties:true}).promise
  try{
    if(doc.numPages>30)throw Error('Choose a shorter PDF.')
    const rows=[]
    for(let i=1;i<=doc.numPages;i++){
      const p=await doc.getPage(i)
      await p.getOperatorList()
      const content=await p.getTextContent()
      const items=content.items.filter(a=>a.str).map(a=>{
        const font=p.commonObjs.has(a.fontName)?p.commonObjs.get(a.fontName).name:''
        return {s:a.str.normalize('NFKC'),w:a.width,h:a.height,x:a.transform[4],y:-a.transform[5],bold:/bold/i.test(font),italic:/italic/i.test(font)}
      })
      for(const r of group(items)){
        const row=proPDFRow(r.items)
        if(row)rows.push(row)
      }
    }
    if(!rows.length)throw Error('No selectable text. Choose a DOCX or a text-based PDF.')
    return rows
  }finally{await doc.destroy()}
}

function proChart(rows){
  const groups=[]
  let started=false
  for(const row of rows){
    let s=row.text.replace(/\s+/g,' ').trim()
    if(/^(©|CCLI |For use solely)/i.test(s))break
    if(!s||/^\(?\d+ of \d+\)?$/i.test(s))continue
    const repeat=s.match(/^\(?repeat (.+?)\)?$/i)
    if(repeat){
      const part=groups.find(g=>g.name.toLowerCase()===repeat[1].toLowerCase())
      if(part)groups.push({...part,lines:[...part.lines]})
      continue
    }
    const label=s.match(/^(?:(\d{1,2})\.|([A-Za-z][\w /&()’'-]{0,33}):)(?:\s+|$)/)
    if(label){
      started=true
      groups.push({name:label[1]?'Verse '+label[1]:label[2].trim(),lines:[]})
      s=s.slice(label[0].length)
    }
    if(/[|¦]/.test(s)){started=true;continue}
    if(!started||!s||/^(?:@|\(.*\)$|[\d/ ]+$)/.test(s))continue
    if(!groups.length)groups.push({name:'Verse 1',lines:[]})
    groups.at(-1).lines.push(slideLyrics(s))
  }
  return groups
}

function reviewRows(groups){
  return groups.flatMap((group,index)=>group.slides.map((lines,i)=>({
    group:index,name:group.name,role:group.role,text:lines.join('\n'),
    match:sectionKind(group.name)+'/'+i
  })))
}

function lyricSyllables(token){
  const word=token.toLowerCase().replace(/[^a-z]/g,'')
  if(word.length<=3)return 1
  const vowels=word.match(/[aeiouy]+/g)?.length||1
  const silent=/[^aeiouy]e$/.test(word)&&!/[^aeiouy]le$/.test(word)
  const suffix=/[^aeiouytd]ed$/.test(word)||/[^aeiouycsxzh]es$/.test(word)&&!/[^aeiouy]les$/.test(word)
  return Math.max(1,vowels-Number(silent||suffix))
}

function matchBreaks(layout,text){
  const tokens=text.match(/\S+/g)||[]
  let i=0
  const lines=[]
  for(const line of layout.split('\n')){
    const start=i
    let count=(line.match(/\S+/g)||[]).reduce((n,w)=>n+lyricSyllables(w),0)
    while(count>0&&i<tokens.length)count-=lyricSyllables(tokens[i++])
    if(count!==0)return
    lines.push(tokens.slice(start,i).join(' '))
  }
  if(i===tokens.length)return lines.join('\n')
}

function setPhraseText(row,text){
  row.text=text
  if(row.input){
    row.input.value=text
    row.refresh()
  }
}

function syncPhraseBreaks(rows,target,before,edits){
  if(edits){
    for(const [row,text] of edits)setPhraseText(row,text)
    edits.clear()
  }
  if(target.role||!target.match)return
  const words=s=>s.trim().replace(/\s+/g,' ').toLowerCase()
  const pattern=s=>s.trim().split('\n').map(line=>line.match(/\S+/g)?.length||0).join(',')
  const key=words(target.text)
  if(!key||key!==words(before)||pattern(before)===pattern(target.text))return
  const layout=target.text.trim()
  if(layout.split(/\n\s*\n/).some(block=>block.split('\n').length>2))return
  for(const row of rows){
    if(row.group===target.group||row.role||!row.text.trim())continue
    const identical=sectionKind(row.name)===sectionKind(target.name)&&words(row.text)===key
    if(!identical&&row.match!==target.match)continue
    const updated=matchBreaks(layout,row.text)
    if(!updated||updated===row.text)continue
    edits?.set(row,row.text)
    setPhraseText(row,updated)
  }
}

function splitPhrase(rows,target){
  const start=rows.indexOf(target)
  if(start<0)return
  for(let i=rows.length-1;i>=start;i--){
    const row=rows[i]
    if(row!==target&&(target.role||!target.match||row.match!==target.match))continue
    const lines=(row.projected??row.text).trim().split('\n')
    if(!row.text.trim()||lines.some(s=>!s.trim()))continue
    const mid=Math.ceil(lines.length/2)
    const parts=lines.length>1?[lines.slice(0,mid).join('\n'),lines.slice(mid).join('\n')]:songPhrase(lines[0])
    if(parts.length!==2||parts.some(s=>!s.trim()))continue
    rows.splice(i,1,...parts.map((part,j)=>({name:row.name,role:row.role,group:row.group,match:row.match+'/'+j,
      text:lines.length===2?songPhrase(part).join('\n'):part})))
  }
}

function exportGroups(rows){
  const groups=[]
  let previous
  for(const row of rows){
    const role=row.role
    const lines=(row.projected??row.text).trim().split(/\n\s*\n/)
    for(const block of lines){
      const slide=block?block.split('\n').map(t=>t.trim()):[]
      const name=role||row.name
      if(!previous||role!==previous.role||(!role&&row.group!==previous.group))groups.push({name,role,slides:[]})
      if(role&&slide.length&&previous?.role!==role)slide.unshift(role.toUpperCase()+':')
      groups.at(-1).slides.push(slide)
      previous=row
    }
  }
  if(!groups.some(g=>g.slides.some(s=>s.length)))throw Error('Keep at least one slide with words.')
  return groups
}

function reviewPro(items){
  const dialog=$('proReview'),list=$('proSlides'),info=$('proInfo'),save=$('savePro')
  const decks=items.map(item=>({name:item.name,type:item.type,rows:reviewRows(item.groups)}))
  function refreshSlides(){
    for(const {rows} of decks)for(const row of rows)row.refresh()
  }
  function drawSlides(){
    const scroll=list.scrollTop
    list.replaceChildren()
    info.textContent=''
    for(const {name,type,rows} of decks){
      const h=document.createElement('h3')
      h.textContent=type?name+' — '+type:name;list.append(h)
      rows.forEach((row,i)=>{
        const line=document.createElement('div'),label=document.createElement('div')
        line.className='proRow'
        label.textContent=(i+1)+' · '
        line.append(label)
        if(row.role){
          const pick=document.createElement('select')
          pick.setAttribute('aria-label','Speaker on slide '+(i+1))
          for(const role of ['Leader','Congregation'])pick.add(new Option(role,role))
          pick.value=row.role
          pick.onchange=()=>{row.role=pick.value;drawSlides()}
          label.append(pick)
        }else label.append(row.name)
        const note=document.createElement('small')
        label.append(note)
        const field=document.createElement('form')
        field.onsubmit=e=>e.preventDefault()
        const speaker=row.role&&rows[i-1]?.role!==row.role
        const heading=document.createElement('div')
        if(speaker)heading.textContent=row.role.toUpperCase()+':'
        if(row.role)field.className=row.role
        const input=document.createElement('textarea')
        input.wrap='hard'
        input.name='lyrics'
        input.setAttribute('aria-label',name+' slide '+(i+1))
        input.placeholder='Blank'
        input.value=row.text
        row.input=input
        field.append(heading,input)
        line.append(field)
        const tools=document.createElement('div')
        tools.className='flex'
        function button(text,title,fn){
          const b=document.createElement('button')
          b.type='button';b.textContent=text;b.title=title;b.setAttribute('aria-label',title)
          b.onclick=()=>{fn();drawSlides()}
          tools.append(b)
          return b
        }
        const split=button('<>',row.role?'Split slide':'Split here and in later matching sections',()=>splitPhrase(rows,row))
        row.refresh=()=>{
          row.text=input.value
          // Hard wrapping exposes the displayed breaks without changing the editable text.
          row.projected=new FormData(field).get('lyrics').replace(/\r\n?/g,'\n')
          const height=row.projected.split('\n').length
          if(input.rows!==height)input.rows=height
          heading.hidden=!speaker||!row.text.trim()
          const counts=row.projected.trim().split(/\n\s*\n/).map(block=>block.split('\n').length)
          if(!heading.hidden)counts[0]++
          const count=Math.max(...counts)
          line.classList.toggle('over',count>2)
          const hint=count>2?count+' lines on screen':''
          if(note.textContent!==hint)note.textContent=hint
          split.disabled=!/\S\s+\S/.test(row.text)||counts.length>1
        }
        let before=row.text
        const edits=new Map()
        input.onfocus=()=>{before=row.text;edits.clear()}
        input.oninput=()=>{
          row.refresh()
          syncPhraseBreaks(rows,row,before,edits)
        }
        button('+','Insert blank slide after this one',()=>rows.splice(i+1,0,{name:row.name,group:row.group,text:''}))
        const remove=button('','Delete slide',()=>rows.splice(i,1))
        remove.innerHTML=trashIcon
        remove.disabled=rows.length===1
        line.append(tools);list.append(line)
      })
    }
    refreshSlides()
    list.scrollTop=scroll
  }
  const pptx=$('savePptx'),back=$('backPro')
  dialog.showModal()
  drawSlides()
  const resize=new ResizeObserver(refreshSlides)
  resize.observe(list)
  dialog.addEventListener('close',()=>resize.disconnect(),{once:true})
  list.scrollTop=0
  back.onclick=()=>dialog.close()
  save.onclick=()=>writeSlides(false)
  pptx.onclick=()=>writeSlides(true)
  async function writeSlides(powerPoint){
    const open=!powerPoint&&$('openPro').checked
    back.disabled=save.disabled=pptx.disabled=true
    dialog.oncancel=e=>e.preventDefault()
    try{
      refreshSlides()
      const files=decks.map(({name,rows})=>({name,groups:exportGroups(rows)}))
      for(const f of files){
        info.textContent='Preparing '+f.name+'…'
        f.bytes=powerPoint?await powerPointFile(f.groups):proFile(f.name,f.groups)
        if(f.bytes.length>16000000)throw Error('Presentation too large.')
      }
      let missed=false
      for(const {name,bytes} of files){
        const opened=await planCall({op:'proOutput',name,bytes,open,powerPoint})
        missed||=open&&!opened
      }
      dialog.close()
      if($('folders').open)$('folders').close()
      status(files.length+(powerPoint?' PowerPoint':' ProPresenter')+' presentation'+(files.length===1?'':'s')+' saved in Documents/ChartPro/Exports.'+(missed?' Open the files in ProPresenter to import them.':''))
    }catch(e){info.textContent=e.message}
    finally{back.disabled=save.disabled=pptx.disabled=false;dialog.oncancel=null}
  }
}
async function buildPro(plans,active,message){
  const items=[]
  for(const plan of plans)for(const r of plan.rows.filter(r=>r.include)){
    if(!active())return
    message('Preparing '+r.title+'…')
    try{
      const source=await presentationSource(plan,r)
      const {rows}=source
      const reading=r.readingOverride??source.reading
      const groups=reading?proReading(rows):proChart(rows)
      items.push({name:r.title,type:slideTypeLabel(reading,r.readingOverride==null),groups:proBreaks(groups)})
    }catch(e){throw Error(r.title+' — '+e.message)}
  }
  if(active()){message('Review your selections.');await reviewPro(items)}
}

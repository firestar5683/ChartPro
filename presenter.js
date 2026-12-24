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
  const color=(r,g,b)=>msg([1,r,5],[2,g,5],[3,b,5],[4,1,5])
  const black=color(0,0,0),white=color(1,1,1)
  const path=msg([1,1],...[xy(0,0),xy(1,0),xy(1,1),xy(0,1)].map(p=>[2,msg([1,p],[2,p],[3,p])]),[3,msg([1,1])])
  const canvas=document.createElement('canvas').getContext('2d')
  function element(lines,role){
    const font=role==='Leader'?'MediumItalic':role==='Congregation'?'ExtraBold':'Medium'
    canvas.font=(role==='Leader'?'italic 500 ':role?'800 ':'500 ')+'100px "CMG Sans", Arial, sans-serif'
    const size=Math.min(role?80:78,Math.floor(172000/Math.max(...lines.map(s=>canvas.measureText(s).width))))
    if(size<52)throw Error('Split this line before building slides — '+lines.find(s=>canvas.measureText(s).width>3300))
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
      const slide=msg(...(lines.length?[element(lines,role)]:[]),[5,black],[6,xy(1920,1080)],[7,id()])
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
  return s.replace(/(\p{L})\s*[-‐‑­–—]+\s*(?=\p{L})/gu,'$1').replace(/\s+/g,' ').trim()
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
  if(groups.length<2)throw Error('Could not distinguish speakers. Choose a reading with bold responses or speaker labels.')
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
        if(width(line)>2050)slides.push(...phrases(line))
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

function reviewPro(items){
  const dialog=$('proReview'),list=$('proSlides'),info=$('proInfo'),save=$('savePro')
  list.replaceChildren()
  for(const {name,groups} of items){
    let count=0
    const h=document.createElement('h3')
    h.textContent=name;list.append(h)
    for(const g of groups){
      for(const [i,s] of g.slides.entries()){
        const label=document.createElement('label')
        label.textContent=++count+' · '+(g.role&&i===0?g.role.toUpperCase()+':':g.name)
        if(s.length){
          const input=document.createElement('textarea')
          input.rows=2;input.value=s.join('\n')
          label.append(input)
          if(g.role)input.style.font=g.role==='Leader'?'italic 16px Arial':'bold 16px Arial'
          s.input=input
        }else label.append(' · Blank')
        list.append(label)
      }
    }
  }
  const hint='Edit up to two lines per slide. Leave a blank line to split a slide. Check phrasing, repeats and speaker changes.'
  info.textContent=hint
  save.disabled=false
  dialog.showModal()
  list.scrollTop=0
  save.onclick=async()=>{
    save.disabled=true
    const close=dialog.querySelector('button')
    try{
      const files=items.map(({name,groups})=>{
        const slides=groups.map(g=>{
          const slides=g.slides.flatMap(s=>{
            if(!s.input)return [[]]
            return s.input.value.trim().split(/\n\s*\n/).map(block=>{
              const lines=block.split('\n').map(t=>t.trim())
              if(!block||lines.length>2){s.input.focus();throw Error(hint)}
              return lines
            })
          })
          if(g.role)slides[0].unshift(g.role.toUpperCase()+':')
          return {...g,slides}
        })
        return {name,bytes:proFile(name,slides)}
      })
      close.disabled=true;dialog.oncancel=e=>e.preventDefault()
      let missed=false
      for(const f of files){
        if(f.bytes.length>16000000)throw Error('Presentation too large.')
        const opened=await planCall({op:'proOutput',...f,open:$('openPro').checked})
        missed||=!opened
      }
      dialog.close()
      if($('folders').open)$('folders').close()
      status(files.length+' presentation'+(files.length===1?'':'s')+' saved in Documents/ChartPro/Exports.'+(missed?' Open the files in ProPresenter to import them.':''))
    }catch(e){info.textContent=e.message;save.disabled=false}
    finally{close.disabled=false;dialog.oncancel=null}
  }
}
async function buildPro(plans,active,message){
  const items=[]
  for(const plan of plans)for(const r of plan.rows.filter(r=>r.include)){
    if(!active())return
    message('Preparing '+r.title+'…')
    try{
      const f=r.band
      const data=await planCall({op:/\.docx$/i.test(f.attributes.filename)?'folderWord':'folderPDF',path:plan.path+'/all_attachments/'+f.id+'/open'})
      const rows=await proRows(data)
      const groups=r.reading?proReading(rows):proChart(rows)
      items.push({name:r.title,groups:proBreaks(groups)})
    }catch(e){throw Error(r.title+' — '+e.message)}
  }
  if(active()){message('Review your selections.');await reviewPro(items)}
}

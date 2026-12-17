const keys='C Db D Eb E F F# G Ab A Bb B'.split(' ')
const sharp='C C# D D# E F F# G G# A A# B'.split(' ')
const pitch=n=>({C:0,D:2,E:4,F:5,G:7,A:9,B:11}[n[0]]+(n[1]=='#'?1:n[1]=='b'?-1:0)+12)%12
const chartKey=(song,acoustic,capo=song.capo)=>acoustic&&capo?keys[(pitch(song.key)+12-capo)%12]:song.key
function transpose(s,from,to) {
  if(from===to)return s
  const notes=/^(Db|Eb|F|Ab|Bb|Gb)$/.test(to)?keys:sharp
  return s.replace(/(^|[\s/<\[(!])([A-G][#b]?)(?=$|[\s/()\]>@0-9+#°ø-]|m|sus|add|dim|aug|no|maj)/g,(_,pre,n)=>{
    const i=(pitch(n)-pitch(from)+pitch(to)+12)%12
    return pre+(i===pitch(to)?to:notes[i])
  })
}
const token=/\[([^\[\]]+)\]/g
const heading=/^(?:pre[ -]?chorus|chorus|verse|bridge|intro|outro|ending|refrain|tag|interlude|instrumental|turnaround|vamp|solo|breakdown|post[ -]?chorus|coda)(?:\s*\d+[a-z]?|\s+[ab])?$/i
const cleanName=n=>n.trim().replace(/^coda/i,'Ending').replace(/(\d)[a-z]$/i,'$1').toLowerCase().replace(/\b\w/g,c=>c.toUpperCase())
const clone=o=>JSON.parse(JSON.stringify(o))
function uniqueUnused(entries){
  const seen=new Set()
  return entries.filter(({part})=>{
    const key=JSON.stringify({bold:false,italic:false,page:false,...part},(_,value)=>
      value&&typeof value==='object'&&!Array.isArray(value)
        ?Object.fromEntries(Object.keys(value).sort().map(k=>[k,value[k]])):value)
    if(seen.has(key))return false
    seen.add(key)
    return true
  })
}
function numberSections(parts){
  const routes=new Map()
  for(const p of parts){
    if(p.route?.target)routes.set(p.route,parts.find(t=>t.name===p.route.target))
  }
  const groups=new Map()
  for(const p of parts){
    const name=p.name.trim().replace(/^(Chorus|Verse)\s+\d+\s*&\s*\d+$/i,'$1')
    if(!heading.test(name))continue
    const kind=cleanName(name.replace(/\s*\d+[a-z]?$/i,''))
    if(!groups.has(kind))groups.set(kind,[])
    groups.get(kind).push(p)
  }
  for(const [kind,group] of groups){
    if(group.length===1&&!/^(Verse|Chorus)$/.test(kind)&&!/[0-9]/.test(group[0].name))continue
    group.forEach((p,i)=>p.name=kind+' '+(i+1))
  }
  for(const [route,target] of routes)if(target)route.target=target.name
  return parts
}
function numberChart(chart){
  for(const parts of [chart.parts,chart.order]){
    numberSections(parts)
    const keys=new Set(parts.flatMap(p=>Object.keys(p.acousticEdits||{})))
    for(const key of keys){
      const labels=parts.map(p=>({name:p.acousticEdits?.[key]?.name||p.name}))
      numberSections(labels)
      labels.forEach(({name},i)=>{
        const part=parts[i]
        if(name!==(part.acousticEdits?.[key]?.name||part.name))setAcousticEdit(part,key,{name})
      })
    }
  }
}
function base(title){
  return {title,from:'C',key:'C',meter:'4/4',bpm:'',capo:2,acoustic:false,parts:[],order:[],custom:false,credit:'',note:''}
}
function bars(line,meter) {
  const explicit=/\[[|:]|\|/.test(line)
  line=line.replace(/\[\.?\.\]/g,'[/]').replace(/\[([:|]+)\]\s*/g,'$1').replace(/\s*-\s+(?=\[)/g,'-').replace(/ +-[ ]+/g,'').replace(/ +/g,' ').trim()
  if(explicit){
    line=line.replace(/([|:]+)\s*\[([^\]]+)\]/g,'[$1 $2]').replace(/([|:]+)$/,'[$1]')
    return line.replace(/\]\s+(?=\[)/g,']')
  }
  let total=Array.from(line.matchAll(token)).length,i=0
  return line.replace(token,(s,ch)=>{
    let bar=total<4||meter==='3/4'||i%2===0
    if(total===5&&meter==='4/4'&&i===4)bar=false
    i++
    return '['+(bar?'| ':'')+ch+']'
  })
}
function cleanArtist(value){
  return String(value||'').replace(/\s+/g,' ').trim().replace(/\s*[-–—]\s*original key\s*:?\s*[A-G][#b♯♭]?m?\s*$/i,'').trim()
}
function recordingArtist(header){
  const text=header.replace(/\s*\n\s*(?=[^()\n]*\))/g,' ')
  const credit=text.match(/\b(?:recording by|recorded by|popularized by|artist\s*:)\s*([^)\n]{1,250})/i)?.[1]
  return cleanArtist(credit?.replace(/\s*\(feat\..*/i,''))
}
function readText(text,file='Song'){
  const song=base(file.replace(/-chordpro-.*/i,'').replace(/\.[^.]+$/,''))
  let part,meta={},pending=''
  function add(name){part={name:cleanName(name),body:'',bold:false};song.parts.push(part)}
  function put(line){
    if(!part)add('Verse 1')
    part.body+=(part.body?'\n':'')+bars(line,song.meter)
  }
  for(let raw of text.replace(/^\uFEFF/,'').replaceAll('♯','#').replaceAll('♭','b').split(/\r?\n|\r/)){
    const s=raw.trim()
    if(/^CCLI (?:Song|License) #|^©/.test(s))break
    if(!s||s.startsWith('#'))continue
    const directive=s.match(/^\{([\w-]+)(?:\s*:\s*(.*?))?\}$/)
    if(directive){
      const [,k,v='']=directive
      if(['c','comment','comment_italic','section','start_of_chorus','soc','start_of_verse','sov','start_of_bridge','sob'].includes(k)){
        add(v||(/bridge|sob/.test(k)?'Bridge':/verse|sov/.test(k)?'Verse':'Chorus'))
      }else if(['title','t'].includes(k))song.title=v
      else if(k==='key'&&/^[A-G][#b]?m?$/.test(v))song.key=song.from=v.replace(/m$/,'')
      else if(k==='time')song.meter=v
      else if(k==='tempo')song.bpm=v.replace(/[^\d.]/g,'')
      else meta[k]=v
      continue
    }
    const name=s.replace(/^\[|\]$|:$/g,'')
    if(heading.test(name)){if(pending){put(pending.replace(/\S+/g,'[$&]'));pending=''}add(name);continue}
    if(/^(?:[|:/]+|[A-G][#b]?(?:m|maj|sus|dim|aug|add|\d|\(|\))*(?:\/[A-G][#b]?)?)(?:\s+(?:[|:/]+|[A-G][#b]?[\w#()\/]*)?)*$/.test(s)&&!s.includes('[')){
      if(pending)put(pending.replace(/\S+/g,'[$&]'))
      pending=raw;continue
    }
    if(pending){
      let a=raw
      for(const m of Array.from(pending.matchAll(/\S+/g)).reverse())a=a.slice(0,m.index)+'['+m[0]+']'+a.slice(m.index)
      pending='';put(a)
    }else put(s.replace(/\s*\(To (?:Ch\.|Tag|Verse|Bridge|Coda)[^)]*\)/ig,''))
  }
  if(pending)put(pending.replace(/\S+/g,'[$&]'))
  song.parts=numberSections(song.parts.filter(p=>p.body))
  if(!song.parts.some(p=>/\[[^\]]*[A-G]/.test(p.body)))throw Error('No chords found. Choose a SongSelect ChordPro, chord PDF or lead PDF.')
  song.credit=[meta.artist,meta.ccli&&'CCLI Song # '+meta.ccli,meta.ccli_license&&'CCLI License # '+meta.ccli_license,meta.copyright&&'© '+meta.copyright,meta.footer].filter(Boolean).join(' · ')
  song.artist=recordingArtist(meta.subtitle||meta.st||'')||cleanArtist(meta.artist)
  song.ccli=meta.ccli
  return song
}

function sectionLines(part){
  const rows=[],pending=[]
  part.body.split('\n').forEach((line,i)=>{
    pending.push(line)
    if(!line.startsWith('^'))rows.push({lines:pending.splice(0),style:part.emphasis?.[i]})
  })
  return rows
}
function acousticSection(part,key){
  const edit=part.acousticEdits?.[key]
  if(!edit)return part
  const {rows,local,...flags}=edit
  const result={...part,...flags}
  delete result.acousticEdits
  if(!rows)return result
  const lines=[],emphasis={},localLines=[]
  for(const [i,base] of (local?rows:sectionLines(part)).entries()){
    const row=rows[i]||base
    lines.push(...row.lines)
    if(rows[i])localLines.push(lines.length-1)
    if(row.style)emphasis[lines.length-1]=row.style
  }
  return {...result,body:lines.join('\n'),emphasis,localLines}
}
function setAcousticEdit(part,key,changes){
  const edit={...part.acousticEdits?.[key]}
  for(const field of ['name','bold','italic','page','squeeze']){
    if(!(field in changes))continue
    if(changes[field]===(part[field]??(field==='squeeze'?undefined:false)))delete edit[field]
    else edit[field]=changes[field]
  }
  if('body' in changes){
    const base=sectionLines(part),rows=sectionLines(changes)
    delete edit.local
    delete edit.rows
    if(base.length!==rows.length){
      edit.local=true
      edit.rows=rows
    }else rows.forEach((row,i)=>{
      if(JSON.stringify(row)!==JSON.stringify(base[i]))(edit.rows??={})[i]=row
    })
  }
  if(Object.keys(edit).length)(part.acousticEdits??={})[key]=edit
  else resetAcoustic(part,key)
}
function resetAcoustic(part,key){
  if(!part.acousticEdits)return
  delete part.acousticEdits[key]
  if(!Object.keys(part.acousticEdits).length)delete part.acousticEdits
}
function retainAcousticEdits(previous,next){
  if(!previous?.acousticEdits)return
  next.acousticEdits=clone(previous.acousticEdits)
  if(sectionLines(previous).length===sectionLines(next).length)return
  for(const [key,edit] of Object.entries(next.acousticEdits)){
    if(edit.rows&&!edit.local){
      edit.rows=sectionLines(acousticSection(previous,key))
      edit.local=true
    }
  }
}
function splitAcousticEdits(previous,parts){
  if(!previous?.acousticEdits)return
  const counts=parts.map(p=>sectionLines(p).length)
  for(const [key,edit] of Object.entries(previous.acousticEdits)){
    if(edit.rows&&(edit.local||counts.reduce((a,b)=>a+b)!==sectionLines(previous).length))
      throw Error('Line counts differ. Reset this section to Band in Acoustic '+key+' before splitting.')
    let offset=0
    parts.forEach((part,i)=>{
      const {rows,...flags}=edit
      if(i){delete flags.page;delete flags.name}
      for(let j=0;j<counts[i];j++)if(rows?.[offset+j])(flags.rows??={})[j]=rows[offset+j]
      if(Object.keys(flags).length)(part.acousticEdits??={})[key]=flags
      offset+=counts[i]
    })
  }
}
function mergeSections(first,second){
  function joined(a,b){
    const emphasis={...a.emphasis},offset=a.body.split('\n').length
    for(const [line,style] of Object.entries(b.emphasis||{}))emphasis[offset+Number(line)]=style
    return {body:a.body+'\n'+b.body,emphasis}
  }
  const result={...clone(first),...joined(first,second)}
  delete result.route
  if(second.chordReview&&!result.chordReview)result.chordReview=second.chordReview
  for(const key of Object.keys({...first.acousticEdits,...second.acousticEdits})){
    const a=acousticSection(first,key),b=acousticSection(second,key)
    setAcousticEdit(result,key,joined(a,b))
  }
  return result
}
function measureTokens(value){
  const tokens=[]
  for(const group of value.replaceAll('♯','#').replaceAll('♭','b').trim().split(/\s+/)){
    const parts=group.split(/(\/)/).map(s=>s.replace(/^[a-g]/,n=>n.toUpperCase()))
    for(let i=0;i<parts.length;i++){
      const chord=parts[i]
      if(!chord)continue
      const inversion=chord+'/'+parts[i+2]
      if(chord!=='/'&&parts[i+1]==='/'&&chordRE.test(inversion)){
        tokens.push(inversion)
        i+=2
      }else tokens.push(chord)
    }
  }
  return tokens
}
function validChordInput(value){
  if(!value.trim())return true
  const tokens=measureTokens(value)
  return tokens.every((t,i)=>{
    if(t==='/')return i>0
    if(chordRE.test(t))return true
    if(i!==tokens.length-1)return false
    return ['maj','min','dim','add','sus','aug','no'].some(word=>
      [1,2].some(n=>t.endsWith(word.slice(0,n))&&chordRE.test(t+word.slice(n))))
  })
}
function quickBar(value){
  const tokens=measureTokens(value)
  if(!chordRE.test(tokens[0])||tokens.some(t=>t!=='/'&&!chordRE.test(t)))return null
  return '| '+tokens.join(tokens.length===2&&!tokens.includes('/')?'      ':'  ')
}

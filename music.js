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
const heading=/^(?:pre[ -]?chorus|chorus|verse|bridge|intro|outro|ending|refrain|tag|interlude|instrumental|turnaround|vamp|solo|breakdown|post[ -]?chorus|coda)(?:\s*\d*[ab]?)?$/i
const cleanName=n=>n.trim().replace(/^coda/i,'Ending').replace(/(\d)[ab]$/i,'$1').toLowerCase().replace(/\b\w/g,c=>c.toUpperCase())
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
  let chorus=0,verse=0
  for(const p of parts){
    if(/^chorus\b/i.test(p.name))p.name='Chorus '+(++chorus)
    if(/^verse\b/i.test(p.name)){verse++;if(!/\d/.test(p.name))p.name='Verse '+verse}
  }
  return parts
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
  song.artist=meta.subtitle?.match(/recording by (.+)\)$/i)?.[1]||meta.artist||''
  song.ccli=meta.ccli
  song.note='Check bar lines and repeat order. ChordPro omits most downbeats.'
  return song
}

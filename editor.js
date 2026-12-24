const editScale=1.5
let draft,picked,lineAnchor
const selectedLines=new Set()
let multi=[],selectionAnchor
const textMarks=['strong','plain','flipItalic','underline']
const noteMarks={freeMeter:'customMeasures',bold:'symbols',typed:'typed',plain:'normalNotes',italic:'italicNotes',underline:'underlineNotes'}
function splitSymbol(t){
  if(t.startsWith('<'))return {name:t.replace(/^<|>$/g,''),mark:t.endsWith('>')?'ring':'push'}
  if(t.startsWith('['))return {name:t.slice(1,-1),mark:'stop'}
  return {name:t,mark:''}
}
function symbolText(t,full=false){
  if(t.bar)return t.name
  const name=full?(t.original||transpose(t.name,chartKey(song,preview),song.from)):t.name
  if(t.mark==='ring')return '<'+name+'>'
  if(t.mark==='stop')return '['+name+']'
  if(t.mark==='push')return '<'+name
  return name
}
function makeLine({raw='',chords='',lyrics='',meters=[],cues=[],lineNo,originals=[],emphasis}={}){
  const symbols=[]
  let ordinal=0
  for(const m of chords.matchAll(/( *)([|:]+|[^ |:]+)/g)){
    const name=m[2].replace(/@$/,'')
    const original=chordSpans(name).length?originals[ordinal++]:null
    const style={}
    for(const [key,field] of Object.entries(noteMarks))style[key]=!!emphasis?.[field]?.includes(symbols.length)
    symbols.push({...splitSymbol(name),...style,original:original?splitSymbol(original).name:null,gap:m[1].length,hold:m[2].endsWith('@'),bar:/^[|:]/.test(name)})
  }
  if(symbols.length>1&&symbols.at(-1).name==='|')symbols.pop()
  const format={}
  for(const key of textMarks)format[key]=emphasis?.[key==='strong'?'lyrics':key]||[]
  return {raw,symbols,lyrics,...format,cues:[...cues,...meters],lineNo,bold:raw.startsWith('!'),dirty:lineNo==null}
}
function spaceBeats(notes,heavy){
  if(!notes.some(t=>t.name==='/'))return
  const space=width(' ',12,heavy)
  const sizes=notes.slice(0,-1).map(t=>width(symbolText(t),12,(heavy||t.bold)&&!t.plain))
  const step=Math.max(...sizes)+2*space
  for(const [i,size] of sizes.entries())notes[i+1].gap=Math.round((step-size)/space)
}
function editedSection(rows=draft){
  const touched=new Set(rows.filter(l=>l.dirty).map(l=>l.lineNo))
  const lines=[],emphasis={}
  for(const [i,l] of rows.entries()){
    const prev=rows[i-1]
    if(prev?.lineNo===l.lineNo&&prev?.bold!==l.bold)touched.add(l.lineNo)
  }
  for(const [i,l] of rows.entries()){
    const format={}
    for(const [key,field] of Object.entries(noteMarks)){
      const indices=l.symbols.flatMap((t,i)=>t[key]?[i]:[])
      if(indices.length)format[field]=indices
    }
    for(const key of textMarks)if(l[key].length)format[key==='strong'?'lyrics':key]=l[key]
    l.cues.filter(c=>c.text.trim()).forEach((c,i)=>{
      if(c.offset!=null||c.plain||c.italic||c.underline){
        const {offset,plain,italic,underline}=c
        format.cues??={}
        format.cues[i]={offset,plain,italic,underline}
      }
    })
    const marked=Object.keys(format).length
    if(!touched.has(l.lineNo)){
      if(marked)emphasis[lines.length+l.before.length]=format
      if(l.lineNo!==rows[i-1]?.lineNo)lines.push(...l.before,(l.bold?'!':'')+l.raw.replace(/^!/,''))
      continue
    }
    const top=l.symbols.map(t=>' '.repeat(t.gap)+symbolText(t,true)+(t.hold?'@':'')).join('')
    if(!top.trim()&&!l.lyrics.trim())continue
    for(const cue of l.cues)if(cue.text.trim())lines.push('^'+(cue.bar+1)+' '+cue.text.trim())
    if(marked)emphasis[lines.length]=format
    lines.push((l.bold?'!':'')+'[['+top+']]'+cleanLyrics(l.lyrics))
  }
  return {emphasis:Object.keys(emphasis).length?emphasis:undefined,name:$('partName').value.trim(),body:lines.join('\n'),bold:$('bold').checked,italic:$('italic').checked,page:$('page').checked}
}
function selectedChords(){
  return new Set(multi.flatMap(item=>item.notes||[]).filter(t=>!t.bar))
}
function partitionChords(selected,lines=draft){
  const remaining=[],moved=[]
  const touched=new Set(lines.filter(l=>l.symbols.some(t=>selected.has(t))).map(l=>l.lineNo))
  for(const l of lines){
    if(!touched.has(l.lineNo)){remaining.push(l);continue}
    const keep={...l,symbols:[],cues:[],dirty:true}
    const take=makeLine()
    take.bold=l.bold
    let bar=-1
    for(let i=0;i<l.symbols.length;){
      const first=i===0
      const start=l.symbols[i].bar?l.symbols[i++]:null
      if(start)bar++
      const notes=[]
      while(i<l.symbols.length&&!l.symbols[i].bar)notes.push(l.symbols[i++])
      if(!notes.length){
        const row=keep.symbols.length?keep:take
        if(row.symbols.length&&start)row.symbols.push(start)
        continue
      }
      const whole=notes.every(t=>selected.has(t))
      for(const row of [keep,take]){
        const subset=notes.filter(t=>selected.has(t)===(row===take))
        if(!subset.length)continue
        if(start){
          const index=row.symbols.filter(t=>t.bar).length
          if(whole===(row===take))for(const c of l.cues)if(c.bar===bar)row.cues.push({...c,bar:index})
          row.symbols.push({...start,name:row===take&&!whole?'|':start.name,gap:row.symbols.length||(first&&row===keep)?start.gap:0})
        }
        if(subset[0]!==notes[0])subset[0]={...subset[0],gap:start?1:0}
        row.symbols.push(...subset)
      }
    }
    remaining.push(keep)
    if(take.symbols.length)moved.push(take)
  }
  return {remaining,moved}
}
function splitSections(name){
  const selected=selectedChords()
  if(selected.size){
    const {remaining,moved}=partitionChords(selected)
    const original=editedSection(remaining)
    const next={...editedSection(moved),name}
    return original.body.trim()?[original,{...next,page:false}]:[next]
  }
  const first=draft.findIndex(l=>selectedLines.has(l)),end=first+selectedLines.size
  if(first<0||draft.slice(first,end).some(l=>!selectedLines.has(l)))throw Error('Select consecutive lines to keep the song in order.')
  for(const at of [first,end]){
    if(at&&at<draft.length&&draft[at-1].lineNo===draft[at].lineNo)
      for(const l of draft)if(l.lineNo===draft[at].lineNo)l.dirty=true
  }
  const parts=[]
  if(first)parts.push(editedSection(draft.slice(0,first)))
  parts.push({...editedSection(draft.slice(first,end)),name})
  if(end<draft.length)parts.push(editedSection(draft.slice(end)))
  for(const p of parts.slice(1))p.page=false
  return parts
}
function editorHint(text='Hyphenate a word to drag its syllables apart. Shift-click for a range. ⌘-click individual beats, words or notes. Click a barline for a measure. ⌘B toggles bold.'){
  $('editHint').textContent=text
  $('editHint').classList.toggle('error',!!arguments.length)
}
function startEditor(part){
  draft=[];picked=null
  const source={...song,custom:false,parts:[part]}
  const lines=part.body.split('\n')
  let prev=-1
  layout(source,preview,row=>{
    const l=makeLine(row)
    l.before=lines.slice(prev+1,row.lineNo).filter(s=>s.startsWith('^'))
    prev=row.lineNo
    draft.push(l)
  })
  if(!draft.length)draft.push(makeLine())
  selectSymbol(draft[0],draft[0].symbols.find(t=>!t.bar&&t.name!=='/'))
  editorHint()
  paintEditor()
  $('score').scrollTop=0
}
function updateLineTools(){
  const lines=selectedLines.size?[...selectedLines]:[picked.l]
  for(const l of draft){
    const selected=selectedLines.has(l)
    l.row?.classList.toggle('selectedLine',selected)
    l.selector?.setAttribute('aria-pressed',String(selected))
  }
  const heavy=$('bold').checked||lines.every(l=>l.bold)
  const button=$('lineBold')
  button.textContent=(heavy?'Unbold ':'Bold ')+(lines.length>1?lines.length+' lines':'line')
  button.classList.toggle('active',heavy)
  $('clearLines').hidden=!selectedLines.size&&!multi.length
  button.hidden=!!multi.length
  const canSplit=selectedChords().size||selectedLines.size&&selectedLines.size<draft.length
  $('quickSplit').hidden=!canSplit
  $('split').textContent=canSplit?'New section from selection…':'New section…'
  updatePartialBold()
  const repeat=repeatSpan()
  $('repeatBars').disabled=!repeat
  $('repeatBars').classList.toggle('active',!!repeat?.marked)
  $('repeatBars').textContent=repeat?.marked?'Remove repeat':selectedLines.size?'||: Repeat lines :||':'||: Repeat section :||'
}
function repeatSpan(){
  const lines=draft.filter(l=>l.symbols?.length&&(!selectedLines.size||selectedLines.has(l)))
  if(!lines.length)return
  const first=lines[0],last=lines.at(-1)
  const markedStart=lines.find(l=>l.symbols.some(t=>t.name==='||:'))
  const markedEnd=lines.findLast(l=>l.symbols.some(t=>t.name===':||'))
  if(markedStart&&markedEnd)return {first:markedStart,last:markedEnd,start:markedStart.symbols.find(t=>t.name==='||:'),end:markedEnd.symbols.findLast(t=>t.name===':||'),marked:true}
  const start=first.symbols.find(s=>s.bar),end=last.symbols.at(-1)
  return {first,last,start,end,marked:false}
}
function toggleRepeat(){
  const span=repeatSpan()
  if(!span)return
  const {first,last,start,end,marked}=span
  if(start)start.name=marked?'|':'||:'
  else{
    first.symbols[0].gap=1
    first.symbols.unshift({name:'||:',gap:0,bar:true})
  }
  if(marked)clearRepeatEnd(last,end)
  else if(end.bar)end.name=':||'
  else last.symbols.push({name:':||',bar:true,gap:6})
  first.dirty=last.dirty=true
  paintEditor()
}
function clearRepeatEnd(l,end){
  if(end===l.symbols.at(-1))l.symbols.pop()
  else end.name='|'
}
function moveRepeat(l,marker,drop){
  const targets=cueTargets(),opening=marker.name==='||:'
  const anchor=targets.findIndex(a=>a.l===l&&(opening?a.t===marker:l.symbols[barBounds(l,a.t).end]===marker))
  const dest=targets.findIndex(a=>a.t===drop.t)
  if(anchor<0||dest<0||anchor===dest)return
  const crossed=targets.slice(Math.min(anchor,dest),Math.max(anchor,dest)+1)
  if(crossed.some(({l,t},i)=>i>0&&repeatBar(t.name)&&t!==marker))return
  if(opening){
    marker.name='|'
    drop.t.name='||:'
  }else{
    clearRepeatEnd(l,marker)
    const next=drop.l.symbols[barBounds(drop.l,drop.t).end]
    if(next)next.name=':||'
    else drop.l.symbols.push({name:':||',bar:true,gap:6})
  }
  l.dirty=drop.l.dirty=true
  paintEditor()
}
function selectLine(l,range=false,add=!range){
  const anchor=range&&lineAnchor
  if(!add||!selectedLines.size)selectSymbol(l,null)
  if(anchor){
    const start=draft.indexOf(anchor),end=draft.indexOf(l)
    for(const item of draft.slice(Math.min(start,end),Math.max(start,end)+1))selectedLines.add(item)
  }else if(add&&selectedLines.has(l))selectedLines.delete(l)
  else selectedLines.add(l)
  lineAnchor=anchor||l
  picked.l=l
  updateLineTools()
}
function selectSymbol(l,t){
  if(multi.length){
    multi=[]
    CSS.highlights.delete('editor-selection')
  }
  selectionAnchor=null
  selectedLines.clear()
  lineAnchor=null
  picked={l,t}
  if(t)showCustom(!!l.symbols[barBounds(l,t).start]?.freeMeter)
  $('earlier').hidden=$('later').hidden=true
  $('cutChord').textContent='Remove chord'
  for(const k of ['ring','push','stop','hold','cutChord','earlier','later','beat4']){
    $(k).disabled=!t
    $(k).classList.toggle('active',k==='hold'?!!t?.hold:k===t?.mark)
  }
  updateLineTools()
  if(t){
    $('ring').textContent='Hit & ring  <'+t.name+'>'
    $('stop').textContent='Hit & stop  ['+t.name+']'
  }else{
    $('ring').textContent='Hit & ring'
    $('stop').textContent='Hit & stop'
  }
  for(const line of draft)if(line.track)highlight(line)
}
function beatError(meter,count){
  const limit=parseInt(meter,10)
  return count>limit?count+' beats in '+meter+' · Remove '+(count-limit)+' or choose Custom Measure.':''
}
function measureError(l,t,count,custom=l.symbols[barBounds(l,t).start]?.freeMeter){
  if(custom)return ''
  const {bar}=barBounds(l,t)
  const meter=l.cues.find(c=>c.bar===bar&&/^\d+\/\d+$/.test(c.text))?.text||song.meter
  return beatError(meter,count)
}
function checkBeats(l,t,extra){
  const {start,end}=barBounds(l,t)
  const error=measureError(l,t,end-start-1+extra)
  if(!error)return true
  if(quick)$('quickInfo').textContent=error
  else editorHint(error)
  return false
}
function showCustom(on){
  for(const id of ['customMeasure','quickCustom']){
    $(id).setAttribute('aria-pressed',String(on))
    $(id).classList.toggle('active',on)
  }
}
function barBounds(l,t){
  const a=l.symbols,index=a.indexOf(t)
  const start=a.findLastIndex((n,i)=>n.bar&&i<=index)
  const end=a.findIndex((n,i)=>n.bar&&i>index)
  return {start,end:end<0?a.length:end,bar:Math.max(0,a.slice(0,index+1).filter(n=>n.bar).length-1)}
}
function selectedText(l){
  const selection=window.getSelection()
  if(!selection.rangeCount||selection.isCollapsed)return
  const range=selection.getRangeAt(0)
  if(!l.input.contains(range.commonAncestorContainer))return
  const before=range.cloneRange()
  before.selectNodeContents(l.input)
  before.setEnd(range.startContainer,range.startOffset)
  const start=before.toString().length
  return Array.from({length:range.toString().length},(_,i)=>start+i)
}
function measureTarget(l,t){
  const {start,end}=barBounds(l,t)
  return {l,notes:l.symbols.slice(Math.max(0,start),end)}
}
function partialTargets(){
  if(multi.length)return multi
  if(selectedLines.size)return []
  const {l,t,cue}=picked
  if(cue)return [{l,cue}]
  if(t)return [measureTarget(l,t)]
  const indices=l.input&&selectedText(l)
  return indices?.length?[{l,indices}]:[]
}
function markSelection(){
  const ranges=multi.filter(item=>item.indices).map(({l,indices})=>wordRange(l.input,indices[0],indices.at(-1)+1))
  CSS.highlights.set('editor-selection',new Highlight(...ranges))
  for(const l of draft)highlight(l)
}
function wordTargets(l){
  return [...l.lyrics.matchAll(/[^\s‐‑-]+/g)].map(m=>({l,indices:Array.from({length:m[0].length},(_,i)=>m.index+i)}))
}
function selectionRange(first,last){
  const items=[]
  const kind=['cue','notes','indices'].find(key=>first[key]&&last[key])
  for(const l of draft){
    if(!kind||kind==='cue'){
      const cues=[...l.cues].sort((a,b)=>a.el.offsetLeft-b.el.offsetLeft)
      for(const cue of cues)items.push({l,cue})
    }
    if(!kind||kind==='notes')for(const note of l.symbols)items.push({l,notes:[note]})
    if(!kind||kind==='indices')items.push(...wordTargets(l))
  }
  const edge=item=>matchesTarget(item,first)||matchesTarget(item,last)
  return items.slice(items.findIndex(edge),items.findLastIndex(edge)+1)
}
function matchesTarget(item,target){
  if(item.l!==target.l)return false
  if(target.notes)return target.notes.includes(item.notes?.[0])
  if(target.cue)return target.cue===item.cue
  return target.indices[0]===item.indices?.[0]
}
function addTarget(target,range){
  const anchor=selectionAnchor||target
  const units=item=>item.notes?item.notes.map(t=>({l:item.l,notes:[t]})):[item]
  let items
  if(range)items=selectionRange(anchor,target)
  else{
    items=multi.length?multi.slice():selectionAnchor?units(selectionAnchor):[]
    const adding=units(target)
    const remove=adding.every(unit=>items.some(item=>matchesTarget(item,unit)))
    items=items.filter(item=>!matchesTarget(item,target))
    if(!remove)items.push(...adding)
  }
  document.activeElement.blur()
  window.getSelection().removeAllRanges()
  selectSymbol(target.l,null)
  multi=items
  selectionAnchor=range?anchor:items.some(item=>matchesTarget(item,target))?target:items.at(-1)
  markSelection()
  updateLineTools()
  if(multi.length)$('score').focus({preventScroll:true})
}
function formatted(targets,key){
  return targets.length>0&&targets.every(({l,notes,indices,cue})=>{
    if(cue)return key==='b'?!cue.plain:key==='i'?cue.italic:cue.underline
    const notesOn=notes?.every(t=>key==='b'?(l.heavy||t.bold)&&!t.plain:key==='i'?t.italic:t.underline)
    const textOn=indices?.every(i=>key==='b'?(l.heavy||l.strong.includes(i))&&!l.plain.includes(i):
      key==='i'?!!l.slant!==l.flipItalic.includes(i):l.underline.includes(i))
    return notesOn!==false&&textOn!==false
  })
}
function beatTarget(){
  return picked.t&&!multi.length&&!selectedLines.size?[{l:picked.l,notes:[picked.t]}]:[]
}
function updatePartialBold(){
  const beat=$('beatBold'),beatOn=formatted(beatTarget(),'b')
  beat.disabled=!beatTarget().length
  beat.textContent=beatOn?'Unbold beat':'Bold beat'
  beat.classList.toggle('active',beatOn)
  const button=$('partialBold'),targets=partialTargets(),bold=formatted(targets,'b')
  button.disabled=!targets.length
  button.textContent=(bold?'Unbold ':'Bold ')+(multi.length?'selection':targets[0]?.cue?'note':targets[0]?.notes?'measure':'text')
  button.classList.toggle('active',bold)
}
function toggleFormat(key,beat=false){
  const targets=beat?beatTarget():selectedLines.size?[...selectedLines].map(l=>({l,notes:l.symbols,indices:Array.from({length:l.lyrics.length},(_,i)=>i)})):partialTargets()
  if(!targets.length)return
  const enabled=!formatted(targets,key)
  for(const {l,notes,indices,cue} of targets){
    l.dirty=true
    if(cue){
      if(key==='b')cue.plain=!enabled
      else cue[key==='i'?'italic':'underline']=enabled
    }
    for(const t of notes||[]){
      if(key==='b'){t.bold=enabled&&!l.heavy;t.plain=!enabled&&l.heavy}
      else t[key==='i'?'italic':'underline']=enabled
    }
    if(indices?.length){
      function set(field,on){
        const marks=new Set(l[field])
        for(const i of indices)on?marks.add(i):marks.delete(i)
        l[field]=[...marks].sort((a,b)=>a-b)
      }
      if(key==='b'){set('strong',enabled&&!l.heavy);set('plain',!enabled&&l.heavy)}
      if(key==='i')set('flipItalic',enabled!==!!l.slant)
      if(key==='u')set('underline',enabled)
      paintWords(l)
      if(!selectedLines.size&&!multi.length){
        const range=wordRange(l.input,indices[0],indices.at(-1)+1)
        const selection=window.getSelection()
        selection.removeAllRanges();selection.addRange(range)
      }
    }
    positionLine(l)
  }
  if(multi.length)markSelection()
  updatePartialBold()
}
function wordRange(input,start,stop){
  const range=document.createRange()
  let offset=0
  for(const child of input.childNodes){
    const node=child.firstChild||child,end=offset+node.length
    if(start>=offset&&start<end)range.setStart(node,start-offset)
    if(stop<=end){range.setEnd(node,stop-offset);break}
    offset=end
  }
  return range
}
function lyricSpacing(l,start){
  const text=l.lyrics,dirty=l.dirty
  const marks=textMarks.map(key=>l[key])
  const before=text.slice(0,start)
  const join=before.match(/( *)([-‐‑]+)( *)$/)
  const gap=before.match(/ *$/)[0].length
  const min=gap<start?1-gap:-gap
  const space=width(' ',12,l.heavy)*editScale
  const max=Math.max(0,Math.floor((parseFloat(l.input.style.width)-lyricWidth(l))/space))
  return dx=>{
    let by=Math.min(max,Math.max(min,Math.round(dx/space)))
    if(join&&join.index>0){
      const [,left,hyphen,right]=join
      const total=left.length+right.length
      const padding=Math.max(0,Math.min(Math.floor((total+max)/2),Math.round((total+dx/space)/2)))
      const equal=' '.repeat(padding)
      by=dx===0?0:2*padding-total
      l.lyrics=by===0?text:text.slice(0,join.index)+equal+hyphen+equal+text.slice(start)
      textMarks.forEach((key,k)=>{
        l[key]=by===0?marks[k]:marks[k].flatMap(i=>{
          if(i<join.index)return [i]
          if(i>=start)return [i+by]
          if(i>=join.index+left.length&&i<start-right.length)return [i+padding-left.length]
          return []
        })
      })
    }else{
      l.lyrics=text.slice(0,start-gap)+' '.repeat(gap+by)+text.slice(start)
      textMarks.forEach((key,k)=>{
        l[key]=marks[k].filter(i=>i<start+by||i>=start).map(i=>i<start?i:i+by)
      })
    }
    l.dirty=dirty||by!==0
    return start+by
  }
}
function lyricTransfer(from,to,indices,up){
  const cut=up?indices.at(-1)+1:indices[0]
  const head=from.lyrics.slice(0,cut).trimEnd(),tail=from.lyrics.slice(cut).trimStart()
  const offset=from.lyrics.length-tail.length
  const left=up?to.lyrics.trimEnd():tail,right=up?head:to.lyrics.trimStart()
  const join=left&&right?' ':''
  const start=left.length+join.length
  const source={lyrics:up?tail:head,dirty:true}
  const target={lyrics:left+join+right,dirty:true}
  for(const key of textMarks){
    const before=from[key].filter(i=>i<head.length)
    const after=from[key].filter(i=>i>=offset).map(i=>i-offset)
    source[key]=up?after:before
    const padding=to.lyrics.length-right.length
    target[key]=up?[...to[key].filter(i=>i<left.length),...before.map(i=>i+start)]:
      [...after,...to[key].filter(i=>i>=padding).map(i=>i-padding+start)]
  }
  return {source,target}
}
function grabWord(e,l){
  const el=l.input
  if(e.button!==0||!e.isPrimary||e.ctrlKey)return
  const target=wordTargets(l).find(({indices})=>{
    const r=wordRange(el,indices[0],indices.at(-1)+1).getBoundingClientRect()
    return e.clientX>=r.left&&e.clientX<=r.right
  })
  if(!target)return
  if(e.shiftKey||e.metaKey){e.preventDefault();addTarget(target,e.shiftKey);return}
  if(document.activeElement!==el)selectSymbol(l,null)
  selectionAnchor=target
  if(!e.altKey&&document.activeElement===el)return
  const move=lyricSpacing(l,target.indices[0])
  let moved=false,destination,transfer
  function clearDestination(){
    if(!destination)return
    destination.input.classList.remove('lyricLanding')
    paintWords(destination)
    destination=transfer=null
  }
  el.setPointerCapture(e.pointerId)
  function slide(ev){
    const dx=ev.clientX-e.clientX,dy=ev.clientY-e.clientY
    if(!moved&&Math.abs(dx)<5&&Math.abs(dy)<14)return
    ev.preventDefault()
    moved=true
    selectionAnchor=null
    window.getSelection().removeAllRanges()
    const up=dy<0
    const line=draft[draft.indexOf(l)+(up?-1:1)]
    const rect=line?.row.getBoundingClientRect()
    if(rect&&ev.clientY>=rect.top&&ev.clientY<rect.bottom&&ev.clientX>=rect.left&&ev.clientX<=rect.right){
      if(destination===line)return
      clearDestination()
      move(0)
      el.classList.remove('spacing')
      destination=line
      transfer=lyricTransfer(l,line,target.indices,up)
      if(lyricWidth({...line,...transfer.target})>parseFloat(line.input.style.width)){
        transfer=null
        editorHint('The phrase won’t fit on that line.')
        paintWords(l)
        return
      }
      line.input.classList.add('lyricLanding')
      paintWords({...l,...transfer.source})
      paintWords({...line,...transfer.target})
      return
    }
    clearDestination()
    if(Math.abs(dy)>22){
      move(0)
      el.classList.remove('spacing')
      paintWords(l)
      positionLine(l)
      return
    }
    el.classList.add('spacing')
    const start=move(dx)
    paintWords(l)
    positionLine(l)
    const x=wordRange(el,start,start+1).getBoundingClientRect().left-el.getBoundingClientRect().left
    el.style.setProperty('--word',x+'px')
  }
  function finish(ev){
    if(ev.type==='pointerup')slide(ev)
    el.onpointermove=el.onpointerup=el.onlostpointercapture=el.onpointercancel=null
    window.removeEventListener('blur',finish)
    document.removeEventListener('keydown',escape,true)
    if(el.hasPointerCapture(e.pointerId))el.releasePointerCapture(e.pointerId)
    if(!moved)return
    if(ev.type==='pointerup'&&transfer){
      Object.assign(l,transfer.source)
      Object.assign(destination,transfer.target)
      positionLine(destination)
      selectSymbol(destination,null)
      editorHint()
    }else if(ev.type!=='pointerup')move(0)
    clearDestination()
    paintWords(l)
    positionLine(l)
    el.classList.remove('spacing')
    el.blur()
    window.getSelection().removeAllRanges()
  }
  function escape(ev){
    if(ev.key==='Escape'){ev.preventDefault();ev.stopPropagation();finish(ev)}
  }
  el.onpointermove=slide
  el.onpointerup=el.onpointercancel=el.onlostpointercapture=finish
  window.addEventListener('blur',finish)
  document.addEventListener('keydown',escape,true)
}
function paintWords(l){
  l.input.replaceChildren()
  for(const {t,b,i,u} of lyricPieces(l.lyrics,l.strong,l.heavy,l.slant,l)){
    if(b===!!l.heavy&&i===!!l.slant&&!u){l.input.append(t);continue}
    const node=editorElement(l.input,b?'b':'span','',t)
    Object.assign(node.style,{fontWeight:b?'bold':'normal',fontStyle:i?'italic':'normal',textDecoration:u?'underline':'none'})
  }
}
function highlight(l){
  const chosen=picked?.l===l&&picked.t
  l.tint.hidden=!chosen
  for(const c of l.cues)c.el?.classList.toggle('multiChosen',multi.some(item=>item.cue===c))
  for(const t of l.symbols){
    t.el?.classList.toggle('chosen',chosen===t)
    t.el?.classList.toggle('multiChosen',multi.some(item=>item.notes?.includes(t)))
  }
  if(!chosen)return
  const {start,end}=barBounds(l,chosen)
  const left=l.symbols[Math.max(0,start)]?.x||0
  const right=l.symbols[end]?.x??l.right
  Object.assign(l.tint.style,{left:left-2+'px',width:Math.max(15,right-left+1)+'px'})
}
function editorElement(parent,tag,cls,text=''){
  const el=document.createElement(tag)
  el.className=cls
  if(tag==='input'){
    el.spellcheck=false;el.autocomplete='off'
    el.value=text
  }else el.textContent=text
  parent.append(el)
  return el
}
function keepNextPosition(l,t,before){
  if(!l.lyrics.trim())return
  const next=l.symbols[l.symbols.indexOf(t)+1]
  if(!next)return
  const diff=width(before,12,l.heavy)-width(symbolText(t),12,l.heavy)
  next.gap=Math.max(1,next.gap+Math.round(diff/width(' ',12,l.heavy)))
}
function lyricWidth(l){
  return lyricPieces(l.lyrics,l.strong,l.heavy,l.slant,l).reduce((sum,r)=>sum+width(r.t,12,r.b,r.i),0)*editScale
}
function positionLine(l){
  const px=(text)=>width(text,12,l.heavy)*editScale
  const offset=l.symbols[0]?.prefix&&!l.symbols[0].gap?width('||: ',12,true)*editScale:0
  l.input.style.marginLeft=parseFloat(l.track.style.marginLeft)+offset+'px'
  l.input.style.width=l.max-offset+'px'
  const textWidth=offset+lyricWidth(l)
  let x=0
  for(const t of l.symbols){
    x+=px(' ')*t.gap
    const heavy=repeatBar(t.name)||(l.heavy||t.bold)&&!t.plain
    t.el.style.fontStyle=t.italic?'italic':'normal'
    t.el.style.textDecoration=t.underline?'underline':'none'
    t.el.style.fontWeight=heavy?'bold':'normal'
    const w=width(t.prefix?'|':symbolText(t),12,heavy)*editScale
    if(t.prefix){
      t.prefix.style.left=x+'px'
      x+=width('||: ',12,true)*editScale
    }
    if(t.name===':||'&&t===l.symbols.at(-1))x=Math.max(x,Math.min(textWidth+px(' '),l.max-w))
    t.x=x
    const anchor=t.bar?t.el:t.el.parentElement
    anchor.style.left=x+'px'
    if(!t.bar)t.el.style.width=Math.max(10,w+1)+'px'
    if(t.above)t.above.style.left=x+w/2+'px'
    x+=w
  }
  l.right=Math.max(x+px(' '),textWidth)
  l.track.style.width=Math.max(l.right,l.max)+'px'
  const bars=l.symbols.filter(t=>t.bar),rows=[]
  const holds=Number(l.symbols.some(t=>t.hold))
  for(const c of l.cues){
    const left=bars[c.bar]?.x||0
    Object.assign(c.el.style,{fontWeight:c.plain?'normal':'bold',fontStyle:c.italic?'italic':'normal',textDecoration:c.underline?'underline':'none',
      width:Math.max(46,width(c.text||c.el.placeholder,16,!c.plain,c.italic)+15)+'px'})
    const half=parseFloat(c.el.style.width)/2
    const right=bars[c.bar+1]?.x??l.right
    if(c.besideMeter){
      const margin=half+12
      const after=Math.max(right-left,52)+margin
      c.offset=left+after+half<=l.max?after/editScale:left>=margin+half?-margin/editScale:undefined
    }
    const mid=c.offset==null?(left+right)/2:left+c.offset*editScale
    const center=Math.max(half,Math.min(Math.max(l.right,l.max)-half,mid))
    let row=rows.findIndex(spans=>spans.every(([a,b])=>b+5<=center-half||center+half+5<=a))
    if(row<0)row=rows.length
    rows[row]??=[]
    rows[row].push([center-half,center+half])
    c.el.style.left=center+'px'
    c.el.style.top=-22*(row+1+holds)+'px'
  }
  l.track.style.marginTop=22*(rows.length+holds)+'px'
  highlight(l)
}
function cueTargets(){
  return draft.flatMap(l=>l.symbols.filter(t=>t.bar&&t!==l.symbols.at(-1)).map((t,bar)=>({l,t,bar})))
}
function selectCue(l,c){
  selectSymbol(l,null)
  picked.cue=c
  updatePartialBold()
  const targets=cueTargets(),i=targets.findIndex(a=>a.l===l&&a.bar===c.bar)
  $('earlier').hidden=$('later').hidden=false
  $('cutChord').textContent='Remove cue'
  $('earlier').disabled=i<1
  $('later').disabled=i<0||i===targets.length-1
  $('cutChord').disabled=false
}
function moveCue(destination){
  const {l,cue}=picked
  l.cues.splice(l.cues.indexOf(cue),1)
  l.dirty=true
  if(destination){
    cue.bar=destination.bar
    delete cue.besideMeter
    cue.offset=destination.offset
    destination.l.cues.push(cue)
    destination.l.dirty=true
  }
  selectSymbol(destination?.l||l,null)
  paintEditor(destination?cue:null)
}
function grabCue(e,l,c){
  if(e.button!==0||!e.isPrimary)return
  const el=e.currentTarget,hold=el===c.above,repeat=repeatBar(c.name)
  const free=!hold&&!repeat&&!/^\d+\/\d+$/.test(c.text)
  const targets=hold?draft.flatMap(l=>l.symbols.filter(t=>!t.bar&&chordSpans(t.name).length).map(t=>({l,t}))):cueTargets()
  if(!hold&&!repeat)el.focus({preventScroll:true})
  const origin=el.getBoundingClientRect(),style=el.style.cssText
  el.setPointerCapture(e.pointerId)
  let target,moved=false
  function clearTarget(){
    if(!target)return
    target.l.tint.hidden=true
    target.l.tint.classList.remove('cueLanding')
    target=null
  }
  function slide(ev){
    const dx=ev.clientX-e.clientX,dy=ev.clientY-e.clientY
    if(!moved&&Math.hypot(dx,dy)<5)return
    ev.preventDefault()
    if(!moved){
      moved=true
      if(hold||repeat)selectSymbol(l,null)
      else el.setSelectionRange(0,0)
      el.classList.add('sliding')
    }
    el.style.left=origin.left+dx+'px'
    el.style.top=origin.top+dy+'px'
    clearTarget()
    const centerX=origin.left+origin.width/2+dx
    target=targets.findLast(({l,t,bar})=>{
      const row=l.row.getBoundingClientRect()
      const x=(free?centerX:ev.clientX)-l.track.getBoundingClientRect().left
      const right=free?Math.max(l.max,l.right):hold?t.x+t.el.offsetWidth+5:l.right+6
      return ev.clientY>=row.top&&ev.clientY<row.bottom&&x>=(free&&bar===0?0:t.x-3)&&x<=right
    })
    el.classList.toggle('offTarget',!target)
    if(target){
      const {l,t}=target
      const right=hold?t.x+t.el.offsetWidth:(l.symbols[barBounds(l,t).end]?.x??l.right)
      l.tint.hidden=false
      l.tint.classList.add('cueLanding')
      const x=centerX-l.track.getBoundingClientRect().left
      if(free&&(ev.altKey||Math.abs(x-(t.x+right)/2)>7)){
        target.offset=Math.round((x-t.x)/editScale*10)/10
        Object.assign(l.tint.style,{left:x-1+'px',width:'2px'})
      }else{
        delete target.offset
        Object.assign(l.tint.style,{left:t.x+'px',width:right-t.x+'px'})
      }
    }
  }
  function finish(ev){
    if(ev.type==='pointerup'&&moved)slide(ev)
    el.onpointermove=el.onpointerup=el.onlostpointercapture=el.onpointercancel=null
    document.removeEventListener('keydown',escape,true)
    window.removeEventListener('blur',finish)
    if(el.hasPointerCapture(e.pointerId))el.releasePointerCapture(e.pointerId)
    if(!moved)return
    el.classList.remove('sliding','offTarget')
    el.style.cssText=style
    const drop=target
    clearTarget()
    if(ev.type!=='pointerup'||!drop)return
    if(repeat)return moveRepeat(l,c,drop)
    if(hold){
      if(drop.t.hold)return
      c.hold=false
      drop.t.hold=true
      l.dirty=drop.l.dirty=true
      paintEditor(drop.t)
    }else if(drop.l!==l||drop.bar!==c.bar||drop.offset!==c.offset)moveCue(drop)
  }
  el.onpointermove=slide
  window.addEventListener('blur',finish)
  function escape(ev){
    if(ev.key==='Escape'){ev.preventDefault();ev.stopPropagation();finish(ev)}
  }
  el.onpointerup=el.onlostpointercapture=el.onpointercancel=finish
  document.addEventListener('keydown',escape,true)
}
function paintEditor(focus){
  if(multi.length)selectSymbol(picked.l,null)
  const box=$('score'),scroll=box.scrollTop
  box.replaceChildren()
  const name=$('partName').value.trim(),verse=name.match(/^verse\s*(\d+)/i)
  const label=verse?verse[1]+'.':name.replace(/:$/,'')+':'
  for(const [i,l] of draft.entries()){
    const row=l.row=editorElement(box,'div','scoreLine')
    const selector=l.selector=editorElement(row,'button','lineSelect',String(i+1))
    selector.type='button'
    selector.title='Select line '+(i+1)+' · Click to toggle · Drag or Shift-click for a range'
    selector.setAttribute('aria-label','Select line '+(i+1))
    selector.onpointerdown=e=>{
      if(e.button!==0||!e.isPrimary)return
      $('score').focus({preventScroll:true})
      selectLine(l,e.shiftKey)
      selector.setPointerCapture(e.pointerId)
    }
    selector.onpointermove=e=>{
      if(!selector.hasPointerCapture(e.pointerId)||!(e.buttons&1))return
      const line=draft.find(item=>{
        const r=item.row.getBoundingClientRect()
        return e.clientY>=r.top&&e.clientY<r.bottom
      })
      if(line&&line!==picked.l)selectLine(line,true)
    }
    selector.onclick=e=>{if(!e.detail)selectLine(l,e.shiftKey)}
    const indent=i?0:(width(label)+width('      '))*editScale
    l.max=464*editScale-indent
    l.heavy=l.bold||$('bold').checked
    l.slant=/^(chorus|refrain)/i.test(name)||$('italic').checked
    if(!i){
      const title=editorElement(row,'span','label',label)
      if(!verse)title.style.textDecoration='underline'
      if(!l.lyrics)title.style.bottom='44px'
    }
    const track=l.track=editorElement(row,'div','chordTrack')
    track.style.marginLeft=indent+'px'
    if(l.heavy)track.style.fontWeight='bold'
    for(const c of l.cues){
      const cue=c.el=editorElement(track,'input','above',c.text)
      cue.title='Drag to position · Option-drag without snapping · ⌘B / ⌘I / ⌘U'
      cue.onfocus=()=>selectCue(l,c)
      cue.onpointerdown=e=>{
        if(e.shiftKey||e.metaKey){e.preventDefault();addTarget({l,cue:c},e.shiftKey);return}
        grabCue(e,l,c)
        selectionAnchor={l,cue:c}
      }
      cue.setAttribute('aria-label','Cue over measure '+(c.bar+1))
      cue.placeholder='Type note'
      cue.oninput=()=>{l.dirty=true;c.text=cue.value;positionLine(l)}
    }
    l.tint=editorElement(track,'div','groupTint')
    for(const t of l.symbols){
      t.prefix=t.name==='||:'?editorElement(track,'span','symbol','||:'):null
      const grip=t.bar?track:editorElement(track,'span','chordGrip')
      const el=t.el=editorElement(grip,t.bar?'span':'input','symbol',t.prefix?'|':symbolText(t))
      if(repeatBar(t.name)){
        const handle=t.prefix||el
        handle.classList.add('repeatHandle')
        handle.title=t.prefix?'Drag to the first measure to repeat':'Drag to the last measure to repeat'
        handle.onpointerdown=e=>grabCue(e,l,t)
        if(!t.prefix)continue
      }
      if(t.hold){
        t.above=editorElement(track,'span','above hold','@')
        t.above.title='Drag to another chord'
        t.above.onpointerdown=e=>grabCue(e,l,t)
      }else t.above=null
      if(t.bar){
        el.onpointerdown=e=>{if(e.shiftKey||e.metaKey){e.preventDefault();addTarget(measureTarget(l,t),e.shiftKey)}}
        el.onclick=e=>{
          if(e.shiftKey||e.metaKey)return
          const n=l.symbols[l.symbols.indexOf(t)+1]
          if(n&&!n.bar){n.el.focus();selectionAnchor=measureTarget(l,t)}
        }
        continue
      }
      el.setAttribute('aria-label','Line '+(i+1)+' chord '+symbolText(t))
      el.onbeforeinput=filterChordInput
      el.measureEntry=t.entering
      let originalNote
      el.onfocus=()=>{
        originalNote={name:t.name,original:t.original,typed:t.typed,mark:t.mark}
        selectSymbol(l,t)
        el.select()
      }
      grip.onpointerdown=e=>grabChord(e,l,t)
      el.oninput=()=>{
        const count=measureTokens(el.value).length
        if(count>1&&!checkBeats(l,t,count-1)){
          el.overLimit=true
          return
        }
        if(el.overLimit){
          el.overLimit=false
          if(quick)quickDisplay('ready')
          else editorHint()
        }
        l.dirty=true
        const before=symbolText(t)
        t.original=null
        t.typed=true
        if(el.value.includes('/')&&!el.value.endsWith('/')&&measureTokens(el.value).length>1)t.entering=true
        const v=el.value.replace(t.entering?/[|:@]/g:/[\s|:@]/g,'')
        if(v!==el.value)el.value=v
        if(/^[<\[]/.test(v))Object.assign(t,splitSymbol(v))
        else t.name=v
        keepNextPosition(l,t,before)
        positionLine(l)
        selectSymbol(l,t)
      }
      el.onkeydown=e=>{
        if(el.overLimit&&e.key==='Enter'){e.preventDefault();return}
        if(t.entering||el.value.endsWith('/')&&el.value!=='/'){
          if(e.key==='Enter'&&!e.isComposing){
            e.preventDefault()
            if(!quickBar(el.value)){editorHint('Type one measure, such as C or B//D.');return}
            t.entering=true
            $('score').focus({preventScroll:true})
          }
          return
        }
        if(e.key===' '){e.preventDefault();nudge(e.shiftKey?-1:1)}
      }
      el.onblur=()=>{
        if(el.overLimit){
          Object.assign(t,originalNote)
          el.value=symbolText(t)
          el.overLimit=false
          delete t.entering
          positionLine(l)
        }
        if(t.entering){
          delete t.entering
          el.measureEntry=false
          const bar=quickBar(el.value)
          if(bar){
            const notes=makeLine({chords:bar}).symbols.slice(1)
            notes.forEach(n=>n.typed=n.name!=='/')
            Object.assign(t,{name:notes[0].name,typed:true,original:null})
            if(notes.length>1){
              spaceBeats([t,...notes.slice(1)],l.heavy)
              l.symbols.splice(l.symbols.indexOf(t)+1,0,...notes.slice(1))
              paintEditor()
            }else positionLine(l)
          }
        }
        if(!t.name.trim()&&l.symbols.includes(t)){
          removeChord(l,t)
          selectSymbol(l,null)
          positionLine(l)
          if(quick)quickSync()
        }else el.value=symbolText(t)
      }
    }
    const words=l.input=editorElement(row,'div','words')
    words.contentEditable='plaintext-only'
    words.spellcheck=false
    words.title='Drag sideways to space words or up and down to move a phrase · Click to edit · Option-drag while editing'
    words.onpointerdown=e=>grabWord(e,l)
    words.setAttribute('role','textbox')
    words.setAttribute('aria-label','Line '+(i+1)+' lyrics')
    Object.assign(words.style,{marginLeft:indent+'px',width:l.max+'px',fontWeight:l.heavy?'bold':'normal',fontStyle:l.slant?'italic':'normal'})
    paintWords(l)
    words.onpaste=e=>{
      e.preventDefault()
      document.execCommand('insertText',false,e.clipboardData.getData('text/plain').replace(/[\r\n]+/g,' '))
    }
    words.oninput=()=>{
      selectionAnchor=null
      l.dirty=true;l.lyrics=''
      for(const key of textMarks)l[key]=[]
      for(const node of words.childNodes){
        const style=node.style
        for(let j=0;j<node.textContent.length;j++){
          const i=l.lyrics.length+j
          if(style?.fontWeight==='bold'&&!l.heavy)l.strong.push(i)
          if(style?.fontWeight==='normal'&&l.heavy)l.plain.push(i)
          if(style?.fontStyle&&(style.fontStyle==='italic')!==!!l.slant)l.flipItalic.push(i)
          if(style?.textDecorationLine==='underline')l.underline.push(i)
        }
        l.lyrics+=node.textContent
      }
      positionLine(l)
    }
    words.onblur=()=>{
      const clean=cleanLyrics(l.lyrics)
      if(clean!==l.lyrics){
        const positions=new Map()
        for(let i=0,j=0;i<l.lyrics.length;i++){
          if(l.lyrics[i]!==clean[j]&&!(/[–—]/.test(l.lyrics[i])&&clean[j]===' '))continue
          positions.set(i,j++)
        }
        for(const key of textMarks)l[key]=l[key].filter(i=>positions.has(i)).map(i=>positions.get(i))
        l.lyrics=clean
        paintWords(l)
        positionLine(l)
      }
    }
    words.onfocus=()=>{if(picked.l!==l||picked.t||multi.length||selectedLines.size)selectSymbol(l,null)}
    words.onkeydown=e=>{
      if(e.isComposing)return
      if(e.key==='Escape'){
        e.preventDefault()
        getSelection().removeAllRanges()
        words.blur()
        if(quick)quickMode('ready')
        else $('score').focus({preventScroll:true})
      }else if(e.key==='Enter'){
        e.preventDefault()
        if(quick)quickLine(1,'lyrics')
        else splitLyrics(l)
      }
    }
    const remove=editorElement(row,'button','lineRemove','×')
    remove.type='button';remove.title='Remove line '+(i+1);remove.setAttribute('aria-label',remove.title)
    remove.onclick=()=>{
      for(const other of draft)if(other.lineNo===l.lineNo)other.dirty=true
      draft.splice(i,1)
      if(!draft.length)draft.push(makeLine())
      selectSymbol(draft[Math.min(i,draft.length-1)],null)
      paintEditor()
    }
    positionLine(l)
  }
  updateLineTools()
  box.scrollTop=scroll
  if(focus){focus.el.focus();focus.el.select()}
}
function spacingMove(l,t){
  const a=l.symbols,i=a.indexOf(t),j=a[i-1]?.bar?i-1:i
  const gaps=a.map(n=>n.gap),dirty=l.dirty,space=width(' ',12,l.heavy)*editScale
  const end=a.at(-1).x+width(symbolText(a.at(-1))+' ',12,l.heavy)*editScale
  const extra=gaps.slice(i+1).reduce((sum,g)=>sum+Math.max(0,g-1),0)
  const limit=extra+Math.max(0,Math.floor((l.max-end)/space))
  return by=>{
    const step=Math.min(limit,Math.max(by,(j?1:0)-gaps[j]))
    a[j].gap=gaps[j]+step
    let remaining=step
    for(let k=i+1;k<a.length;k++){
      const take=Math.min(remaining,Math.max(0,gaps[k]-1))
      a[k].gap=gaps[k]-take
      remaining-=take
    }
    l.dirty=dirty||step!==0
    positionLine(l)
  }
}
function nudge(by){
  if(picked.cue){
    const targets=cueTargets(),i=targets.findIndex(a=>a.l===picked.l&&a.bar===picked.cue.bar)
    if(i>=0&&targets[i+by])moveCue(targets[i+by])
    return
  }
  if(picked.t)spacingMove(picked.l,picked.t)(by)
}
function removeChord(l,t){
  const a=l.symbols,i=a.indexOf(t)
  if(i<0)return
  const removeBar=a[i-1]?.bar&&(!a[i+1]||a[i+1].bar)
  const j=removeBar?i-1:i
  const gap=a[j].gap
  for(const n of a.splice(j,removeBar?2:1)){
    const node=n.bar?n.el:n.el?.parentElement
    node?.remove()
    n.above?.remove()
    n.prefix?.remove()
  }
  if(a[j])a[j].gap=gap
  if(removeBar){
    const bar=a.slice(0,j).filter(s=>s.bar).length
    for(const c of l.cues)if(c.bar===bar)c.el?.remove()
    l.cues=l.cues.filter(c=>c.bar!==bar)
    for(const c of l.cues)if(c.bar>bar)c.bar--
  }
  l.dirty=true
}
function lineTransfer(from,t,to,up){
  const i=from.symbols.indexOf(t),next=from.symbols[i+1]
  const carriesBar=!!from.symbols[i-1]?.bar
  const start=carriesBar?i-1:i
  const source=from.symbols.slice(),target=to.symbols.slice()
  const moving=source.splice(start,up?i-start+1:source.length-start).map(s=>({...s}))
  const spaces=(l,x)=>Math.round(x/(width(' ',12,l.heavy)*editScale))
  if(up&&next){
    const before=source[start-1]
    const x=before?before.x+width(symbolText(before),12,from.heavy)*editScale:0
    source[start]={...next,gap:spaces(from,next.x-x)}
  }
  if(source.length===1&&source[0].bar)source.pop()
  if(up&&carriesBar&&next&&!next.bar&&target.at(-1)?.name==='|')target.pop()
  const at=up?target.length-Number(!!target.at(-1)?.bar):0
  moving[0].gap=at?6:0
  const text=s=>' '.repeat(s.gap)+symbolText(s)
  if(!up&&target.length){
    const taken=width(moving.map(text).join(''),12,to.heavy)*editScale
    target[0]={...target[0],gap:Math.max(1,spaces(to,target[0].x-taken))}
  }
  target.splice(at,0,...moving)
  const top=target.map(text).join('')
  if(width(top+' ',12,to.heavy)*editScale>to.max)return null
  const bar=from.symbols.slice(0,start).filter(s=>s.bar).length
  const newBar=target.slice(0,at).filter(s=>s.bar).length
  const count=moving.filter(s=>s.bar).length
  const sourceCues=[],targetCues=to.cues.map(c=>({...c,bar:c.bar+(c.bar>=newBar?count:0)}))
  for(const c of from.cues){
    if(c.bar>=bar&&c.bar<bar+count)targetCues.push({...c,bar:newBar+c.bar-bar})
    else sourceCues.push({...c,bar:c.bar-Number(carriesBar&&c.bar>bar)})
  }
  return {target,moving,note:moving[i-start],to,apply(){
    Object.assign(from,{symbols:source,cues:sourceCues,dirty:true})
    Object.assign(to,{symbols:target,cues:targetCues,dirty:true})
  }}
}
function grabChord(e,l,t){
  if(e.button!==0||!e.isPrimary)return
  e.preventDefault()
  if(e.shiftKey||e.metaKey){addTarget({l,notes:[t]},e.shiftKey);return}
  const grip=e.currentTarget,el=t.el,id=e.pointerId,origin=e.clientX,space=width(' ',12,l.heavy)*editScale
  const move=spacingMove(l,t)
  let moved=false,destination,transfer,preview
  function clearPreview(){
    preview?.remove()
    destination?.track.classList.remove('receiving')
    destination=transfer=preview=null
  }
  function showDestination(row){
    clearPreview()
    move(0)
    l.track.classList.remove('adjusting')
    destination=row
    const up=draft.indexOf(row)<draft.indexOf(l)
    transfer=lineTransfer(l,t,row,up)
    if(!transfer){editorHint('That line is full. Tighten its spacing before moving the chord.');return}
    preview=editorElement(row.track,'div','transferPreview')
    for(const s of transfer.target){
      preview.append(' '.repeat(s.gap))
      editorElement(preview,'span',transfer.moving.includes(s)?'landing':'',symbolText(s))
    }
    row.track.classList.add('receiving')
    editorHint()
  }
  el.focus({preventScroll:true})
  selectionAnchor={l,notes:[t]}
  el.select()
  grip.setPointerCapture(id)
  function slide(ev){
    if(ev.pointerId!==id)return
    const dx=ev.clientX-origin
    const dy=ev.clientY-e.clientY
    if(!moved&&Math.abs(dx)<4&&Math.abs(dy)<=18)return
    if(!moved){
      moved=true
      el.setSelectionRange(0,0)
      el.classList.add('sliding')
    }
    const row=Math.abs(dy)>18&&draft.find(line=>{
      const r=line.row.getBoundingClientRect()
      return ev.clientY>=r.top&&ev.clientY<r.bottom&&ev.clientX>=r.left-12&&ev.clientX<=r.right
    })
    if(row&&row!==l){
      if(destination!==row)showDestination(row)
      return
    }
    if(destination){clearPreview();editorHint()}
    if(!row&&Math.abs(dy)>32){move(0);l.track.classList.remove('adjusting');return}
    l.track.classList.add('adjusting')
    move(Math.round(dx/space))
    l.track.style.setProperty('--guide',t.x+'px')
  }
  function finish(ev){
    if(ev.pointerId!=null&&ev.pointerId!==id)return
    if(ev.type==='pointerup')slide(ev)
    else if(moved)move(0)
    grip.onpointermove=grip.onpointerup=grip.onpointercancel=grip.onlostpointercapture=null
    window.removeEventListener('blur',finish)
    document.removeEventListener('keydown',escape,true)
    if(grip.hasPointerCapture(id))grip.releasePointerCapture(id)
    l.track.classList.remove('adjusting')
    el.classList.remove('sliding')
    const drop=transfer
    clearPreview()
    if(ev.type==='pointerup'&&drop){
      drop.apply()
      const note=drop.note
      selectSymbol(drop.to,note)
      paintEditor(note)
      editorHint()
    }else if(ev.type==='pointerup')el.select()
    else if(ev.type!=='pointerup')editorHint()
  }
  function escape(ev){
    if(ev.key==='Escape'){ev.preventDefault();ev.stopPropagation();finish(ev)}
  }
  grip.onpointermove=slide
  grip.onpointerup=grip.onpointercancel=grip.onlostpointercapture=finish
  window.addEventListener('blur',finish)
  document.addEventListener('keydown',escape,true)
}
function addLine(l=makeLine({chords:'| '+chartKey(song,preview)})){
  const i=draft.indexOf(picked.l)
  picked.l.dirty=true
  draft.splice(i+1,0,l)
  selectSymbol(l,null)
  paintEditor()
  l.input.focus()
}
function addSymbol(bar){
  const {l,t}=picked,a=l.symbols
  if(!bar&&a.length&&!checkBeats(l,t||a.at(-1),1))return
  const at=t?(bar?barBounds(l,t).end:a.indexOf(t)+1):a.length
  const entries=[]
  if(bar||!a.length)entries.push({name:'|',bar:true,gap:at?6:0})
  const note={name:t?.name||chartKey(song,preview),gap:entries.length?1:6,mark:'',entering:bar}
  entries.push(note)
  a.splice(at,0,...entries)
  l.dirty=true
  paintEditor(note)
}
function splitLyrics(l){
  const selection=getSelection()
  if(!selection.rangeCount||!l.input.contains(selection.anchorNode))return addLine()
  const range=selection.getRangeAt(0).cloneRange()
  range.selectNodeContents(l.input)
  range.setEnd(selection.anchorNode,selection.anchorOffset)
  const at=range.toString().length
  const rest=l.lyrics.slice(at).trimStart(),start=l.lyrics.length-rest.length
  if(!rest)return addLine()
  l.lyrics=l.lyrics.slice(0,at).trimEnd()
  const next=makeLine({chords:'| '+chartKey(song,preview),lyrics:rest})
  next.bold=l.bold
  for(const mark of textMarks){
    next[mark]=l[mark].filter(i=>i>=start).map(i=>i-start)
    l[mark]=l[mark].filter(i=>i<l.lyrics.length)
  }
  addLine(next)
}
function movePickedDown(){
  const {l,t,cue}=picked
  const i=draft.indexOf(l)+1
  if(!draft[i]){
    draft.push(makeLine({chords:cue?'| '+chartKey(song,preview):''}))
    paintEditor()
  }
  const to=draft[i]
  if(cue){
    if(!to.symbols.some(s=>s.bar))return editorHint('Add a measure to the next line first.')
    moveCue({l:to,bar:0})
  }else{
    const transfer=lineTransfer(l,t,to,false)
    if(!transfer)return editorHint('That chord won’t fit on the next line.')
    transfer.apply()
    paintEditor(transfer.note)
  }
}
const editorKeys=[
  ['addBar','M','Insert a measure and edit it'],
  ['addLine','L','Add a line and type lyrics'],
  ['split','S','New section from selected chords or lines'],
  ['ring',', or .','Hit and ring'],
  ['stop','[ or ]','Hit and stop'],
  ['hold','2','Toggle fermata'],
  ['repeatBars','R','Repeat section or selected lines']
]
const editorActions=new Map(editorKeys.flatMap(([id,keys])=>keys.toLowerCase().split(' or ').map(k=>[k,id])))
function editorShortcut(e){
  if(e.defaultPrevented||e.isComposing||e.metaKey||e.ctrlKey||e.altKey)return
  const el=e.target,key=e.key
  const typing=el.isContentEditable||el.matches('input:not([type=checkbox])')
  if(key==='Escape'&&typing){
    e.preventDefault()
    $('score').focus({preventScroll:true})
    return
  }
  if(el.isContentEditable||el===$('partName'))return
  if(!typing&&(key==='Backspace'||key==='Delete')&&multi.length){
    const selected=selectedChords()
    if(!selected.size)return
    e.preventDefault()
    const index=draft.indexOf(picked.l)
    draft=partitionChords(selected).remaining
    selectSymbol(draft[index],null)
    paintEditor()
    $('score').focus({preventScroll:true})
    return
  }
  const chord=el.matches('input.symbol')
  if(key==='Enter'&&(chord||el.matches('input.above')||el===$('score'))){
    e.preventDefault()
    if(!e.repeat&&(picked.t||picked.cue))movePickedDown()
    return
  }
  if(typing&&(!chord||!el.value||el.selectionStart!==0||el.selectionEnd!==el.value.length))return
  if(chord&&!el.measureEntry&&(key==='Backspace'||key==='Delete')){
    e.preventDefault()
    $('cutChord').click()
    $('score').focus({preventScroll:true})
    return
  }
  const action=editorActions.get(key.toLowerCase())
  if(!action||$(action).disabled||$(action).hidden)return
  e.preventDefault()
  if(e.repeat)return
  $(action).click()
  if(['ring','stop','hold','repeatBars'].includes(action))$('score').focus({preventScroll:true})
}
function filterChordInput(e){
  const el=e.target
  if(!e.inputType.startsWith('insert')||e.isComposing||e.data==null)return
  const value=el.value.slice(0,el.selectionStart)+e.data+el.value.slice(el.selectionEnd)
  const single=el.classList.contains('symbol')&&!el.measureEntry
  if(single&&value==='/')return
  if((single&&/\s/.test(value))||!validChordInput(single?value.replace(/^[<\[]|[>\]]$/g,''):value))e.preventDefault()
}
function setupEditor(){
  $('quickMeasure').onbeforeinput=filterChordInput
  for(const id of ['customMeasure','quickCustom']){
    const button=$(id)
    button.onmousedown=e=>e.preventDefault()
    button.onclick=()=>{
      const {l,t}=picked
      const on=button.getAttribute('aria-pressed')!=='true'
      if(quick&&!$('quickMeasure').hidden){
        quick.custom=on
        showCustom(on)
        $('quickMeasure').focus()
        $('quickInfo').textContent=on?'Custom measure · Enter to confirm':'Meter check on'
        return
      }
      const note=t||l.symbols.at(-1)
      if(!note)return
      const bar=l.symbols[barBounds(l,note).start]
      if(!bar)return
      bar.freeMeter=on
      l.dirty=true
      showCustom(on)
      if(note.el?.overLimit)note.el.oninput()
      if(quick)quickSync()
      else editorHint()
    }
  }
  for(const [id,key] of editorKeys)
    $(id).title='Shortcut · '+key
  $('edit').addEventListener('keydown',editorShortcut)
  $('score').addEventListener('pointerdown',e=>{
    if(e.shiftKey||e.metaKey)return
    selectionAnchor=null
    if(multi.length)selectSymbol(picked.l,null)
  },true)
  $('repeatBars').onclick=toggleRepeat
  for(const id of ['ring','stop','push','hold'])$(id).onclick=()=>{
    const {l,t}=picked
    if(!t)return
    const before=symbolText(t)
    if(id==='hold')t.hold=!t.hold
    else t.mark=t.mark===id?'':id
    keepNextPosition(l,t,before)
    l.dirty=true
    selectSymbol(l,t)
    paintEditor()
  }
  $('earlier').onclick=()=>nudge(-1)
  $('later').onclick=()=>nudge(1)
  $('cutChord').onclick=()=>{
    if(picked.cue)return moveCue(null)
    const {l,t}=picked
    removeChord(l,t)
    selectSymbol(l,null);paintEditor()
  }
  $('addChord').onclick=()=>addSymbol(false)
  $('addBar').onclick=()=>addSymbol(true)
  $('addLine').onclick=()=>addLine()
  $('beat4').onclick=()=>{
    const {l,t}=picked,a=l.symbols,i=a.indexOf(t)
    if(!t||i<=0||a[i-1].bar){editorHint('Select the second chord in a measure for beat 4.');return}
    if(a[i-1]?.name==='/'&&a[i-2]?.name==='/')a.splice(i-2,2)
    else if(checkBeats(l,t,2))a.splice(i,0,{gap:2,name:'/'},{gap:2,name:'/'})
    else return
    t.gap=2;l.dirty=true
    paintEditor()
  }
  for(const id of ['meterMark','addNote'])$(id).onclick=()=>{
    const {l,t}=picked,bar=picked.cue?.bar??barBounds(l,t).bar
    const text=id==='meterMark'?'2/4':''
    const old=l.cues.find(c=>c.bar===bar&&c.text===text)
    if(id==='addNote'){
      if(!l.symbols.some(t=>t.bar)){editorHint('Select a measure or add one before placing a note.');return}
      if(old){old.el.focus();return}
    }
    if(old){l.cues.splice(l.cues.indexOf(old),1);if(picked.cue===old)selectSymbol(l,null)}
    else{
      const besideMeter=!text&&l.cues.some(c=>c.bar===bar&&/^\d+\/\d+$/.test(c.text))
      l.cues.push({bar,text,besideMeter})
    }
    l.dirty=true
    paintEditor()
    if(!old){const input=l.cues.at(-1).el;input.focus();input.select()}
  }
  $('beatBold').onmousedown=e=>e.preventDefault()
  $('beatBold').onclick=()=>toggleFormat('b',true)
  $('score').addEventListener('keydown',e=>{
    if((e.metaKey||e.ctrlKey)&&e.shiftKey&&e.key.toLowerCase()==='b'&&beatTarget().length){
      e.preventDefault()
      toggleFormat('b',true)
      if(quick)quickSync()
    }
  })
  $('partialBold').onmousedown=e=>e.preventDefault()
  $('partialBold').onclick=()=>toggleFormat('b')
  document.addEventListener('selectionchange',()=>{
    if($('edit').open&&picked)updatePartialBold()
  })
  $('clearLines').onclick=()=>selectSymbol(picked.l,picked.t)
  $('lineBold').onclick=()=>{
    const lines=selectedLines.size?[...selectedLines]:[picked.l]
    if($('bold').checked){
      $('bold').checked=false
      for(const l of draft)l.bold=true
    }
    const bold=!lines.every(l=>l.bold)
    for(const l of lines){
      l.bold=bold
      l.strong=[];l.plain=[]
      for(const t of l.symbols)t.bold=t.plain=false
    }
    paintEditor()
  }
  for(const id of ['bold','italic','partName'])$(id).oninput=()=>paintEditor()
  $('edit').addEventListener('keydown',e=>{
    const key=e.key.toLowerCase()
    if(!e.defaultPrevented&&(e.metaKey||e.ctrlKey)&&['b','u','i'].includes(key)&&e.target!==$('partName')){
      e.preventDefault()
      if(key==='b'&&selectedLines.size)$('lineBold').click()
      else toggleFormat(key)
    }
    if(e.key==='Enter'&&e.target.tagName==='INPUT'&&e.target!==$('partName'))e.preventDefault()
  })
}

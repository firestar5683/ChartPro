const editScale=1.5
let draft,picked,lineAnchor
const selectedLines=new Set()
function splitSymbol(t){
  if(t.startsWith('<'))return {name:t.replace(/^<|>$/g,''),mark:t.endsWith('>')?'ring':'push'}
  if(t.startsWith('['))return {name:t.slice(1,-1),mark:'stop'}
  return {name:t,mark:''}
}
function symbolText(t,full=false){
  if(t.bar)return !full&&t.name===':||'?repeatEnd:t.name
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
    symbols.push({...splitSymbol(name),typed:!!emphasis?.typed?.includes(symbols.length),bold:!!emphasis?.symbols?.includes(symbols.length),original:original?splitSymbol(original).name:null,gap:m[1].length,hold:m[2].endsWith('@'),bar:/^[|:]/.test(name)})
  }
  return {raw,symbols,lyrics,strong:emphasis?.lyrics||[],cues:[...cues,...meters],lineNo,bold:raw.startsWith('!'),dirty:lineNo==null}
}
function editedSection(){
  const touched=new Set(draft.filter(l=>l.dirty).map(l=>l.lineNo))
  const lines=[],emphasis={}
  for(const [i,l] of draft.entries()){
    const prev=draft[i-1]
    if(prev?.lineNo===l.lineNo&&prev?.bold!==l.bold)touched.add(l.lineNo)
  }
  for(const [i,l] of draft.entries()){
    const symbols=l.symbols.flatMap((t,i)=>t.bold?[i]:[])
    const typed=l.symbols.flatMap((t,i)=>t.typed?[i]:[])
    const marked=symbols.length||l.strong.length||typed.length
    if(!touched.has(l.lineNo)){
      if(marked)emphasis[lines.length+l.before.length]={symbols,lyrics:l.strong,typed}
      if(l.lineNo!==draft[i-1]?.lineNo)lines.push(...l.before,(l.bold?'!':'')+l.raw.replace(/^!/,''))
      continue
    }
    const top=l.symbols.map(t=>' '.repeat(t.gap)+symbolText(t,true)+(t.hold?'@':'')).join('')
    if(!top.trim()&&!l.lyrics.trim())continue
    for(const cue of l.cues)if(cue.text.trim())lines.push('^'+(cue.bar+1)+' '+cue.text.trim())
    if(marked)emphasis[lines.length]={symbols,lyrics:l.strong,typed}
    lines.push((l.bold?'!':'')+'[['+top+']]'+cleanLyrics(l.lyrics))
  }
  return {emphasis:Object.keys(emphasis).length?emphasis:undefined,name:$('partName').value.trim(),body:lines.join('\n'),bold:$('bold').checked,italic:$('italic').checked,page:$('page').checked}
}
function editorHint(text='Drag chords for spacing or between lines. Drag cues to another measure. Select lyrics and press ⌘B to bold.'){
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
  $('clearLines').hidden=!selectedLines.size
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
  const start=first.symbols.find(s=>s.bar),end=last.symbols.at(-1)
  return {first,last,start,end,marked:start?.name==='||:'&&end.name===':||'}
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
  if(marked)last.symbols.pop()
  else if(end.bar)end.name=':||'
  else last.symbols.push({name:':||',bar:true,gap:6})
  first.dirty=last.dirty=true
  paintEditor()
}
function selectLine(l,range=false,add=false){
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
  selectedLines.clear()
  lineAnchor=null
  picked={l,t}
  $('earlier').textContent='← Space'
  $('later').textContent='Space →'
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
function partialSelection(){
  const {l,t}=picked
  if(t){
    const {start,end}=barBounds(l,t)
    const notes=l.symbols.slice(Math.max(0,start),end)
    return {l,notes,bold:notes.every(n=>n.bold)}
  }
  const indices=l.input&&!selectedLines.size&&selectedText(l)
  if(indices?.length)return {l,indices,bold:indices.every(i=>l.strong.includes(i))}
}
function updatePartialBold(){
  const button=$('partialBold'),target=partialSelection()
  button.disabled=!target||!!target.l.heavy
  button.textContent=(target?.bold?'Unbold ':'Bold ')+(target?.notes?'measure':'text')
  button.classList.toggle('active',!!target?.bold)
}
function togglePartialBold(){
  const target=partialSelection()
  if(!target||target.l.heavy)return
  const {l,indices,notes,bold}=target
  l.dirty=true
  if(notes){
    for(const n of notes)n.bold=!bold
    positionLine(l)
  }else{
    const marks=new Set(l.strong)
    for(const i of indices)bold?marks.delete(i):marks.add(i)
    l.strong=[...marks].sort((a,b)=>a-b)
    paintWords(l)
    positionLine(l)
  }
  updatePartialBold()
}
function paintWords(l){
  l.input.replaceChildren()
  for(const {t,b} of lyricPieces(l.lyrics,l.strong)){
    if(b)editorElement(l.input,'b','',t)
    else l.input.append(t)
  }
}
function highlight(l){
  const chosen=picked?.l===l&&picked.t
  l.tint.hidden=!chosen
  for(const t of l.symbols)t.el?.classList.toggle('chosen',chosen===t)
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
  const next=l.symbols[l.symbols.indexOf(t)+1]
  if(!next)return
  const diff=width(before,12,l.heavy)-width(symbolText(t),12,l.heavy)
  next.gap=Math.max(1,next.gap+Math.round(diff/width(' ',12,l.heavy)))
}
function positionLine(l){
  const px=(text)=>width(text,12,l.heavy)*editScale
  const textWidth=lyricPieces(l.lyrics,l.strong,l.heavy).reduce((sum,r)=>sum+width(r.t,12,r.b,l.slant),0)*editScale
  let x=0
  for(const t of l.symbols){
    x+=px(' ')*t.gap
    const heavy=l.heavy||t.bold||repeatBar(t.name)
    t.el.style.fontWeight=heavy?'bold':'normal'
    const w=width(symbolText(t),12,heavy)*editScale
    if(t.name===':||')x=Math.max(x,Math.min(textWidth+px(' '),l.max-w))
    t.x=x
    t.el.style.left=x+'px'
    if(!t.bar)t.el.style.width=Math.max(10,w+1)+'px'
    if(t.above)t.above.style.left=x+w/2+'px'
    x+=w
  }
  l.right=Math.max(x+px(' '),textWidth)
  l.track.style.width=Math.max(l.right,l.max)+'px'
  const bars=l.symbols.filter(t=>t.bar)
  for(const c of l.cues){
    const mid=((bars[c.bar]?.x||0)+(bars[c.bar+1]?.x??l.right))/2
    c.el.style.left=Math.max(20,mid)+'px'
  }
  highlight(l)
}
function cueTargets(){
  return draft.flatMap(l=>l.symbols.filter(t=>t.bar&&t!==l.symbols.at(-1)).map((t,bar)=>({l,t,bar})))
}
function selectCue(l,c){
  selectSymbol(l,null)
  picked.cue=c
  const targets=cueTargets(),i=targets.findIndex(a=>a.l===l&&a.bar===c.bar)
  $('earlier').textContent='← Measure'
  $('later').textContent='Measure →'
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
    destination.l.cues.push(cue)
    destination.l.dirty=true
  }
  selectSymbol(destination?.l||l,null)
  paintEditor(destination?cue:null)
}
function grabCue(e,l,c){
  if(e.button!==0||!e.isPrimary)return
  const el=e.currentTarget,hold=el===c.above
  const targets=hold?draft.flatMap(l=>l.symbols.filter(t=>!t.bar&&chordSpans(t.name).length).map(t=>({l,t}))):cueTargets()
  if(!hold)el.focus({preventScroll:true})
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
      if(hold)selectSymbol(l,null)
      else el.setSelectionRange(0,0)
      el.classList.add('sliding')
    }
    el.style.left=origin.left+dx+'px'
    el.style.top=origin.top+dy+'px'
    clearTarget()
    target=targets.findLast(({l,t})=>{
      const row=l.row.getBoundingClientRect(),x=ev.clientX-l.track.getBoundingClientRect().left
      const right=hold?t.x+t.el.offsetWidth+5:l.right+6
      return ev.clientY>=row.top&&ev.clientY<row.bottom&&x>=t.x-3&&x<=right
    })
    el.classList.toggle('offTarget',!target)
    if(target){
      const {l,t}=target
      const right=hold?t.x+t.el.offsetWidth:(l.symbols[barBounds(l,t).end]?.x??l.right)
      l.tint.hidden=false
      l.tint.classList.add('cueLanding')
      Object.assign(l.tint.style,{left:t.x+'px',width:right-t.x+'px'})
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
    if(hold){
      if(drop.t.hold)return
      c.hold=false
      drop.t.hold=true
      l.dirty=drop.l.dirty=true
      paintEditor(drop.t)
    }else if(drop.l!==l||drop.bar!==c.bar)moveCue(drop)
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
  const box=$('score'),scroll=box.scrollTop
  box.replaceChildren()
  const name=$('partName').value.trim(),verse=name.match(/^verse\s*(\d+)/i)
  const label=verse?verse[1]+'.':name.replace(/:$/,'')+':'
  for(const [i,l] of draft.entries()){
    const row=l.row=editorElement(box,'div','scoreLine')
    const selector=l.selector=editorElement(row,'button','lineSelect',String(i+1))
    selector.type='button'
    selector.title='Select line '+(i+1)+' · Drag or Shift-click for a range · ⌘-click to toggle'
    selector.setAttribute('aria-label','Select line '+(i+1))
    selector.onpointerdown=e=>{
      if(e.button!==0||!e.isPrimary)return
      selectLine(l,e.shiftKey,e.metaKey||e.ctrlKey)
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
    selector.onclick=e=>{if(!e.detail)selectLine(l,e.shiftKey,e.metaKey||e.ctrlKey)}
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
    const hasHold=l.symbols.some(t=>t.hold)
    const barCount={}
    for(const c of l.cues){
      const cue=c.el=editorElement(track,'input','above',c.text)
      cue.title='Drag to another measure · Click to edit or remove'
      cue.onfocus=()=>selectCue(l,c)
      cue.onpointerdown=e=>grabCue(e,l,c)
      cue.setAttribute('aria-label','Cue over measure '+(c.bar+1))
      barCount[c.bar]=(barCount[c.bar]||0)+1
      cue.style.top=-22*(barCount[c.bar]+Number(hasHold))+'px'
      cue.style.width=Math.max(46,width(c.text,16,true)+15)+'px'
      cue.oninput=()=>{l.dirty=true;c.text=cue.value;cue.style.width=Math.max(46,width(c.text,16,true)+15)+'px'}
    }
    track.style.marginTop=22*(Math.max(0,...Object.values(barCount))+Number(hasHold))+'px'
    l.tint=editorElement(track,'div','groupTint')
    for(const t of l.symbols){
      const el=t.el=editorElement(track,t.bar?'span':'input','symbol',symbolText(t))
      if(t.hold){
        t.above=editorElement(track,'span','above hold','@')
        t.above.title='Drag to another chord'
        t.above.onpointerdown=e=>grabCue(e,l,t)
      }else t.above=null
      if(t.bar){
        el.onclick=()=>{const n=l.symbols[l.symbols.indexOf(t)+1];if(n&&!n.bar)n.el.focus()}
        continue
      }
      el.setAttribute('aria-label','Line '+(i+1)+' chord '+symbolText(t))
      el.onfocus=()=>{selectSymbol(l,t);el.select()}
      el.title='Drag sideways or between lines · Click to edit'
      el.onpointerdown=e=>grabChord(e,l,t)
      el.oninput=()=>{
        l.dirty=true
        const before=symbolText(t)
        t.original=null
        t.typed=true
        const v=el.value.replace(/[\s|:@]/g,'')
        if(v!==el.value)el.value=v
        if(/^[<\[]/.test(v))Object.assign(t,splitSymbol(v))
        else t.name=v
        keepNextPosition(l,t,before)
        positionLine(l)
        selectSymbol(l,t)
      }
      el.onkeydown=e=>{
        if(e.key==='Enter'){e.preventDefault();el.blur()}
        if(e.key===' '){e.preventDefault();nudge(e.shiftKey?-1:1)}
      }
      el.onblur=()=>{el.value=symbolText(t)}
    }
    const words=l.input=editorElement(row,'div','words')
    words.contentEditable='plaintext-only'
    words.spellcheck=false
    words.setAttribute('role','textbox')
    words.setAttribute('aria-label','Line '+(i+1)+' lyrics')
    Object.assign(words.style,{marginLeft:indent+'px',width:l.max+'px',fontWeight:l.heavy?'bold':'normal',fontStyle:l.slant?'italic':'normal'})
    paintWords(l)
    words.onpaste=e=>{
      e.preventDefault()
      document.execCommand('insertText',false,e.clipboardData.getData('text/plain').replace(/[\r\n]+/g,' '))
    }
    words.oninput=()=>{
      l.dirty=true;l.lyrics='';l.strong=[]
      for(const node of words.childNodes){
        if(node.nodeName==='B')for(let j=0;j<node.textContent.length;j++)l.strong.push(l.lyrics.length+j)
        l.lyrics+=node.textContent
      }
      positionLine(l)
    }
    words.onblur=()=>{
      const clean=cleanLyrics(l.lyrics)
      if(clean!==l.lyrics){
        const marks=new Set(l.strong)
        l.strong=[]
        for(let i=0,j=0;i<l.lyrics.length;i++){
          if(l.lyrics[i]!==clean[j]&&!(/[–—]/.test(l.lyrics[i])&&clean[j]===' '))continue
          if(marks.has(i))l.strong.push(j)
          j++
        }
        l.lyrics=clean
        paintWords(l)
        positionLine(l)
      }
    }
    words.onfocus=()=>selectSymbol(l,null)
    words.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();addLine()}}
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
function lineTransfer(from,t,to,up){
  const i=from.symbols.indexOf(t),next=from.symbols[i+1]
  const whole=from.symbols[i-1]?.bar&&(!next||next.bar)
  const start=whole?i-1:i
  const source=from.symbols.slice(),target=to.symbols.slice()
  const moving=source.splice(start,i-start+1).map(s=>({...s}))
  const spaces=(l,x)=>Math.round(x/(width(' ',12,l.heavy)*editScale))
  if(next){
    const before=source[start-1]
    const x=before?before.x+width(symbolText(before),12,from.heavy)*editScale:0
    source[start]={...next,gap:spaces(from,next.x-x)}
  }
  if(source.length===1&&source[0].bar)source.pop()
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
  const sourceCues=[],targetCues=to.cues.map(c=>({...c,bar:c.bar+Number(!!whole&&c.bar>=newBar)}))
  for(const c of from.cues){
    if(whole&&c.bar===bar)targetCues.push({...c,bar:newBar})
    else sourceCues.push({...c,bar:c.bar-Number(!!whole&&c.bar>bar)})
  }
  return {target,moving,to,apply(){
    Object.assign(from,{symbols:source,cues:sourceCues,dirty:true})
    Object.assign(to,{symbols:target,cues:targetCues,dirty:true})
  }}
}
function grabChord(e,l,t){
  if(e.button!==0||!e.isPrimary)return
  e.preventDefault()
  const el=t.el,id=e.pointerId,origin=e.clientX,space=width(' ',12,l.heavy)*editScale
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
  el.select()
  el.setPointerCapture(id)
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
    el.onpointermove=el.onpointerup=el.onpointercancel=el.onlostpointercapture=null
    window.removeEventListener('blur',finish)
    document.removeEventListener('keydown',escape,true)
    if(el.hasPointerCapture(id))el.releasePointerCapture(id)
    l.track.classList.remove('adjusting')
    el.classList.remove('sliding')
    const drop=transfer
    clearPreview()
    if(ev.type==='pointerup'&&drop){
      drop.apply()
      const note=drop.moving.at(-1)
      selectSymbol(drop.to,note)
      paintEditor(note)
      editorHint()
    }else if(ev.type==='pointerup'&&!moved)el.select()
    else if(ev.type!=='pointerup')editorHint()
  }
  function escape(ev){
    if(ev.key==='Escape'){ev.preventDefault();ev.stopPropagation();finish(ev)}
  }
  el.onpointermove=slide
  el.onpointerup=el.onpointercancel=el.onlostpointercapture=finish
  window.addEventListener('blur',finish)
  document.addEventListener('keydown',escape,true)
}
function addLine(){
  const l=makeLine(),i=draft.indexOf(picked.l)
  picked.l.dirty=true
  draft.splice(i+1,0,l)
  selectSymbol(l,null)
  paintEditor()
  l.input.focus()
}
function addSymbol(bar){
  const {l,t}=picked,a=l.symbols
  const at=t?(bar?barBounds(l,t).end:a.indexOf(t)+1):a.length
  const entries=[]
  if(bar||!a.length)entries.push({name:'|',bar:true,gap:at?6:0})
  const note={name:t?.name||chartKey(song,preview),gap:entries.length?1:6,mark:''}
  entries.push(note)
  a.splice(at,0,...entries)
  l.dirty=true
  paintEditor(note)
}
function setupEditor(){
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
    const {l,t}=picked,a=l.symbols,i=a.indexOf(t)
    if(i<0)return
    const removeBar=a[i-1]?.bar&&(!a[i+1]||a[i+1].bar)
    const j=removeBar?i-1:i
    const gap=a[j].gap
    a.splice(j,removeBar?2:1)
    if(a[j])a[j].gap=gap
    if(removeBar){
      const bar=a.slice(0,j).filter(s=>s.bar).length
      l.cues=l.cues.filter(c=>c.bar!==bar)
      for(const c of l.cues)if(c.bar>bar)c.bar--
    }
    l.dirty=true
    selectSymbol(l,null);paintEditor()
  }
  $('addChord').onclick=()=>addSymbol(false)
  $('addBar').onclick=()=>addSymbol(true)
  $('addLine').onclick=addLine
  $('beat4').onclick=()=>{
    const {l,t}=picked,a=l.symbols,i=a.indexOf(t)
    if(!t||i<=0||a[i-1].bar){editorHint('Select the second chord in a measure for beat 4.');return}
    if(a[i-1]?.name==='/'&&a[i-2]?.name==='/')a.splice(i-2,2)
    else a.splice(i,0,{gap:2,name:'/'},{gap:2,name:'/'})
    t.gap=2;l.dirty=true
    paintEditor()
  }
  for(const id of ['buildMark','meterMark'])$(id).onclick=()=>{
    const {l,t}=picked,bar=picked.cue?.bar??barBounds(l,t).bar
    const text=id==='meterMark'?'2/4':'(BUILDING)'
    const old=l.cues.find(c=>c.bar===bar&&c.text===text)
    if(old){l.cues.splice(l.cues.indexOf(old),1);if(picked.cue===old)selectSymbol(l,null)}
    else l.cues.push({bar,text})
    l.dirty=true
    paintEditor()
    if(!old){const input=l.cues.at(-1).el;input.focus();input.select()}
  }
  $('partialBold').onmousedown=e=>e.preventDefault()
  $('partialBold').onclick=togglePartialBold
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
    for(const l of lines)l.bold=bold
    paintEditor()
  }
  for(const id of ['bold','italic','partName'])$(id).oninput=()=>paintEditor()
  $('edit').addEventListener('keydown',e=>{
    if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='b'){
      e.preventDefault()
      if(selectedLines.size)$('lineBold').click()
      else togglePartialBold()
    }
    if(e.key==='Enter'&&e.target.tagName==='INPUT'&&e.target!==$('partName'))e.preventDefault()
  })
}

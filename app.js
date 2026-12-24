const $=id=>document.getElementById(id)
const send=(op,options={})=>webkit.messageHandlers.master.postMessage({op,...options})
let song,preview=false,zoom=1,drag=null,undos=[],redos=[],testing=false,timer,editing
const trashIcon='<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18M9 6V3h6v3M5 6l1 14a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1l1-14M10 10v7m4-7v7"/></svg>'
const active=()=>song.custom?song.order:song.parts
function status(t){
  $('status').hidden=!t;$('status').textContent=t
  clearTimeout(timer)
  if(t)timer=setTimeout(()=>status(''),9000)
}
const loadingChart=$('loadingChart')
loadingChart.oncancel=e=>e.preventDefault()
async function showLoading(label){
  if(loadingChart.open)return
  $('loadingLabel').textContent=label+'…'
  loadingChart.showModal()
  if(!document.hidden)await new Promise(resolve=>requestAnimationFrame(()=>setTimeout(resolve,0)))
}
function fail(e){
  loadingChart.close()
  const text=e.message||String(e)
  status(text)
  if(testing)send('error',{text})
}
function option(parent,value,text=value){$(parent).add(new Option(text,value))}
for(let key of ['C','C#','Db','D','Eb','E','F','F#','Gb','G','Ab','A','Bb','B'])for(let k of ['from','key','newKey'])option(k,key)
const artist=$('artist')
const artistInput=$('artistInput')
function showArtist(){
  artistInput.hidden=true
  $('editArtist').hidden=false
  $('editArtist').textContent=song.artist?'Edit':'Add Artist'
  artist.hidden=!song.artist
  if(artist.textContent!==song.artist){
    artist.textContent=song.artist
    artist.setAttribute('aria-expanded','false')
  }
  artistOverflow()
}
$('editArtist').onclick=()=>{
  artist.hidden=$('editArtist').hidden=true
  artistInput.hidden=false
  artistInput.value=song.artist
  artistInput.focus();artistInput.select()
}
artistInput.onkeydown=e=>{
  if(e.key==='Escape')artistInput.value=song.artist
  if(e.key==='Escape'||e.key==='Enter'){e.preventDefault();artistInput.blur()}
}
artistInput.onblur=()=>{
  const value=cleanArtist(artistInput.value)
  if(value!==song.artist)change(()=>{song.artist=value;song.artistEdited=true})
  else showArtist()
}
function artistOverflow(){
  const expanded=artist.getAttribute('aria-expanded')==='true'
  artist.disabled=!expanded&&artist.scrollWidth<=artist.clientWidth
  artist.title=artist.disabled?'':expanded?'Collapse artist credit':'Show full artist credit'
}
artist.onclick=()=>{
  artist.setAttribute('aria-expanded',String(artist.getAttribute('aria-expanded')!=='true'))
  artistOverflow()
}
new ResizeObserver(artistOverflow).observe(artist)
function start(s,isSaved=false,pdf=null,bytes=null){
  if(!s||!Array.isArray(s.parts)||!Array.isArray(s.order)||![...s.parts,...s.order].every(p=>typeof p.name==='string'&&typeof p.body==='string')||![s.from,s.key].every(n=>/^[A-G][b#]?$/.test(n))||typeof s.title!=='string')throw Error('Invalid chart project.')
  s.unused??=[]
  if(!Array.isArray(s.unused)||!s.unused.every(r=>r&&['parts','order'].includes(r.k)&&Number.isInteger(r.i)&&typeof r.part?.name==='string'&&typeof r.part.body==='string'))throw Error('Invalid unused sections.')
  s.unused=uniqueUnused(s.unused)
  numberChart(s)
  document.body.classList.remove('empty')
  stopMetro();resetTaps()
  clearTimeout(autosave);autosave=null
  stored=isSaved;dirty=false;revision=0;pendingPDF=pdf
  if(originalView==='vocal'&&!vocal)send('stop')
  vocal=null;pendingVocal=null
  original=bytes;originalView=false;both=false;focusNote=null;jumpPage=null
  song=s;preview=false;undos=[];redos=[];zoom=1
  song.artist=cleanArtist(song.artist)
  song.id??=crypto.randomUUID()
  render();$('stage').scrollTop=0;document.querySelector('.arrange').scrollTop=0
  if(stored&&song.hasLead&&(!song.melody||(!song.artist&&!song.artistEdited)))send('readLead',{id:song.id})
}
let stored=false,dirty=false,autosave,writing,pendingPDF,revision=0
function saveLabel(){
  $('saved').textContent=writing?'Saving…':!stored?'Not saved':dirty?'Unsaved changes':pendingVocal?'Save for offline vocals':'Saved locally'
  $('save').disabled=!!writing||stored&&!dirty&&!pendingVocal
}
function edited(){
  dirty=true
  revision++
  if(stored&&!autosave)autosave=setTimeout(saveNow,30000)
  saveLabel()
}
async function saveNow(){
  if(!song)return false
  if(writing){
    if(!await writing)return false
    if(!dirty)return true
  }
  if(stored&&!dirty&&!pendingVocal)return true
  clearTimeout(autosave);autosave=null
  const at=revision,updated=Date.now(),harmony=pendingVocal
  writing=webkit.messageHandlers.storage.postMessage({song:{...song,updated},pdf:pendingPDF||'',vocal:harmony||''}).then(()=>{
    stored=true
    pendingPDF=null
    if(harmony){song.hasVocal=true;pendingVocal=null}
    song.updated=updated
    dirty=revision!==at
    if(dirty&&!autosave)autosave=setTimeout(saveNow,30000)
    return true
  }).catch(e=>{fail(e);return false}).finally(()=>{writing=null;saveLabel()})
  saveLabel()
  return writing
}
$('save').onclick=saveNow
document.addEventListener('keydown',e=>{
  if(!e.defaultPrevented&&!e.repeat&&!e.isComposing&&!e.metaKey&&!e.ctrlKey&&!e.altKey&&
    ['l','m','p','s'].includes(e.key.toLowerCase())&&song&&!drag&&
    !document.querySelector('dialog[open]')&&!e.target.isContentEditable&&!e.target.closest('input,textarea,select')){
    e.preventDefault()
    const key=e.key.toLowerCase()
    if(key==='p')return piano.click()
    if(originalView||!active().length)return
    if(key==='s')return promptSection()
    if(!quick)quickStart(active().length-1)
    quickMode(key==='m'?'chords':'lyrics')
    return
  }
  if(e.metaKey&&e.key.toLowerCase()==='s'&&song&&!document.querySelector('dialog[open]')){
    e.preventDefault()
    saveNow()
  }
})
async function canLeave(){
  if(writing&&!await writing)return false
  if(!dirty)return true
  if(stored)return saveNow()
  const dialog=$('unsaved')
  if(dialog.open)return false
  $('draftTitle').textContent=song.title||'Untitled chart'
  dialog.returnValue=''
  dialog.showModal()
  const choice=await new Promise(resolve=>dialog.onclose=()=>resolve(dialog.returnValue))
  if(choice==='save')return saveNow()
  return choice==='discard'
}
window.prepareToQuit=async()=>{
  if($('edit').open){status('Apply or cancel your section edits before quitting.');return false}
  return canLeave()
}
function record(){
  redos.length=0
  undos.push(clone(song))
  if(undos.length>35)undos.shift()
}
function change(f,focus){
  record();f();numberChart(song);edited();render()
  if(focus!==undefined)$(song.custom?'order':'parts').children[focus]?.scrollIntoView({block:'nearest'})
}
function visibleSection(part){
  return preview?acousticSection(part,chartKey(song,true)):part
}
function changeStyle(part,changes){
  if(preview)setAcousticEdit(part,chartKey(song,true),changes)
  else Object.assign(part,changes)
}
function render(){
  closeQuick()
  showArtist()
  if(!song.acoustic)preview=false
  for(let k of ['title','from','key','meter','bpm'])$(k).value=song[k]
  for(let k of ['acoustic','custom','showTones','showSus','showInversions','chorusSpace'])$(k).checked=song[k]??(k==='showSus'||k==='showInversions'||k==='chorusSpace')
  saveLabel()
  $('undo').disabled=!undos.length
  $('redo').disabled=!redos.length
  $('sourceKey').textContent=song.from
  updatePitch()
  $('capo').replaceChildren()
  for(let i=0;i<=11;i++)option('capo',i,'ACOUSTIC: '+chartKey(song,true,i)+' (Capo '+i+')')
  $('capo').value=song.capo
  $('export').textContent=song.acoustic?'Export Band/Acoustic':'Export Band'
  $('pairHint').hidden=!song.acoustic
  $('capo').hidden=!song.acoustic
  $('capo').style.display=song.acoustic?'block':'none'
  $('customPanel').hidden=!song.custom
  $('parts').classList.toggle('compact',song.custom)
  const area=document.querySelector('.arrange'),scroll=area.scrollTop
  for(let k of ['parts','order']){
    const box=$(k),source=k==='parts'&&song.custom
    box.replaceChildren()
    song[k].forEach((master,i)=>{
      const p=visibleSection(master)
      const row=document.createElement('div')
      row.className='entry'
      row.dataset.kind=sectionKind(p.name).replaceAll(' ','')
      row.draggable=false
      const grip=document.createElement('span');grip.className='grip';grip.textContent='⠿'
      const dot=document.createElement('span');dot.className='dot'
      row.append(grip,dot)
      function button(title,text,action,cls=''){
        const el=document.createElement('button')
        el.title=title;el.setAttribute('aria-label',title);el.textContent=text;el.className=cls;el.onclick=action
        row.append(el);return el
      }
      const edit=button('Edit '+p.name,p.name,()=>quick&&!source?quickStart(i):openEdit(k,i),'edit')
      if(!source)edit.title+=' · Drop in the middle to merge or at the edge to reorder'
      if(p.chordReview){
        edit.classList.add('chordReview')
        edit.title+=' · '+p.chordReview
        edit.setAttribute('aria-label',edit.title)
      }
      if(p.bold)edit.style.fontWeight='bold'
      if(source)button('Add '+p.name+' to order','+',()=>addCopy(i))
      else{
        button('Toggle bold '+p.name,'𝐁',()=>change(()=>changeStyle(master,{bold:!p.bold}),i),p.bold?'active':'')
        const squeeze=button('Squeeze '+p.name,'⇥⇤',()=>{
          const enable=squeeze.getAttribute('aria-pressed')!=='true'
          const kind=sectionKind(p.name)
          change(()=>{
            for(const section of [...song.parts,...song.order,...song.unused.map(u=>u.part)])
              if(sectionKind(visibleSection(section).name)===kind)changeStyle(section,{squeeze:enable})
            song.unused=uniqueUnused(song.unused)
          },i)
          if(enable&&box.children[i].querySelector('.squeeze').dataset.fit==='false')status('No matching phrase pairs fit across these sections.')
        },'squeeze')
        button('Duplicate '+p.name,'＋',()=>change(()=>song[k].splice(i+1,0,{...clone(master),page:false}),i+1))
      }
      button('Rename '+p.name,'✎',()=>{
        openEdit(k,i)
        $('partName').select()
      },'rename')
      const remove=button('Remove '+p.name+(k==='order'?' from order':''),'',()=>removeSection(k,i),'trash')
      remove.innerHTML=trashIcon
      row.dataset.index=i
      row.onpointerdown=e=>{
        if(e.target.closest('.grip,.edit'))startSectionDrag(e,row,k,i,source)
      }
      box.append(row)
    })
  }
  $('unusedPanel').hidden=!song.unused.length
  $('unused').replaceChildren()
  song.unused.forEach(({part},index)=>{
    const row=document.createElement('div')
    row.className='entry'
    row.dataset.kind=sectionKind(part.name).replaceAll(' ','')
    row.title='Drag '+part.name+' into the song'
    const grip=document.createElement('span')
    grip.className='grip';grip.textContent='⠿'
    const dot=document.createElement('span')
    dot.className='dot'
    const label=document.createElement('span')
    label.textContent=part.name
    if(part.bold)label.style.fontWeight='bold'
    row.append(grip,dot,label)
    row.onpointerdown=e=>startSectionDrag(e,row,'unused',index)
    $('unused').append(row)
  })
  area.scrollTop=scroll
  draw()
}
function removeSection(k,i){
  change(()=>{
    const [part]=song[k].splice(i,1)
    song.unused=uniqueUnused([{k,i,part},...song.unused])
  })
}
function move(k,i,j){if(i!==j)change(()=>song[k].splice(j,0,...song[k].splice(i,1)),j)}
function addCopy(i,j=song.order.length){change(()=>song.order.splice(j,0,{...clone(song.parts[i]),page:false}),j)}
function startSectionDrag(e,row,k,i,source=false,onPage=false){
  if(e.button||drag)return
  e.preventDefault()
  drag={k,i,x:e.clientX,y:e.clientY,source,row,onPage,area:onPage?$('stage'):document.querySelector('.arrange')}
  e.target.setPointerCapture(e.pointerId)
}
function mergePoint(d,row,index,rect){
  if(d.source||d.k==='unused'||d.i===index||d.x<rect.left||d.x>rect.right)return null
  if(Math.abs(d.y-rect.top-rect.height/2)>rect.height*.22)return null
  return {index,merge:row}
}
function pageDropPoint(d){
  const {area,x,y}=d
  const bounds=area.getBoundingClientRect()
  if(x<bounds.left||x>bounds.right||y<bounds.top||y>bounds.bottom)return null
  if(!active().length)return {index:0,top:bounds.top+24,left:bounds.left+16,width:bounds.width-32}
  const rows=[...$('paper').querySelectorAll('.hot')]
  let best=null,distance=Infinity
  for(const [i,row] of rows.entries()){
    const rect=row.getBoundingClientRect()
    if($('paper').classList.contains('pair')&&(x<rect.left-25||x>rect.right+25))continue
    const merge=mergePoint(d,row,Number(row.dataset.section),rect)
    if(merge)return merge
    for(const after of [false,true]){
      if(rows[i+(after?1:-1)]?.dataset.section===row.dataset.section)continue
      const top=after?rect.bottom:rect.top
      if(Math.abs(top-y)>=distance)continue
      distance=Math.abs(top-y)
      best={index:Number(row.dataset.section)+Number(after),top,left:rect.left,width:rect.width}
    }
  }
  if(best)best.top=Math.max(bounds.top+3,Math.min(bounds.bottom-3,best.top))
  return best
}
function dropPoint(d){
  if(d.onPage)return pageDropPoint(d)
  if(d.k==='unused'&&!originalView&&d.x>=$('stage').getBoundingClientRect().left)
    return pageDropPoint({...d,area:$('stage')})
  const area=document.querySelector('.arrange'),bounds=area.getBoundingClientRect()
  const box=$(song.custom?'order':'parts'),rect=box.getBoundingClientRect()
  const {x,y}=d
  if(x<rect.left-9||x>rect.right+9||y<Math.max(rect.top-9,bounds.top)||y>Math.min(rect.bottom+20,bounds.bottom))return null
  const rows=[...box.children]
  for(const [i,row] of rows.entries()){
    const merge=mergePoint(d,row,i,row.getBoundingClientRect())
    if(merge)return merge
  }
  let index=rows.findIndex(row=>{const r=row.getBoundingClientRect();return y<r.top+r.height/2})
  if(index<0)index=rows.length
  return {index,left:rect.left,width:rect.width,top:rows[index]?.getBoundingClientRect().top??rows.at(-1)?.getBoundingClientRect().bottom??rect.top+5}
}
function endDrag(){
  cancelAnimationFrame(drag?.frame)
  drag?.ghost?.remove()
  drag?.indicator?.remove()
  drag?.target?.classList.remove('mergeTarget')
  drag?.row.classList.remove('dragging')
  document.body.classList.remove('sorting')
  drag=null
}
function dragFrame(){
  if(!drag?.ghost)return
  const area=drag.k==='unused'&&!originalView&&drag.x>=$('stage').getBoundingClientRect().left?$('stage'):drag.area
  const bounds=area.getBoundingClientRect()
  if(drag.x>=bounds.left&&drag.x<=bounds.right){
    const dy=drag.y>bounds.bottom-32?drag.y-bounds.bottom+32:Math.min(0,drag.y-bounds.top-32)
    if(dy)area.scrollTop+=Math.max(-9,Math.min(9,dy/4))
  }
  const p=dropPoint(drag)
  if(drag.target!==p?.merge){
    drag.target?.classList.remove('mergeTarget')
    drag.target=p?.merge
    drag.target?.classList.add('mergeTarget')
    drag.ghost.textContent=drag.target?'Merge into '+visibleSection(active()[Math.min(drag.i,p.index)]).name:drag.label
  }
  drag.indicator.hidden=!p||!!p.merge
  if(p&&!p.merge)Object.assign(drag.indicator.style,{left:p.left+'px',top:(p.top-1)+'px',width:p.width+'px'})
  drag.frame=requestAnimationFrame(dragFrame)
}
window.addEventListener('pointercancel',endDrag)
window.addEventListener('blur',endDrag)
document.addEventListener('keydown',e=>{if(e.key==='Escape')endDrag()})
document.addEventListener('selectstart',e=>{if(drag||e.target.closest?.('.arrange'))e.preventDefault()})
document.onpointermove=e=>{
  if(!drag)return
  e.preventDefault()
  if(!drag.ghost){
    if(Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<5)return
    document.body.classList.add('sorting')
    getSelection()?.removeAllRanges()
    drag.row.classList.add('dragging')
    drag.ghost=document.createElement('div')
    drag.ghost.className='ghost'
    const item=song[drag.k][drag.i]
    drag.ghost.textContent=drag.label=(drag.source?'＋ ':'')+(drag.k==='unused'?item.part:item).name
    drag.indicator=document.createElement('div')
    drag.indicator.className='insertion'
    document.body.append(drag.ghost,drag.indicator)
    drag.frame=requestAnimationFrame(dragFrame)
  }
  drag.x=e.clientX;drag.y=e.clientY
  drag.ghost.style.left=drag.x+10+'px'
  drag.ghost.style.top=drag.y+6+'px'
}
document.onpointerup=e=>{
  if(!drag)return
  const {k,i,source,ghost,onPage}=drag
  const point=ghost&&dropPoint({...drag,x:e.clientX,y:e.clientY})
  endDrag()
  if(!ghost){
    if(onPage)quick?quickStart(i):openEdit(k,i)
    return
  }
  function stopClick(ev){ev.preventDefault();ev.stopImmediatePropagation()}
  document.addEventListener('click',stopClick,true)
  setTimeout(()=>document.removeEventListener('click',stopClick,true),0)
  if(!point)return
  const j=point.index
  if(point.merge){
    const list=song[k],to=j-Number(i<j)
    const merged=mergeSections(list[Math.min(i,j)],list[Math.max(i,j)])
    change(()=>{
      list.splice(i,1)
      list[to]=merged
    },to)
    if(onPage)$('paper').querySelector('.hot[data-section="'+to+'"]')?.scrollIntoView({block:'nearest'})
  }else if(k==='unused'){
    change(()=>{
      const [{part}]=song.unused.splice(i,1)
      active().splice(j,0,part)
    },j)
  }else if(source)addCopy(i,j)
  else{
    const to=j>i?j-1:j
    move(k,i,to)
    if(onPage&&to!==i)$('paper').querySelector('.hot[data-section="'+to+'"]')?.scrollIntoView({block:'nearest'})
  }
}
$('copyAll').onclick=()=>change(()=>song.order.push(...clone(song.parts)))
function restoreChange(from,to){
  if(!from.length)return
  resetTaps()
  const current=quick
  to.push(clone(song))
  song=from.pop()
  if(!song.acoustic)preview=false
  edited()
  render()
  if(current)quickStart(current.i,current.k)
}
$('undo').onclick=()=>restoreChange(undos,redos)
$('redo').onclick=()=>restoreChange(redos,undos)
let both=false
function pageControls(count,container){
  const pair=both&&count>1
  const stage=$('stage'),pager=$('pager')
  pager.replaceChildren()
  for(let i=0;i<count;i++){
    const button=document.createElement('button')
    button.textContent='Page '+(i+1)
    if(i>1&&!originalView)button.className='extra'
    button.onclick=()=>{
      if(originalView){
        jumpPage=i;both=false;focusNote=null;draw();return
      }
      if(both){both=false;draw()}
      const page=$('paper').querySelectorAll('.sheet')[i]
      if(page)stage.scrollTop+=page.getBoundingClientRect().top-stage.getBoundingClientRect().top-20
    }
    pager.append(button)
  }
  if(count>1){
    const button=document.createElement('button')
    button.textContent=count===2?'Both':'Side by side'
    button.className=pair?'active':''
    button.setAttribute('aria-pressed',String(pair))
    button.onclick=()=>{both=!pair;zoom=1;draw();stage.scrollTop=stage.scrollLeft=0}
    pager.append(button)
  }
  const scale=Math.max(.1,pair?Math.min((stage.clientWidth-62)/1224,(stage.clientHeight-50)/792):Math.min((stage.clientWidth-46)/612,1.4))*zoom
  container.classList.toggle('pair',pair)
  $('paper').style.width=(pair?1224*scale+16:612*scale)+'px'
  return scale
}
const divider=$('divider')
function resizeSidebar(x){
  document.body.style.setProperty('--sidebar',Math.min(innerWidth*.45,520,Math.max(284,x))+'px')
  draw()
}
divider.onpointerdown=e=>{if(!e.button)divider.setPointerCapture(e.pointerId)}
divider.onpointermove=e=>{if(divider.hasPointerCapture(e.pointerId))resizeSidebar(e.clientX)}
divider.ondblclick=()=>{document.body.style.removeProperty('--sidebar');draw()}
divider.onkeydown=e=>{
  if(['ArrowLeft','ArrowRight'].includes(e.key)){
    e.preventDefault()
    resizeSidebar(divider.offsetLeft+(e.key==='ArrowLeft'?-12:12))
  }
}
function pageSummary(chart){
  return (chart.acoustic?[false,true]:[false]).map(guitar=>{
    const pages=layout(chart,guitar,null,true)
    const name=guitar?'Acoustic':'Band'
    const count=pages.length+' page'+(pages.length===1?'':'s')
    return {fits:!pages.excess&&!pages.oversized.length,text:name+' · '+(pages.oversized.length?'Section too long':count)+(pages.mode?' ('+pages.mode+')':'')}
  })
}
function fitSuggestion(chart){
  if(chart.chorusSpace===false)return ''
  try{
    if(pageSummary({...chart,chorusSpace:false}).every(p=>p.fits))return 'Turn off “Give Choruses Extra Space” to fit within two pages.'
  }catch{}
  return ''
}
function draw(){
  if(!song)return
  if(!song.acoustic)preview=false
  $('quickToggle').disabled=!!originalView||!active().length
  $('original').hidden=!song.hasLead
  $('original').className=originalView===true?'active':''
  $('harmonies').hidden=!song.vocalPath&&!song.hasVocal
  $('harmonies').className=originalView==='vocal'?'active':''
  $('band').className=preview||originalView?'':'active'
  $('guitar').className=preview&&!originalView?'active':''
  $('guitar').hidden=!song.acoustic
  syncTempo()
  $('summary').textContent=preview?$('capo').selectedOptions[0]?.text:song.key+'  ·  '+song.meter
  $('note').textContent=song.note?.startsWith('Check bar lines and repeat order. ChordPro omits most')||song.note?.startsWith('Matched SongSelect lyric lines')||song.note?.startsWith('Section labels differ between the two sheets')?'':song.note||''
  const sheet=$('paper')
  sheet.replaceChildren();sheet.classList.remove('warning','pair')
  $('pager').replaceChildren()
  let pages,issue,warning=''
  const hasMusic=active().some(p=>p.body.trim())
  if(hasMusic)for(const guitar of song.acoustic?[preview,!preview]:[preview]){
    try{
      const result=layout(song,guitar,null,true)
      if(guitar===preview)pages=result
      if(result.oversized.length)warning+='Shorten '+result.oversized.join(', ')+' to fit on one page. '
      if(result.excess)warning+=(guitar?'Acoustic':'Band')+' has '+result.excess+' extra line'+(result.excess===1?'':'s')+' beyond page 2. '
    }catch(e){
      if(guitar===preview)issue=e
      warning+=(guitar?'Acoustic':'Band')+' · '+e.message+' '
    }
  }
  const visible=active().map(visibleSection),settings=squeezeKinds(visible)
  const sectionRows=$(song.custom?'order':'parts').children
  visible.forEach((p,i)=>{
    const toggle=sectionRows[i]?.querySelector('.squeeze')
    if(!toggle)return
    const fit=!!pages?.squeezed.includes(i),pressed=settings.get(sectionKind(p.name))??fit
    toggle.dataset.fit=String(fit)
    toggle.classList.toggle('active',pressed)
    toggle.setAttribute('aria-pressed',String(pressed))
    toggle.title=(pressed?'Restore original lines':'Squeeze phrase pairs')+' · All matching sections ('+sectionKind(p.name)+')'
  })
  $('overflow').hidden=!warning
  $('overflow').textContent=warning?warning+'Export blocked. '+(fitSuggestion(song)||'Shorten the chart or adjust page breaks.'):''
  $('export').disabled=$('word').disabled=!hasMusic||!!warning
  if(originalView){
    const harmony=originalView==='vocal'
    $('summary').textContent=harmony?'Vocal PDF':'Original PDF'
    $('count').textContent=''
    const source=harmony?vocal:original
    if(source)drawOriginal(sheet,source)
    else sheet.textContent=harmony?'Opening SongSelect vocal sheet…':'Opening lead sheet…'
    return
  }
  if(!hasMusic&&active().length){$('count').textContent='';sheet.textContent='';return}
  if(!active().length){
    sheet.textContent='Drag a section into Custom order to begin, or click Append all.'
    $('count').textContent='';return
  }
  try{
    if(issue)throw issue
    const scale=pageControls(pages.length,sheet)
    $('count').textContent=(pages.mode?pages.mode+' · ':'')+pages.length+' page'+(pages.length===1?'':'s')
    for(let rows of pages){
      const d=document.createElement('div')
      d.className=sheet.children.length>1||rows.height?'sheet extra':'sheet';d.style.height=(rows.height||792)*scale+'px'
      for(let {y,runs} of rows)for(let r of runs){
        const el=document.createElement('span')
        el.textContent=r.t
        Object.assign(el.style,{left:(72+r.x)*scale+'px',top:y*scale+'px',fontSize:r.z*scale+'px',fontStyle:r.i?'italic':'normal',fontWeight:r.b?'bold':'normal',textDecoration:r.u?'underline':'none'})
        d.append(el)
      }
      let labels=rows.filter(r=>r.section!=null)
      labels.forEach((r,i)=>{
        const el=document.createElement('div')
        el.className='hot';el.dataset.section=r.section;el.title=visible[r.section].name+' · Click to edit · Drop in the middle to merge or at the edge to reorder'
        el.style.top=(r.y-4)*scale+'px';el.style.height=((labels[i+1]?.y||rows.at(pages.length>1?-2:-1).y+19)-r.y)*scale+'px'
        el.onpointerdown=e=>startSectionDrag(e,el,song.custom?'order':'parts',r.section,false,true)
        d.append(el)
      })
      sheet.append(d)
    }
  }catch(e){
    $('export').disabled=$('word').disabled=true
    $('count').textContent='Review required'
    sheet.classList.add('warning')
    sheet.textContent=e.message
    if(testing)fail(e)
  }
}
const piano=$('piano'),keyboard=$('keyboard')
let pianoAudio,pianoSamples,previousNote
function loadPiano(){
  const decoder=new OfflineAudioContext(2,1,44100)
  const samples=JSON.parse($('pianoSamples').textContent)
  return Promise.all(samples.map(encoded=>{
    const bytes=Uint8Array.from(atob(encoded),c=>c.charCodeAt(0))
    return decoder.decodeAudioData(bytes.buffer)
  }))
}
function playNote(context,samples,midi){
  const index=Math.round((midi-48)/3)
  const note=context.createBufferSource(),gain=context.createGain()
  note.buffer=samples[index]
  note.playbackRate.value=2**((midi-48-3*index)/12)
  const now=context.currentTime
  if(previousNote){
    previousNote.gain.setTargetAtTime(0,now,0.018)
    previousNote.note.stop(now+0.12)
  }
  note.connect(gain).connect(context.destination)
  note.start(now)
  previousNote={note,gain:gain.gain}
  note.onended=()=>{if(previousNote?.note===note)previousNote=null}
}
async function pianoKey(midi,button,label){
  try{
    const context=pianoAudio??=new AudioContext()
    $('pianoNote').textContent=label
    button.classList.add('sounding')
    clearTimeout(button.release)
    button.release=setTimeout(()=>button.classList.remove('sounding'),260)
    if(context.state==='suspended')await context.resume()
    const samples=await pianoSamples
    if(context===pianoAudio&&samples)playNote(context,samples,midi)
  }catch{
    status('Could not play this note. Check your audio output.')
  }
}
function buildKeyboard(){
  let white=0
  for(let midi=48;midi<=72;midi++){
    const name=sharp[midi%12],octave=Math.floor(midi/12)-1
    const black=name.endsWith('#')
    const label=black?name[0]+'♯'+octave+' / '+sharp[midi%12+1]+'♭'+octave:name+octave
    const button=document.createElement('button')
    button.textContent=black?name[0]+'♯':name==='C'?label:name
    button.title=label
    button.setAttribute('aria-label',label)
    if(black){
      button.className='blackKey'
      button.style.left=white/15*100+'%'
    }else white++
    button.onpointerdown=e=>{if(e.button===0)pianoKey(midi,button,label)}
    button.onclick=e=>{if(!e.detail)pianoKey(midi,button,label)}
    $('pianoKeys').append(button)
  }
}
piano.onclick=()=>{
  if(!$('pianoKeys').childElementCount)buildKeyboard()
  keyboard.hidden=!keyboard.hidden
  piano.setAttribute('aria-expanded',String(!keyboard.hidden))
  if(keyboard.hidden){
    $('pianoNote').textContent=''
    if(pianoAudio)pianoAudio.close()
    pianoAudio=previousNote=null
  }else if(!pianoSamples){
    pianoSamples=loadPiano().catch(()=>{
      pianoSamples=null
      status('Could not load the piano recordings. Close and reopen the piano to retry.')
    })
  }
}
$('closePiano').onclick=()=>{piano.click();piano.focus()}
const tap=$('tapTempo'),metro=$('metronome')
let taps=[],tapReset,tapRecorded=false,audio,clockTimer,nextBeat,tempo
function resetTaps(){
  clearTimeout(tapReset)
  taps=[];tapRecorded=false
  tap.classList.remove('armed')
  tap.textContent='Tap Tempo'
}
function tapBeat(now){
  if(taps.length&&now-taps.at(-1)<120)return
  if(taps.length&&now-taps.at(-1)>3000)resetTaps()
  taps.push(now)
  if(taps.length>9)taps.shift()
  clearTimeout(tapReset)
  tapReset=setTimeout(resetTaps,3000)
  tap.classList.add('armed')
  tap.textContent='Tap · Space'
  if(taps.length<2)return
  const bpm=Math.round(60000*(taps.length-1)/(now-taps[0]))
  if(bpm===Number(song.bpm))return
  if(!tapRecorded){record();tapRecorded=true}
  $('bpm').value=bpm
  $('bpm').dispatchEvent(new Event('input'))
}
tap.onclick=()=>{
  tap.focus({preventScroll:true})
  tapBeat(performance.now())
}
tap.onkeydown=e=>{
  if(e.key==='Escape'){tap.blur();return}
  if(e.code!=='Space'||e.metaKey||e.ctrlKey||e.altKey)return
  e.preventDefault()
  if(!e.repeat)tapBeat(performance.now())
}
tap.onblur=resetTaps
function stopMetro(){
  clearInterval(clockTimer)
  if(audio)audio.close()
  audio=null
  metro.setAttribute('aria-pressed','false')
  metro.title='Start metronome'
}
function scheduleClicks(){
  const now=audio.currentTime
  if(nextBeat<now)nextBeat=now
  while(nextBeat<now+0.08){
    const tick=audio.createOscillator(),level=audio.createGain()
    tick.frequency.value=1150
    level.gain.setValueAtTime(0,nextBeat)
    level.gain.linearRampToValueAtTime(0.5,nextBeat+0.002)
    level.gain.exponentialRampToValueAtTime(0.0001,nextBeat+0.045)
    tick.connect(level).connect(audio.destination)
    tick.start(nextBeat);tick.stop(nextBeat+0.05)
    nextBeat+=60/tempo
  }
}
$('subdivision').onchange=e=>change(()=>{song.subdivision=e.target.checked})
function syncTempo(){
  const bpm=Number(song.bpm)
  const valid=bpm>=1&&bpm<=500
  const supported=subdivisionFactor(song.meter)>1
  $('subdivisionControl').hidden=!supported
  const subdivide=supported&&!!song.subdivision
  $('subdivision').checked=subdivide
  const rate=Number(chartTempo(song))
  $('tempoValue').textContent=valid?rate+(subdivide?' BPM click':' BPM'):'— BPM'
  metro.disabled=!valid
  if(!valid&&audio)stopMetro()
  if(audio&&tempo!==rate)nextBeat=audio.currentTime+Math.max(0,nextBeat-audio.currentTime)*tempo/rate
  tempo=rate
  if(!audio)metro.title=valid?'Start metronome':'Tap or enter a BPM first'
}
metro.onclick=async()=>{
  if(audio){stopMetro();return}
  try{
    const context=audio=new AudioContext()
    await context.resume()
    if(audio!==context)return
    metro.setAttribute('aria-pressed','true')
    metro.title='Stop metronome'
    nextBeat=context.currentTime
    scheduleClicks()
    clockTimer=setInterval(scheduleClicks,25)
  }catch{
    stopMetro()
    status('Could not start the metronome. Check your Mac’s audio output.')
  }
}
for(let k of ['title','meter','bpm']){
  let recorded=false
  $(k).onblur=()=>{recorded=false}
  $(k).oninput=e=>{
    if(!recorded&&!(k==='bpm'&&tapRecorded)){record();recorded=true}
    song[k]=e.target.value
    edited();draw()
    $('undo').disabled=false
    $('redo').disabled=true
  }
}
const recommendedCapo={Bb:3,Eb:3,Ab:1,Db:1,B:4,E:2,D:2,'F#':2,F:5}
function transposeTo(key,delta){
  if(!key||song.key===key)return
  change(()=>{
    song.pitchShift=delta==null?(pitch(key)-pitch(song.from)+18)%12-6:melodyShift()+delta
    song.key=key
    preview=false
    if(song.acoustic)song.capo=recommendedCapo[key]??song.capo
  })
}
$('key').oninput=$('key').onchange=()=>transposeTo($('key').value)
$('keyDown').onclick=()=>transposeTo(keys[(pitch(song.key)+11)%12],-1)
$('keyUp').onclick=()=>transposeTo(keys[(pitch(song.key)+1)%12],1)
$('sourceKey').onclick=()=>{
  $('from').value=song.from
  $('keyDialog').returnValue=''
  $('keyDialog').showModal()
}
$('keyDialog').onclose=()=>{
  if($('keyDialog').returnValue!=='correct'||$('from').value===song.from)return
  change(()=>{
    if(song.key===song.from)song.key=$('from').value
    delete song.pitchShift
    song.from=$('from').value
  })
}
$('capo').onchange=()=>change(()=>{song.capo=+$('capo').value;preview=true})
for(const k of ['acoustic','custom','showTones','showSus','showInversions','chorusSpace']){
  $(k).onchange=e=>change(()=>{
    song[k]=e.target.checked
    if(k==='acoustic'&&song.acoustic)song.capo=recommendedCapo[song.key]??song.capo
    if(k==='custom')document.querySelector('.arrange').scrollTop=0
  })
}
let originalView=false,original,chartScroll=0,vocal,pendingVocal
async function drawOriginal(sheet,bytes){
  const container=document.createElement('div')
  sheet.append(container)

  let doc
  try{
    doc=await pdfjsLib.getDocument({data:bytes.slice(),isEvalSupported:false,disableFontFace:true}).promise
    if(!container.isConnected)return
    if(doc.numPages>30)throw Error()
    const scale=pageControls(doc.numPages,container)
    for(let i=1;i<=doc.numPages&&container.isConnected;i++){
      const page=await doc.getPage(i)
      if(!container.isConnected)return
      const viewport=page.getViewport({scale:1224*scale/page.getViewport({scale:1}).width})
      if(viewport.height>10000)throw Error()
      const canvas=document.createElement('canvas')
      canvas.width=viewport.width;canvas.height=viewport.height
      canvas.className='sheet';canvas.style.width='100%'
      container.append(canvas)
      const ctx=canvas.getContext('2d')
      await page.render({intent:'print',canvasContext:ctx,viewport}).promise
      if(!container.isConnected)return
      const mark=focusNote?.page===i-1?focusNote:null
      if(mark){
        const x=mark.x*viewport.scale,y=mark.y*viewport.scale
        ctx.beginPath();ctx.arc(x,y,12*viewport.scale,0,2*Math.PI)
        ctx.fillStyle='rgba(255,204,0,.34)';ctx.fill()
        ctx.lineWidth=1.5*viewport.scale;ctx.strokeStyle='#cf5100';ctx.stroke()
      }
      if(jumpPage===i-1){
        const stage=$('stage'),rect=canvas.getBoundingClientRect(),bounds=stage.getBoundingClientRect()
        stage.scrollTop+=rect.top-bounds.top+(mark?mark.y*scale-stage.clientHeight/2:-20)
        stage.scrollLeft+=rect.left-bounds.left+(mark?mark.x*scale-stage.clientWidth/2:-18)
        jumpPage=null
      }
    }
  }catch{container.textContent='Could not display the original PDF.'}
  finally{await doc?.destroy()}
}
$('original').onclick=()=>{
  closeQuick()
  if(originalView===true)return
  if(originalView==='vocal'&&!vocal)send('stop')
  if(!originalView)chartScroll=$('stage').scrollTop
  originalView=true
  draw()
  $('stage').scrollTop=0
  if(!original)send('readLead',{id:song.id})
  if(!song.vocalPath&&!song.hasVocal&&/^\d+$/.test(song.ccli))send('checkVocal',{number:String(song.ccli)})
}
$('harmonies').onclick=()=>{
  closeQuick()
  if(originalView==='vocal')return
  if(!originalView)chartScroll=$('stage').scrollTop
  focusNote=jumpPage=null
  originalView='vocal'
  draw()
  $('stage').scrollTop=0
  if(!vocal){
    if(song.hasVocal)send('readVocal',{id:song.id})
    else send('openVocal',{path:song.vocalPath})
  }
}
function vocalError(text){
  if(originalView!=='vocal')return
  showChart(preview)
  status(text+' Click Harmonies to retry.')
}
function showChart(acoustic){
  if(originalView==='vocal'&&!vocal){send('stop');status('')}
  const scroll=originalView?chartScroll:$('stage').scrollTop
  jumpPage=null;focusNote=null;originalView=false;preview=acoustic;render()
  $('stage').scrollTop=scroll
}
$('band').onclick=()=>showChart(false)
$('guitar').onclick=()=>showChart(true)
$('minus').onclick=()=>{zoom=Math.max(.5,zoom-.1);draw()}
$('plus').onclick=()=>{zoom=Math.min(2,zoom+.1);draw()}
$('fit').onclick=()=>{zoom=1;draw()}
window.onresize=draw
setupEditor()
let quick=null
function closeQuick(){
  if(!quick)return
  if(quick.popup){
    $('editQuick').checked=false
    $('status').before($('quickPanel'))
    $('quickSection').hidden=false
    for(const l of draft)l.row.classList.remove('currentLine')
  }else $('insert').after($('score'))
  quick=null
  $('quickPanel').hidden=true
  $('quickToggle').checked=false
  $('quickMeasure').value=''
  $('quickMeasure').hidden=true
}
function quickStart(i=0,k=song.custom?'order':'parts'){
  if(!song[k][i])return
  closeQuick()
  $('quickToggle').checked=true
  $('quickSection').replaceChildren()
  song[k].forEach((part,j)=>option('quickSection',String(j),(song[k]===active()?'':'Source · ')+visibleSection(part).name))
  $('quickSection').value=String(i)
  $('quickPanel').hidden=false
  $('quickPanel').append($('score'))
  openEdit(k,i,true)
  quick={i,k,last:JSON.stringify(editedSection())}
  quickMode('ready')
}
function quickSync(){
  if(!quick||quick.popup||draft.some(l=>l.symbols.some(t=>!t.name)))return
  const changes=editedSection(),state=JSON.stringify(changes)
  if(quick.last===state)return
  const field=document.activeElement
  const typing=field.isContentEditable||field.matches('#score input')
  if(!typing||quick.field!==field)record()
  quick.field=typing?field:null
  quick.last=state
  const part=song[quick.k][quick.i]
  if(editing.key)setAcousticEdit(part,editing.key,changes)
  else{
    retainAcousticEdits(part,changes)
    Object.assign(part,changes)
  }
  edited()
  $('undo').disabled=false
  $('redo').disabled=true
  draw()
}
function quickDisplay(mode){
  const input=$('quickMeasure'),l=picked.l
  if(mode!=='chords')quick.cursor=null
  if(mode!=='chords'&&quick.replacing){
    quick.replacing=null
    input.value=''
  }
  input.hidden=mode!=='chords'
  quick.custom=!!(quick.replacing&&l.symbols[barBounds(l,quick.replacing).start]?.freeMeter)
  showCustom(input.hidden&&picked.t?!!l.symbols[barBounds(l,picked.t).start]?.freeMeter:quick.custom)
  $('quickCustom').hidden=input.hidden&&!picked.t
  $('quickChords').setAttribute('aria-pressed',String(mode==='chords'))
  $('quickLyrics').setAttribute('aria-pressed',String(mode==='lyrics'))
  for(const line of draft)line.row.classList.toggle('currentLine',line===l)
  $('quickInfo').textContent='Line '+(draft.indexOf(l)+1)+' · '+({
    chords:'Enter adds a measure · S new section · Esc exits',
    lyrics:'Enter next lyric · ↑ ↓ chord rows · Esc exits',
    ready:'M measures · L lyrics · S section · ↑ ↓ change lines'
  })[mode]
}
function quickMode(mode){
  quickDisplay(mode)
  const l=picked.l
  if(mode==='lyrics'){
    l.input.focus()
    getSelection().collapse(l.input,l.input.childNodes.length)
  }else if(mode==='chords')$('quickMeasure').focus()
  else $('score').focus({preventScroll:true})
  l.row.scrollIntoView({block:'nearest'})
}
function quickLine(step,mode){
  const i=draft.indexOf(picked.l)+step
  if(i<0)return
  if(!draft[i]){
    draft.push(makeLine())
    paintEditor()
  }
  selectSymbol(draft[i],null)
  quickMode(mode)
}
function moveBetweenRows(e){
  if(!['ArrowUp','ArrowDown'].includes(e.key)||e.shiftKey||e.altKey||e.metaKey||e.ctrlKey||e.isComposing)return false
  const input=$('quickMeasure'),lyrics=e.target.isContentEditable
  if(e.target!==input&&!lyrics&&!e.target.matches('input.symbol'))return false
  e.preventDefault()
  const step=Number(lyrics)-Number(e.key==='ArrowUp')
  const index=draft.indexOf(picked.l)+step
  if(index<0)return true
  if(e.target===input&&input.value.trim()){
    enterMeasure()
    if(input.value)return true
  }
  if(lyrics&&step===0){
    const line=draft[index],selection=getSelection()
    const caret=selection.rangeCount?selection.getRangeAt(0).cloneRange():null
    let x=line.input.getBoundingClientRect().left
    if(caret&&line.input.contains(caret.startContainer)){
      caret.collapse(true)
      caret.setStart(line.input,0)
      x=Array.from(caret.getClientRects()).at(-1)?.right||x
    }
    const starts=measureStarts(line)
    const first=starts.findLast(t=>{
      const bar=line.symbols[barBounds(line,t).start]
      return (bar?.el||t.el).getBoundingClientRect().left<=x+1
    })||starts[0]
    if(first){
      if(quick)pickMeasure(line,first,starts)
      else first.el.focus()
      return true
    }
  }
  if(e.target.matches('input.symbol'))e.target.blur()
  if(quick)quickLine(step,lyrics?'chords':'lyrics')
  else if(!lyrics)draft[index].input.focus()
  else{
    const creating=!draft[index]
    if(creating)draft.push(makeLine())
    const line=draft[index],first=line.symbols.find(t=>!t.bar&&t.name!=='/')
    selectSymbol(line,first)
    if(first)first.el.focus()
    else if(creating)addSymbol(true)
    else $('score').focus()
  }
  return true
}
function measureStarts(l){
  return l.symbols.filter((t,i)=>!t.bar&&(!i||l.symbols[i-1].bar))
}
function browseMeasure(e){
  if(!['ArrowLeft','ArrowRight'].includes(e.key)||e.shiftKey||e.metaKey||e.altKey||e.ctrlKey)return false
  const input=$('quickMeasure')
  if(e.target===input&&input.value&&(!quick.replacing||input.selectionStart!==0||input.selectionEnd!==input.value.length))return false
  e.preventDefault()
  const l=picked.l
  const starts=measureStarts(l)
  if(!starts.length)return true
  const step=e.key==='ArrowRight'?1:-1
  const current=starts.indexOf(quick.replacing||quick.cursor)
  const index=current>=0?current+step:step>0?0:starts.length-1
  const first=starts[index]
  if(!first)return true
  pickMeasure(l,first,starts)
  return true
}
function pickMeasure(l,first,starts){
  const input=$('quickMeasure'),index=starts.indexOf(first)
  const {start,end}=barBounds(l,first)
  quick.replacing=first
  selectSymbol(l,first)
  quickMode('chords')
  input.value=l.symbols.slice(start+1,end).map(t=>t.name).join(' ')
  input.select()
  $('quickInfo').textContent='Measure '+(index+1)+' of '+starts.length+' · Enter replaces · M inserts after · Esc cancels'
  return true
}
function enterMeasure(){
  const input=$('quickMeasure'),l=picked.l
  if(!input.value.trim())return
  const bar=quickBar(input.value)
  if(!bar){
    $('quickInfo').textContent='Enter one measure, such as Gsus / / G'
    return
  }
  const replacing=quick.replacing
  if(replacing&&!l.symbols.includes(replacing)){
    quickMode('ready')
    return
  }
  const target=replacing||picked.t
  const {start,end}=target?barBounds(l,target):{end:l.symbols.length}
  const at=replacing?start+1:end
  const entries=makeLine({chords:bar}).symbols
  if(!quick.custom){
    const error=replacing?measureError(l,replacing,entries.length-1,false):beatError(song.meter,entries.length-1)
    if(error){$('quickInfo').textContent=error;return}
  }
  for(const t of entries)if(!t.bar&&t.name!=='/')t.typed=true
  if(replacing){
    entries.shift()
    if(!!l.symbols[start]?.freeMeter===quick.custom&&entries.length===end-at&&entries.every((t,i)=>t.name===l.symbols[at+i].name)){
      quick.cursor=replacing
      quick.replacing=null
      input.value=''
      quickMode('chords')
      return
    }
    for(const [i,t] of entries.entries()){
      if(at+i>=end)break
      const prev=l.symbols[at+i]
      if(prev.name===t.name)entries[i]={...prev}
      else if(t.name!=='/'&&prev.name!=='/')entries[i]={...prev,name:t.name,original:null,typed:true}
    }
  }else entries[0].gap=at?6:0
  spaceBeats(replacing?entries:entries.slice(1),l.heavy)
  const result=[...l.symbols.slice(0,at),...entries,...l.symbols.slice(end)]
  const text=result.map(t=>' '.repeat(t.gap)+symbolText(t)).join('')
  if(width(text+' ',12,l.heavy)*editScale>l.max){
    $('quickInfo').textContent=replacing?'Measure too wide · Shorten it or press Esc':'Line full · Press ↓ to continue on the next line'
    return
  }
  const marker=replacing?l.symbols[start]:entries[0]
  if(marker)marker.freeMeter=quick.custom
  if(!replacing&&at<l.symbols.length){
    const inserted=l.symbols.slice(0,at).filter(t=>t.bar).length
    for(const cue of l.cues)if(cue.bar>=inserted)cue.bar++
  }
  quick.cursor=replacing?entries[0]:null
  quick.replacing=null
  l.symbols=result
  l.dirty=true
  input.value=''
  selectSymbol(l,entries.at(-1))
  paintEditor()
  quickMode('chords')
  quickSync()
}
$('quickToggle').onchange=()=> $('quickToggle').checked?quickStart():closeQuick()
$('quickSection').onchange=()=>quickStart(Number($('quickSection').value),quick.k)
$('quickChords').onclick=()=>quickMode('chords')
$('quickLyrics').onclick=()=>quickMode('lyrics')
$('quickMeasure').onkeydown=e=>{
  if(e.isComposing||moveBetweenRows(e)||browseMeasure(e))return
  if(e.metaKey||e.ctrlKey||e.altKey)return
  const {value,selectionStart,selectionEnd}=e.target
  const selected=selectionStart===0&&selectionEnd===value.length
  if(e.key.toLowerCase()==='m'&&selected&&quick.replacing){
    e.preventDefault()
    quick.cursor=quick.replacing
    quick.replacing=null
    e.target.value=''
    quickMode('chords')
    $('quickInfo').textContent='Enter inserts after the highlighted measure · Esc cancels'
    return
  }
  if(e.key.toLowerCase()==='s'){
    if(!selected&&validChordInput(value.slice(0,selectionStart)+e.key+value.slice(selectionEnd)))return
    e.preventDefault()
    if(e.repeat)return
    if(value.trim()&&!(selected&&quick.replacing)){
      enterMeasure()
      if(e.target.value)return
    }
    return promptSection()
  }
  if(e.key==='Enter'){e.preventDefault();if(!e.repeat)enterMeasure()}
  if(e.key==='Escape'){e.preventDefault();e.target.value='';quickMode('ready')}
}
$('score').addEventListener('keydown',moveBetweenRows)
$('score').addEventListener('keydown',e=>{
  if(!quick||e.isComposing||e.defaultPrevented||e.altKey||e.metaKey||e.ctrlKey)return
  if(e.key==='Escape'){
    e.preventDefault()
    quickMode('ready')
    return
  }
  if(e.target.isContentEditable)return
  if(e.target.tagName==='INPUT'&&(!e.target.matches('.symbol')||e.target.selectionStart!==0||e.target.selectionEnd!==e.target.value.length))return
  if(browseMeasure(e))return
  if(['m','l'].includes(e.key.toLowerCase())){
    e.preventDefault()
    quickMode(e.key.toLowerCase()==='m'?'chords':'lyrics')
  }else if(e.key==='ArrowDown'||e.key==='ArrowUp'){
    e.preventDefault()
    quickLine(e.key==='ArrowDown'?1:-1,'ready')
  }else{
    editorShortcut(e)
    if(e.defaultPrevented)quickSync()
  }
})
$('score').addEventListener('focusin',e=>{
  if(quick&&e.target!==$('score'))quickDisplay(e.target.isContentEditable?'lyrics':'ready')
})
for(const event of ['input','pointerup','click','focusout']){
  $('score').addEventListener(event,()=>{if(quick)queueMicrotask(quickSync)})
}
function openEdit(k,i,inline=false){
  if(!inline)closeQuick()
  const master=song[k][i],key=preview&&master?chartKey(song,true):null
  const p=master?visibleSection(master):{name:'New section',body:''}
  editing={k,i,key}
  $('inherit').hidden=!key||!master.acousticEdits?.[key]
  $('partName').value=p.name
  $('editKey').textContent=key?'Acoustic '+key+' only':(preview?'New section for both charts':'Band key '+song.key)
  for(let id of ['bold','italic','page'])$(id).checked=!!p[id]
  $('duplicate').hidden=$('delete').hidden=!song[k][i]
  startEditor(p)
  $('edit').returnValue=''
  if(inline)return
  $('edit').showModal()
  if(master)$('score').focus({preventScroll:true})
}
$('partName').onkeydown=e=>{
  if(e.key==='Enter'&&!e.isComposing){e.preventDefault();$('edit').close('ok')}
}
$('add').onclick=()=>openEdit('parts',song.parts.length)
$('split').onclick=$('quickSplit').onclick=promptSection
document.addEventListener('keydown',e=>{
  if(e.key.toLowerCase()!=='s'||e.defaultPrevented||e.isComposing||e.metaKey||e.ctrlKey||e.altKey)return
  if(!($('edit').open||quick)||document.querySelector('dialog[open]:not(#edit)'))return
  if(e.target.isContentEditable||e.target.closest('input,textarea,select')||!selectedChords().size)return
  e.preventDefault()
  if(!e.repeat)promptSection()
},true)
function promptSection(){
  const modal=$('edit').open
  const chords=(modal||quick)&&selectedChords().size
  const split=chords||((modal||quick)&&selectedLines.size>0&&selectedLines.size<draft.length)
  const dialog=$('splitDialog')
  const name=$('splitName')
  dialog.querySelector('[value=create]').textContent=chords?'Move chords to new section':'Create section'
  name.value=split&&!chords?'Chorus '+(song[editing.k].filter(p=>/^chorus\b/i.test(p.name)).length+1):''
  dialog.returnValue=''
  dialog.onclose=()=>{
    if(dialog.returnValue!=='create')return
    if(split&&quick&&!modal){
      closeQuick()
      $('edit').showModal()
    }
    if(split||modal)return $('edit').close(split?'split':'next')
    const k=quick?.k||(song.custom?'order':'parts')
    const at=quick?quick.i+1:song[k].length
    change(()=>song[k].splice(at,0,{name:name.value.trim(),body:''}),song[k]===active()?at:undefined)
    quickStart(at,k)
  }
  dialog.showModal()
  name.select()
}
$('cancelSplit').onclick=()=>$('splitDialog').close()
function finishQuickMeasure(){
  const input=$('quickMeasure')
  if(!quick?.popup||input.hidden||!input.value.trim())return true
  enterMeasure()
  if(!input.value)return true
  input.focus()
  return false
}
$('editQuick').onchange=e=>{
  if(!e.target.checked){
    if(!finishQuickMeasure()){e.target.checked=true;return}
    closeQuick()
    $('score').focus({preventScroll:true})
    return
  }
  quick={popup:true}
  $('quickSection').hidden=true
  $('score').before($('quickPanel'))
  $('quickPanel').hidden=false
  quickMode('ready')
}
$('edit').addEventListener('submit',e=>{
  if(e.submitter?.value==='ok'&&!finishQuickMeasure())e.preventDefault()
})
$('edit').onclose=()=>{
  if(quick?.popup)closeQuick()
  const {k,i,key}=editing,action=$('edit').returnValue
  if(action==='inherit')return change(()=>resetAcoustic(song[k][i],key),i)
  if(action==='ok'||action==='split'||action==='next'){
    let parts
    try{
      if(action==='split'&&key)throw Error('Switch to Band to split sections for both charts.')
      parts=action==='split'?splitSections($('splitName').value.trim()):[editedSection()]
      if(parts.some(p=>!p.body.trim()||!p.name))throw Error('Enter a section name and lyrics or chords.')
      if(draft.some(l=>l.symbols.some(t=>!t.name)))throw Error('Type a chord or choose Remove chord.')
      if(key){
        const master=clone(song[k][i])
        setAcousticEdit(master,key,parts[0])
        parts=[master]
      }else if(parts.length===1)retainAcousticEdits(song[k][i],parts[0])
      else splitAcousticEdits(song[k][i],parts)
      layout({...song,custom:false,parts},preview,null,true)
    }catch(e){
      editorHint(e.message);$('edit').returnValue='';$('edit').showModal();return
    }
    if(song[k][i]?.squeeze!=null)for(const part of parts)part.squeeze=song[k][i].squeeze
    if(parts.length===1&&song[k][i]?.route)parts[0].route=song[k][i].route
    const creating=action==='next'||action==='split'
    const offset=action==='next'?1:selectedChords().size?parts.length-1:Number(!selectedLines.has(draft[0]))
    if(action==='next')parts.push({name:$('splitName').value.trim(),body:''})
    const appendOrder=k==='parts'&&song.custom&&i===song.parts.length
    const target=appendOrder?'order':k
    const at=(appendOrder?song.order.length:i)+(creating?offset:0)
    change(()=>{
      if(appendOrder)song.order.push(...clone(parts))
      song[k].splice(i,1,...parts)
    },song[target]===active()?at:undefined)
    if(creating){
      quickStart(at,target)
      const last=draft.at(-1)
      selectSymbol(last,last.symbols.findLast(t=>!t.bar))
      quickMode('ready')
    }
  }else if(action==='duplicate')change(()=>song[k].splice(i+1,0,{...clone(song[k][i]),page:false}),i+1)
  else if(action==='delete')removeSection(k,i)
}
$('delete').onclick=()=>$('edit').close('delete')
$('duplicate').onclick=()=>$('edit').close('duplicate')
function chartFiles(word=false,format=$('format').value){
    if(!$('overflow').hidden)throw Error($('overflow').textContent)
    if(!song.title.trim()||!/^[1-9]\d?\/(?:1|2|4|8|16|32)$/.test(song.meter)||!$('bpm').checkValidity())throw Error('Check the title, meter and tempo.')
    const files=[]
    for(const acoustic of word?[preview]:song.acoustic?[false,true]:[false]){
      const pages=layout(song,acoustic)
      if(!word&&format!=='DOCX')files.push({acoustic,pages})
      if(word||format!=='PDF')files.push({acoustic,word:docx(pages),footer:pages.length>1?wordFooter():''})
    }
    const title=song.title.trim().replace(/\s+\([^()]+\)$/,'')||song.title
    return {title,files}
}
function exportFiles(word=false){
  try{
    send('export',{...chartFiles(word),open:word,id:song.id})
  }catch(e){fail(e)}
}
$('word').onclick=()=>exportFiles(true)
$('export').onclick=()=>exportFiles()
const shortcutGroups={
  'Main view':[
    ['⌘ N','New song'],['⌘ O','Open a chart'],['⌘ S','Save'],
    ['⌘ Z','Undo'],['⇧ ⌘ Z','Redo'],['P','Toggle piano'],['Space','Tap after clicking Tap Tempo']
  ],
  'Quick input':[
    ['S','Name a new section'],['M','Insert after the selected measure'],['Enter','Add or replace a measure'],
    ['←  →','Load a measure to edit'],['↑  ↓','Move between chords and lyrics'],['L','Start typing lyrics'],
    ['Enter','Advance to the next lyric line'],['Esc','Leave measure or lyric entry']
  ],
  'Section editor':[
    ...editorKeys.map(([,keys,label])=>[keys,label]),
    ['Enter','Confirm a new measure or split lyrics'],['Esc','Finish typing and use shortcuts']
  ],
  'With a selection':[
    ['Drag word ↑ / ↓','Move through this word up or from this word down'],
    ['Backspace / Delete','Remove selected chords'],
    ['Enter','Move a chord or note down a line'],
    ['Space','Nudge a chord right'],['⇧ Space','Nudge a chord left'],
    ['⇧ Click','Select a range'],['⌘ Click','Add or remove individual items'],
    ['⌘ B','Bold'],['⇧ ⌘ B','Bold only the selected beat'],['⌘ I','Italic'],['⌘ U','Underline']
  ]
}
for(const [title,rows] of Object.entries(shortcutGroups)){
  const group=document.createElement('div')
  const heading=document.createElement('h3')
  heading.textContent=title
  group.append(heading)
  for(const [keys,label] of rows){
    const row=document.createElement('div'),cap=document.createElement('kbd')
    cap.textContent=keys
    row.append(label,cap)
    group.append(row)
  }
  $('shortcutGroups').append(group)
}
$('shortcuts').onclick=()=>$('shortcutDialog').showModal()
$('markings').onclick=()=>send('markings')
$('homeAccounts').onclick=openAccounts
$('emptyPresenter').onclick=()=>openFolders(true)
$('emptyFolders').onclick=()=>openFolders()
$('emptyRecent').onclick=()=>openLibrary(true)
$('library').onclick=()=>openLibrary(false)
async function openLibrary(recent){
  $('songs').classList.toggle('recent',recent)
  $('libraryName').textContent=recent?'Recent Files':'Local library'
  await showLoading('Loading library')
  send('library')
}
$('chooseFolder').onclick=$('welcomeChoose').onclick=()=>send('chooseFolder')
$('skipFolder').onclick=()=>$('welcome').close()
$('welcome').onclose=()=>send('welcomed')
$('forgetFolder').onclick=()=>send('forgetFolder')
let savedSongs=[],sources=[]
function returnHome(){
  closeQuick()
  if(!keyboard.hidden)piano.click()
  send('closePlayer')
  clearTimeout(autosave);autosave=null
  stopMetro();resetTaps()
  if(originalView==='vocal'&&!vocal)send('stop')
  originalView=false;stored=dirty=false
  original=vocal=pendingPDF=pendingVocal=song=null
  undos=[];redos=[]
  $('paper').replaceChildren()
  $('overflow').hidden=true
  document.body.classList.add('empty')
  status('')
  $('emptyNew').focus()
}
function confirmDelete(entry){
  const dialog=$('deleteChart')
  $('deleteTitle').textContent=entry.title+' · '+entry.key
  $('deleteError').textContent=''
  $('confirmDelete').onclick=async()=>{
    dialog.querySelector('fieldset').disabled=true
    dialog.oncancel=e=>e.preventDefault()
    try{
      if(song?.id===entry.id&&!await saveNow())throw Error('Could not save your latest changes. Try again.')
      await webkit.messageHandlers.storage.postMessage({trash:entry.id})
      if(song?.id===entry.id)returnHome()
      savedSongs=savedSongs.filter(s=>s.id!==entry.id)
      showLibrary()
      dialog.close()
    }catch(e){$('deleteError').textContent=e.message||String(e)}
    finally{dialog.querySelector('fieldset').disabled=false;dialog.oncancel=null}
  }
  dialog.showModal()
}
function recentPreview(entry){
  const canvas=document.createElement('canvas')
  canvas.width=306;canvas.height=186
  const ctx=canvas.getContext('2d')
  ctx.scale(.6,.6)
  for(const {y,runs} of layout(entry)[0]){
    if(y>360)break
    for(const r of runs){
      ctx.font=(r.i?'italic ':'')+(r.b?'bold ':'')+r.z+'px Arial'
      ctx.fillText(r.t,21+r.x,y-50)
    }
  }
  return canvas
}
function showLibrary(){
  const recent=$('songs').classList.contains('recent')
  const q=$('filterSongs').value.toLowerCase().trim(),list=$('list')
  list.replaceChildren()
  function group(label,entries){
    const filtered=entries.filter(x=>x.title.toLowerCase().includes(q))
    if(!filtered.length)return
    const header=document.createElement('div')
    header.className='cap';header.textContent=label+' · '+filtered.length;list.append(header)
    for(const entry of filtered){
      const b=document.createElement('button'),detail=document.createElement('span')
      b.textContent=entry.title
      detail.className='tip'
      if(entry.path){
        detail.textContent=entry.path
        b.onclick=async()=>{
          $('songs').close()
          await showLoading('Loading '+entry.title)
          send('sourceFile',{index:entry.index,name:entry.path.split('/').at(-1)})
        }
      }else{
        detail.textContent=entry.key+'  ·  '+entry.meter+'  ·  '+new Date(entry.updated).toLocaleString()
        b.onclick=async()=>{
          $('songs').close()
          if(entry.id===song?.id||!await canLeave())return
          await showLoading('Loading '+entry.title)
          try{start(entry,true)}catch(e){fail(e)}finally{loadingChart.close()}
        }
      }
      b.append(detail)
      if(recent){
        try{b.prepend(recentPreview(entry))}catch{}
        list.append(b);continue
      }
      if(entry.path){list.append(b);continue}
      const row=document.createElement('div'),remove=document.createElement('button')
      row.className='flex'
      remove.className='trash'
      remove.title='Delete '+entry.title
      remove.setAttribute('aria-label',remove.title)
      remove.innerHTML=trashIcon
      remove.onclick=()=>confirmDelete(entry)
      row.append(b,remove);list.append(row)
    }
  }
  if(recent){
    group('Recently saved',savedSongs.slice(0,8))
    if(!list.children.length)list.textContent='No recently saved charts.'
    return
  }
  group('Saved charts',savedSongs)
  group('Charts folder',sources)
  if(!list.children.length)list.textContent=q?'No matching charts.':'Import a chart or choose a charts folder.'
}
$('filterSongs').oninput=showLibrary
async function fileCommand(action){
  if(action==='closeChart'&&!song)return
  const modal=document.querySelector('dialog[open]')
  if(modal){
    if(!['songs','welcome','finder'].includes(modal.id))return
    modal.close()
  }
  if(action==='closeChart'){
    const input=$('quickMeasure')
    if(quick&&!input.hidden&&input.value.trim()){
      enterMeasure()
      if(input.value){input.focus();return}
    }
    if(quick)quickSync()
    if(await canLeave())returnHome()
    return
  }
  if(action==='openChart')return send('openChart')
  const dialog=$('newDialog')
  dialog.querySelector('form').reset()
  dialog.returnValue=''
  dialog.showModal()
}
for(const id of ['newSong','emptyNew','libraryNew','welcomeNew'])$(id).onclick=()=>fileCommand('newSong')
$('cancelNew').onclick=()=>$('newDialog').close()
$('newDialog').onclose=async()=>{
  if($('newDialog').returnValue!=='create'||!await canLeave())return
  const key=$('newKey').value,fast=$('newQuick').checked
  start({...base($('newTitle').value.trim()),from:key,key,meter:$('newMeter').value,bpm:$('newBpm').value,
    parts:[{name:$('newSection').value.trim(),body:fast?'':'[| '+key+']'}]})
  edited()
  if(fast)return quickStart()
  openEdit('parts',0)
  draft[0].input.focus()
}
$('emptyImport').onclick=()=>$('source').click()
$('emptySearch').onclick=()=>$('find').click()
$('emptyLibrary').onclick=()=>$('library').click()
$('folder').onclick=()=>send('folder')
$('import').onclick=()=>$('source').click()
$('source').onchange=e=>{loadFiles([...e.target.files]);e.target.value=''}
document.ondragover=e=>{if(!drag){e.preventDefault();$('stage').classList.add('drop')}}
document.ondragleave=()=>$('stage').classList.remove('drop')
document.ondrop=e=>{e.preventDefault();$('stage').classList.remove('drop');if(e.dataTransfer.files.length)loadFiles([...e.dataTransfer.files])}
async function openCopy(s,leadBytes,leadSource){
  s.parts.forEach(p=>delete p.measures)
  s.id=crypto.randomUUID()
  delete s.updated
  if(leadBytes&&!leadSource){
    const reader=new FileReader()
    leadSource=await new Promise((resolve,reject)=>{
      reader.onload=()=>resolve(reader.result.split(',')[1])
      reader.onerror=()=>reject(Error('Could not read the original PDF.'))
      reader.readAsDataURL(new Blob([leadBytes]))
    })
  }
  status('')
  if(!await canLeave()){loadingChart.close();return}
  start(s,false,leadSource,leadBytes)
  loadingChart.close()
  if(testing){song.acoustic=true;song.capo=2;$('format').value='Both';render();exportFiles()}
}
async function loadFiles(files,optionalGuide=false,sources=[]){
  try{
    if(!files.length||files.length>2)throw Error('Select one chart or a matching lead and ChordPro pair.')
    await showLoading('Loading '+files[0].name)
    if(files.some(f=>/\.docx?$/i.test(f.name))){
      if(files.length!==1)throw Error('Open one Word chart at a time.')
      const file=files[0]
      if(file.size>16000000)throw Error('Choose a Word chart under 16 MB.')
      const reader=new FileReader()
      reader.onload=()=>send('wordFile',{name:file.name,bytes:reader.result.split(',')[1]})
      reader.onerror=()=>fail(Error('Couldn’t read the Word chart.'))
      reader.readAsDataURL(file);return
    }
    let leadBytes,leadSource,scoreError
    const parsed=await Promise.all(files.map(async(file,i)=>{
      if(file.size>16000000)throw Error('Choose a file smaller than 16 MB.')
      const bytes=new Uint8Array(await file.arrayBuffer())
      if(/\.pdf$/i.test(file.name)){
        try{
          const parsed=await readPDF(bytes.slice(),file.name)
          if(parsed.parts[0]?.measures){leadBytes=bytes;leadSource=sources[i]?.bytes}
          return parsed
        }catch(e){
          if(!optionalGuide||(!i&&!e.noScore))throw e
          if(!i){scoreError=e;leadBytes=bytes;leadSource=sources[i]?.bytes}
        }
      }
      else if(/\.chart$/i.test(file.name))return JSON.parse(new TextDecoder().decode(bytes))
      else return readText(new TextDecoder().decode(bytes),file.name)
    }))
    const songs=parsed.filter(Boolean)
    if(scoreError){
      if(!songs.length)throw scoreError
      songs[0].note=''
      for(const part of songs[0].parts)part.chordReview='Chords from the chord chart. Check the timing.'
    }
    if(songs[0].parts[0]?.measures&&songs.length===2)songs.reverse()
    let s=songs[0]
    if(songs.length===2){
      if(songs[1].parts[0]?.measures&&files.every(f=>/\.pdf$/i.test(f.name))){
        s=songs[1]
        if(!useLineGuide(s,songs[0])&&!optionalGuide)throw Error('Choose the lead and chord PDFs for the same arrangement.')
      }else if(!optionalGuide)s=combine(...songs)
    }
    s.hasLead=!!leadBytes
    delete s.hasVocal
    if(sources[0]?.vocalPath)s.vocalPath=sources[0].vocalPath
    await openCopy(s,leadBytes,leadSource)
  }catch(e){fail(e)}
}
const appearanceButtons=$('appearance').querySelectorAll('button')
for(const button of appearanceButtons)button.onclick=()=>send('appearance',{mode:button.dataset.mode})
window.receive=async(action,data)=>{
  if(action==='serviceType'){lastServiceType=data;return}
  if(action==='accounts')return openAccounts()
  if(action==='accountCCLI')return accountState('ccli',data)
  if($('accounts').open){
    if(action==='connected')return accountState('ccli',true)
    if(action==='checkingSession'||action==='catalogStatus')return $('ccliState').textContent=data
    if(action==='sessionError'){accountState('ccli',false,'Unable to verify');$('accountInfo').textContent=data;return}
  }
  if(action==='appearance'){
    document.documentElement.classList.toggle('dark',data!=='light')
    document.documentElement.classList.toggle('fullMoon',data==='full')
    for(const button of appearanceButtons)button.setAttribute('aria-pressed',String(button.dataset.mode===data))
    return
  }
  if(action==="transport")return updateTransport(data)
  try{
    if(action==='vocalAvailable'&&String(song?.ccli)===data.id){
      song.vocalPath=data.path
      $('harmonies').hidden=false
      return
    }
    if(action==='vocalPDF'){
      if(!song||(data.id?data.id!==song.id:data.path!==song.vocalPath))return
      if(!data.bytes)return vocalError('The saved vocal sheet is unavailable.')
      vocal=Uint8Array.from(atob(data.bytes),c=>c.charCodeAt(0))
      if(!data.id)pendingVocal=data.bytes
      saveLabel()
      if(originalView==='vocal'){status('');draw()}
      return
    }
    if(action==='vocalError')return vocalError(data)
    if(action==='original'){
      if(data.id!==song?.id)return
      if(!data.bytes){if(originalView===true)showChart(preview);return status('Original PDF unavailable.')}
      original=Uint8Array.from(atob(data.bytes),c=>c.charCodeAt(0))
      if(originalView)draw()
      if(!song.melody||(!song.artist&&!song.artistEdited)){
        const project=song
        readPDF(original.slice(),'Original-lead-'+song.from+'.pdf').then(parsed=>{
          if(song!==project)return
          if(!song.artist&&!song.artistEdited&&parsed.artist&&artistInput.hidden){
            song.artist=parsed.artist
            showArtist()
          }
          if(song.melody)return
          song.melody=parsed.melody||[]
          for(const p of song.parts){
            const source=parsed.parts.find(item=>item.name===p.name)
            if(source?.route)p.route={...source.route,...p.route}
          }
          updatePitch()
        }).catch(()=>{if(song===project&&!song.melody)status('Could not estimate the melody. Set the highest note manually.')})
      }
      return
    }
    if(action==='presenter')return openFolders(true)
    if(action==='folders')return openFolders()
    if(['newSong','openChart','closeChart'].includes(action))return fileCommand(action)
    if(action==='welcome')return $('welcome').showModal()
    if(action==='folderChosen'){
      if($('welcome').open)$('welcome').close()
      return send('library')
    }
    if(action==='wordRows')return await openCopy(homeChart(data.rows,data.name))
    if(action==='sources'){
      $('folderBar').hidden=!data.folder
      $('homePath').title=data.folder
      $('homePath').textContent=data.folder+(data.unavailable?' · Check folder access':data.names.length?'':' · No charts found')
      $('chooseFolder').textContent=data.folder?'Change folder…':'Choose charts folder…'
      sources=data.names.map((path,index)=>({index,path,title:path.split('/').at(-1).replace(/\.[^.]+$/,'')}))
        .sort((a,b)=>a.title.localeCompare(b.title,undefined,{numeric:true}))
      showLibrary();return
    }
    if(action==='matches')return showMatches(data)
    if(action==='checkingSession'&&!finder.open)return status(data)
    if(action==='checkingSession')return lockSearch(data)
    if(action==='sessionError'&&!finder.open)return vocalError(data)
    if(action==='sessionError'){
      lockSearch(data)
      $('signIn').hidden=false
      $('signIn').textContent='Retry sign-in'
      return
    }
    if(action==='catalogStatus'){
      if(finder.open)message(data)
      else if(data)status(data)
      return
    }
    if(action==='connected'&&finder.open){
      $('query').disabled=$('submitSearch').disabled=$('matches').inert=false
      $('signIn').hidden=true
      message('Signed in to CCLI. Search by song title or CCLI number.')
      $('query').focus()
      $('query').select()
    }
    if(action==='test')testing=true
    if(action==='error')fail(data)
    if(action==='done'){
      if(!data.word&&song?.id===data.id&&!await saveNow())return
      status('Saved in Exports · '+data.files.join('  ·  '))
      if(testing)send('verified')
    }
    if(action==='incoming'){
      if(finder.open)finder.close()
      await showLoading('Loading '+(data[0]?.name||'chart'))
      return loadFiles(data.map(f=>new File([Uint8Array.from(atob(f.bytes),c=>c.charCodeAt(0))],f.name)),data.length===2&&!testing,data)
    }
    if(action==='ready'||action==='library'){
      loadingChart.close()
      data.sort((a,b)=>b.updated-a.updated)
      if(action==='library'){
        savedSongs=data;sources=[]
        $('filterSongs').value='';$('folderBar').hidden=true
        showLibrary()
        if(!$('songs').open)$('songs').showModal()
      }
    }
  }catch(e){fail(e)}
}
window.addEventListener('DOMContentLoaded',()=>send('ready'))
const finder=$('finder')
function message(text){
  $('searchStatus').textContent=text
}
function lockSearch(text){
  $('query').disabled=$('submitSearch').disabled=$('matches').inert=true
  $('signIn').hidden=true
  message(text)
}
function checkSession(){
  lockSearch('Checking your CCLI session before search…')
  send('signin')
}
function findSongs(){
  if($('query').disabled)return
  const query=$('query').value.trim()
  if(!query)return
  $('matches').replaceChildren()
  message('Searching SongSelect…')
  send('search',{query})
}
$('find').onclick=()=>{
  if(originalView==='vocal'&&!vocal)showChart(preview)
  $('matches').replaceChildren()
  checkSession()
  finder.showModal()
}
$('searchForm').onsubmit=e=>{e.preventDefault();findSongs()}
$('signIn').onclick=checkSession
$('cancelSearch').onclick=()=>finder.close()
finder.onclose=()=>send('stop')
$('play').onclick=()=>send('listen',{query:[song.title,song.artist].filter(Boolean).join(' ')})
function showMatches(data){
  $('matches').replaceChildren()
  $('signIn').textContent='Sign in to CCLI'
  $('signIn').hidden=data.signedIn
  message(data.results.length?'Select a song to download and open its chart.':'No matching charts. Try a title or CCLI number.')
  data.results.forEach((r,index)=>{
    const b=document.createElement('button')
    const label=document.createElement('div'),detail=document.createElement('small'),type=document.createElement('span')
    label.textContent=r.title
    detail.textContent=[r.detail,'CCLI '+r.id].filter(Boolean).join('  ·  ')
    label.append(detail)
    type.textContent=r.type==='lead'?'Lead sheet':'Chord chart'
    b.append(label,type)
    b.onclick=()=>{
      message('Opening '+r.title+'…')
      send('choose',{index,id:r.id})
    }
    $('matches').append(b)
  })
}

let proposed,focusNote=null,jumpPage=null
$('suggest').onclick=()=>{
  const {order,reasons}=suggestedOrder(song.parts)
  proposed=numberSections(clone(order))
  const seen=new Set()
  $('route').replaceChildren()
  for(const [i,p] of order.entries()){
    const item=document.createElement('li')
    item.textContent=proposed[i].name
    if(seen.has(p))item.textContent+=' · repeat'
    if(reasons[i]){
      item.className='return'
      const reason=document.createElement('small')
      reason.textContent=reasons[i]
      item.append(reason)
    }
    seen.add(p)
    $('route').append(item)
  }
  const added=order.length-seen.size
  $('orderReason').textContent=added?seen.size+' sections + '+added+' suggested repeat'+(added===1?'':'s'):
    reasons.some(Boolean)?'Highlighted verses follow the turnarounds.':'Same order as Song sections.'
  const proposal={...song,custom:true,order:proposed}
  const fit=$('orderFit')
  try{
    const summary=pageSummary(proposal)
    const over=summary.some(p=>!p.fits)
    fit.classList.toggle('over',over)
    fit.textContent=summary.map(p=>p.text).join('   /   ')
    if(over)fit.append(document.createElement('br'),fitSuggestion(proposal)||'Shorten the arrangement before exporting.')
  }catch(e){
    fit.classList.add('over')
    fit.textContent=e.message
  }
  $('applyOrder').textContent=song.order.length?'Replace custom order':'Use as custom order'
  $('applyOrder').disabled=!order.length
  $('orderDialog').returnValue=''
  $('orderDialog').showModal()
}
$('orderDialog').onclose=()=>{
  if($('orderDialog').returnValue!=='apply')return
  change(()=>{song.order=clone(proposed);song.custom=true},0)
  showChart(preview)
}
function pitchName(midi,key){
  const names=/^(Db|Eb|F|Ab|Bb|Gb)$/.test(key)?keys:sharp
  return names[(midi%12+12)%12]+(Math.floor(midi/12)-1)
}
function melodyShift(){
  return song.pitchShift??((pitch(song.key)-pitch(song.from)+18)%12-6)
}
function tenorHigh(){
  const written=song.melody?.[0]?.midi
  return written==null?null:written-12
}
function chosenNote(){
  const midi=song.highOverride??tenorHigh()
  return song.melody?.find(n=>n.midi===midi+12)
}
function updatePitch(){
  const midi=song.highOverride??tenorHigh()
  $('high').textContent=midi==null?'Set…':(song.highOverride==null?'≈ ':'')+pitchName(midi+melodyShift(),song.key)+' ▾'
  $('high').title=midi==null?'Set highest note':'Original '+pitchName(midi,song.from)+' · Click to correct'
  $('viewHigh').hidden=!song.hasLead||!chosenNote()
}
$('high').onclick=()=>{
  $('pitchKey').textContent=song.from
  const list=$('pitchValue'),detected=tenorHigh()
  list.replaceChildren()
  $('autoHigh').textContent=detected==null?'Clear':'Automatic · '+pitchName(detected,song.from)
  for(let i=96;i>=36;i--){
    const a=pitchName(i,'C'),b=pitchName(i,'F').replace('F#','Gb')
    option('pitchValue',i,a===b?a:a+' / '+b)
  }
  list.value=song.highOverride??detected??60
  $('pitchDialog').returnValue=''
  $('pitchDialog').showModal()
  list.focus()
  list.scrollTop=(list.selectedIndex+.5)*list.scrollHeight/list.length-list.clientHeight/2
}
$('pitchDialog').onclose=()=>{
  const action=$('pitchDialog').returnValue
  if(action!=='apply'&&action!=='auto')return
  const chosen=Number($('pitchValue').value)
  const override=action==='auto'||chosen===tenorHigh()?undefined:chosen
  if(song.highOverride===override)return
  focusNote=null
  change(()=>{song.highOverride=override})
}
$('viewHigh').onclick=()=>{
  focusNote=chosenNote()
  if(!focusNote)return
  both=false
  jumpPage=focusNote.page
  if(originalView===true)draw()
  else $('original').click()
}

function setupTransport(){
  const host=$('transport'),root=host.attachShadow({mode:'open'})
  root.append($('transportUI').content.cloneNode(true))
  const el=id=>root.getElementById(id)
  const clock=t=>Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0')
  const control=(command,value=0)=>send('transport',{command,value})
  const seek=el('seek'),volume=el('volume'),speed=el('speed')
  let state,dragging,rates='',seekId=0,waitingUntil=0
  function offset(){
    if(!host.hidden)send('transport',{offset:innerHeight-host.getBoundingClientRect().top+6})
  }
  new ResizeObserver(offset).observe(document.querySelector('.bottom'))
  for(const id of ['play','repeat','loop'])el(id).onclick=()=>control(id)
  speed.onchange=()=>control('speed',+speed.value)
  volume.oninput=()=>control('volume',+volume.value)
  seek.oninput=()=>{dragging='seek';el('current').textContent=clock(+seek.value)}
  seek.onchange=()=>{
    dragging=null
    waitingUntil=performance.now()+3000
    control('seek',{time:+seek.value,id:++seekId})
  }
  seek.onpointercancel=()=>{dragging=null}
  function showRange(a,b){
    el('a').style.left=el('segment').style.left=100*a/state.duration+'%'
    el('b').style.left=100*b/state.duration+'%'
    el('segment').style.right=100*(1-b/state.duration)+'%'
    el('start').textContent=clock(a)
    el('end').textContent=clock(b)
  }
  for(const id of ['a','b']){
    const handle=el(id)
    let x,t
    const position=()=>id==='a'?state.left:state.right
    handle.onpointerdown=e=>{
      handle.setPointerCapture(e.pointerId)
      dragging=id;x=e.clientX;t=position()
    }
    handle.onpointermove=e=>{
      if(dragging!==id)return
      const target=t+(e.clientX-x)*state.duration/el('track').clientWidth
      const a=id==='a'?Math.max(0,Math.min(state.right-1,target)):state.left
      const b=id==='b'?Math.min(state.duration,Math.max(state.left+1,target)):state.right
      showRange(a,b)
      control(id,id==='a'?a:b)
    }
    handle.onlostpointercapture=()=>{dragging=null}
    handle.onkeydown=e=>{
      if(!['ArrowLeft','ArrowRight'].includes(e.key))return
      e.preventDefault()
      control(id,position()+(e.key==='ArrowLeft'?-1:1)*(e.shiftKey?5:1))
    }
  }
  return data=>{
    if(!data){host.hidden=true;dragging=null;waitingUntil=0;return}
    if(data.seekId!==seekId&&performance.now()<waitingUntil)return
    waitingUntil=0
    state=data
    if(host.hidden){host.hidden=false;offset()}
    const {duration,time,mode,playing,available}=state
    el('play').disabled=volume.disabled=!available
    el('play').setAttribute('aria-label',playing?'Pause':'Play')
    for(const id of ['repeat','loop']){
      el(id).setAttribute('aria-pressed',String(mode===id))
      el(id).disabled=!duration
    }
    seek.disabled=!duration
    seek.max=duration||1
    if(dragging!=='seek'){seek.value=time;el('current').textContent=clock(time)}
    el('total').textContent=clock(duration)
    if(!volume.matches(':active'))volume.value=state.volume
    if(rates!==state.rates.join()){
      rates=state.rates.join()
      speed.replaceChildren(...state.rates.map(r=>new Option(r+'×',r)))
    }
    speed.disabled=state.rates.length<2
    speed.value=state.speed
    el('loopRow').hidden=mode!=='loop'
    el('notice').hidden=mode==='loop'
    el('notice').textContent=state.notice
    if(mode==='loop'&&!dragging)showRange(state.left,state.right)
  }
}
const updateTransport=setupTransport()

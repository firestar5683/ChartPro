function folderItems(items,files,pro=false){
  return items.slice().sort((a,b)=>a.attributes.sequence-b.attributes.sequence).map(item=>{
    const a=item.attributes,ref=name=>item.relationships[name]?.data?.id
    const owners={Item:item.id,Key:ref('key'),Arrangement:ref('arrangement'),Song:ref('song'),Media:ref('media')}
    const options=files.filter(f=>{
      const target=f.relationships.attachable?.data
      return target?.id&&target.id===owners[target.type]&&!f.attributes.deleted_at&&
        (pro&&/\.docx$/i.test(f.attributes.filename)||/\.pdf$/i.test(f.attributes.filename)||f.attributes.filetype==='pdf')
    }).sort((a,b)=>String(b.attributes.updated_at).localeCompare(String(a.attributes.updated_at)))
    const acoustic=f=>/\bacoustic\b|\bcapo\b/i.test(f.attributes.filename)
    const band=options.filter(f=>!acoustic(f))
    const best=band.find(f=>/\bband\b/i.test(f.attributes.filename))||
      band.find(f=>/\bhymn\b/i.test(f.attributes.filename))||
      band.find(f=>!/\b(vocal|lead sheet|piano|choir|bass|drums|strings|lyrics)\b/i.test(f.attributes.filename))
    const title=a.title||'Untitled',header=a.item_type==='header'
    if(pro){
      const word=band.filter(f=>/\.docx$/i.test(f.attributes.filename))
      return {title,header,options,include:false,band:word.find(f=>/\bband\b/i.test(f.attributes.filename))||word[0]||best||band[0]}
    }
    const include=!header&&!!(a.key_name||/responsive reading/i.test(title)||best&&/\b(band|hymn)\b/i.test(best.attributes.filename))
    return {title,header,key:a.key_name||'',duration:a.length||0,pre:a.service_position==='pre',
      description:a.description||'',options,include,band:best,acoustic:options.find(acoustic)}
  })
}
function acousticPDF(row){
  return row.overrideAcoustic?row.chosenAcoustic:row.acoustic||row.band
}
function folderSpreads(pieces){
  const pages=[]
  for(let i=0;i<pieces.length;i++){
    const piece=pieces[i]
    if(piece.length===2)pages.push(...piece)
    else if(piece.length!==1)throw Error('Each piece needs one or two pages.')
    else if(pieces[i+1]?.length===1)pages.push(piece[0],pieces[++i][0])
    else pages.push(null,piece[0])
  }
  return pages
}
async function folderCover(doc,plan,acoustic){
  const page=doc.addPage([612,792])
  const regular=await doc.embedFont('Helvetica'),bold=await doc.embedFont('Helvetica-Bold')
  const clean=s=>String(s||'').replace(/♭/g,'b').replace(/♯/g,'#').replace(/\s+/g,' ').trim()
    .replace(/[^\x20-\x7e]/gu,c=>{try{regular.encodeText(c);return c}catch{return '?' }})
  const ink=PDFLib.grayscale
  function text(value,x,y,size=10,font=regular,shade=0,max=510){
    const s=clean(value)
    page.drawText(s,{x,y:792-y,size:Math.min(size,max/(font.widthOfTextAtSize(s,1)||1)),font,color:ink(shade)})
  }
  const line=y=>page.drawLine({start:{x:53,y:792-y},end:{x:565,y:792-y},thickness:0.6,color:ink(.67)})
  text(plan.name,54,59,20,bold,0,acoustic?285:505)
  if(acoustic)text('(ACOUSTIC)',353,60,34,bold,0,212)
  text([plan.date,plan.title].filter(Boolean).join('   ·   '),54,79,11,regular,.26)
  const times=plan.times.slice(0,3)
  const clock=(start,seconds)=>new Date(Date.parse(start)+1000*seconds).toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit'}).replace(/ [AP]M/,'')
  const tx=54+times.length*45
  times.forEach((t,i)=>text(clock(t,0),54+i*45,108,9,bold))
  text('MIN',tx,108,9,bold);text('SERVICE ORDER',tx+42,108,9,bold)
  line(116)
  let seconds=-plan.rows.reduce((sum,r)=>sum+(r.pre?r.duration:0),0)
  const rows=plan.rows.map(r=>{
    const extra=[]
    for(const word of clean(r.description).split(' ').filter(Boolean)){
      const next=(extra.at(-1)||'')+' '+word
      if(extra.length&&regular.widthOfTextAtSize(next,9)<510-tx)extra[extra.length-1]=next
      else extra.push(word)
    }
    return {r,extra}
  })
  const total=rows.reduce((h,{r,extra})=>h+(r.header?24:20)+extra.length*12,0)
  const scale=Math.min(1,625/total)
  if(scale<.68)throw Error('The service order is too long for a readable single cover page.')
  let y=117
  for(const {r,extra} of rows){
    const height=(r.header?24:20)*scale
    if(r.header){
      page.drawRectangle({x:53,y:792-y-height,width:512,height:height-3,color:ink(.93)})
      text(r.title.toUpperCase(),58,y+height*.74,10,bold)
    }else{
      const at=y+height*.7
      times.forEach((t,i)=>text(clock(t,seconds),54+i*45,at,10))
      text(Math.floor(r.duration/60)+':'+String(r.duration%60).padStart(2,'0'),tx,at,10,regular,.3)
      text(r.title,tx+42,at,10,r.include?bold:regular,0,518-tx)
      seconds+=r.duration
    }
    y+=height
    for(const s of extra){text(s,tx+42,y+6*scale,9,regular,.3,510-tx);y+=12*scale}
  }
}
function folderGroups(plans){
  const groups=plans.map(plan=>({name:plan.name+' '+plan.date,services:[plan],acoustic:false}))
  const services=plans.filter(plan=>plan.also)
  if(services.length){
    const dates=[...new Set(services.map(p=>p.date))].join(' + ')
    groups.push({name:'Acoustic Versions '+dates,services,acoustic:true})
  }
  return groups
}
async function buildFolders(plans,download,progress=()=>{}){
  const cache=new Map(),outputs=[]
  for(const {name,services,acoustic} of folderGroups(plans)){
    const doc=await PDFLib.PDFDocument.create()
    for(const plan of services){
      if(doc.getPageCount())doc.addPage([612,792])
      const pieces=[]
      for(const row of plan.rows.filter(r=>r.include)){
        const file=acoustic?acousticPDF(row):row.band
        if(!file)throw Error('Choose a PDF or skip “'+row.title+'”.')
        progress('Preparing '+row.title+'…')
        if(!cache.has(file.id)){
          try{
            const src=await PDFLib.PDFDocument.load(await download(plan,file))
            if(src.getPageCount()<1||src.getPageCount()>2)throw Error('Choose a one- or two-page PDF.')
            cache.set(file.id,src)
          }catch(e){throw Error(row.title+' — '+e.message)}
        }
        const source=cache.get(file.id)
        pieces.push(source.getPageIndices().map(index=>({index,source})))
      }
      const pages=folderSpreads(pieces)
      await folderCover(doc,plan,acoustic)
      for(const p of pages){
        if(!p){doc.addPage([612,792]);continue}
        if(!p.index){
          const copies=await doc.copyPages(p.source,p.source.getPageIndices())
          for(const page of copies)doc.addPage(page)
        }
      }
    }
    outputs.push({name,doc})
  }
  return outputs
}

const planCall=m=>webkit.messageHandlers.planning.postMessage(m)
const restoreHint='macOS needs permission to use your saved Planning Center sign-in. Choose Always Allow to remember this version of ChartPro.'
let lastServiceType=''
async function openFolders(pro=false){
  const dialog=$('folders'),body=$('folderPlans'),build=$('printFolders'),info=$('folderInfo')
  if(dialog.open)return
  dialog.querySelector('.cap').textContent=pro?'Build Presentation':'Build Folders'
  build.textContent=pro?'Review Slides':'Build Print PDFs'
  $('printHint').hidden=pro
  $('proHint').hidden=!pro
  $('currentPro').hidden=!pro||!song
  $('currentPro').onclick=()=>{
    try{reviewPro([{name:song.title,groups:proBreaks(proSongs(song))}])}
    catch(e){message(e.message)}
  }
  dialog.showModal()
  const session={}
  dialog.folderSession=session
  const active=()=>dialog.open&&dialog.folderSession===session
  body.replaceChildren()
  let loading=0
  const selected=new Map(),lib=servicesLibrary(planCall)
  function add(parent,tag,label=''){
    const el=document.createElement(tag)
    el.textContent=label;parent.append(el);return el
  }
  const message=s=>{if(active())info.textContent=s}
  function update(){
    if(loading){build.disabled=true;message('Loading order and charts…');return}
    for(const group of body.querySelectorAll('.serviceType')){
      const n=group.querySelectorAll('.planLine label:first-child input:checked').length
      group.querySelector('summary').textContent=group.dataset.name+(n?' · '+n+' selected':'')
    }
    const plans=[...selected.values()]
    const count=folderGroups(plans).length
    const rows=plans.flatMap(p=>p.rows.filter(r=>r.include))
    const missing=rows.filter(r=>!r.band)
    if(pro){
      build.disabled=!rows.length||!!missing.length
      message(missing.length?'Choose a DOCX or PDF for '+missing[0].title:rows.length?rows.length+' selected':'Select a service, then check the items you need.')
      return
    }
    const missingAcoustic=plans.filter(p=>p.also).flatMap(p=>p.rows).find(r=>r.include&&!acousticPDF(r))
    build.disabled=!rows.length||!!missing.length||!!missingAcoustic||plans.some(p=>!p.rows.some(r=>r.include))
    message(missing.length?'Choose a PDF or uncheck '+missing[0].title:missingAcoustic?'Choose an acoustic PDF for '+missingAcoustic.title:plans.length?
      count+(count===1?' PDF':' separate PDFs')+' · Print double-sided, flip on long edge':'Select a service to see its music.')
  }
  function check(parent,label){
    const el=add(parent,'label'),input=add(el,'input')
    input.type='checkbox';el.append(label)
    return input
  }
  function showRows(box,plan){
    const chosen=plan.rows.filter(r=>r.include)
    const swaps=chosen.filter(r=>acousticPDF(r)&&acousticPDF(r)!==r.band).length
    plan.summary.textContent=pro?chosen.length+' selected · Choose songs and readings':chosen.length+' pieces'+(plan.also?' · '+swaps+' acoustic substitutions':'')+' · Review PDFs'
    box.replaceChildren()
    const visible=plan.rows.filter(r=>!r.header&&(!pro||r.options.length))
    if(pro&&!visible.length)add(box,'p','No DOCX or PDF attachments for this service.')
    for(const r of visible){
      const line=add(box,'div')
      const include=check(line,r.title+(r.key?' · '+r.key:''))
      include.checked=r.include
      include.onchange=()=>{r.include=include.checked;showRows(box,plan);update()}
      const pick=add(line,'select')
      pick.setAttribute('aria-label',r.title+(pro?' source':' PDF'))
      pick.add(new Option(pro?(r.options.length?'Choose DOCX or PDF…':'No DOCX or PDF'):r.options.length?'Choose PDF…':'No matching PDF',''))
      for(const f of r.options)pick.add(new Option(f.attributes.filename,f.id))
      pick.value=r.band?.id||''
      pick.onchange=()=>{
        r.band=r.options.find(f=>f.id===pick.value)
        delete r.readingOverride
        if(r.band)include.checked=r.include=true
        showRows(box,plan);update()
      }
      if(pro){
        if(r.include){
          const type=add(line,'select')
          type.setAttribute('aria-label',r.title+' slide type')
          const auto=new Option(r.band?'Detecting…':'Choose a file first','auto')
          type.add(auto)
          if(r.band)presentationSource(plan,r).then(
            ({reading})=>{auto.text=slideTypeLabel(reading,true)},
            ()=>{auto.text='Could not read file'}
          )
          type.add(new Option('Song','song'))
          type.add(new Option('Responsive Reading','reading'))
          type.value=r.readingOverride==null?'auto':r.readingOverride?'reading':'song'
          type.onchange=()=>{r.readingOverride=type.value==='auto'?undefined:type.value==='reading'}
        }
        continue
      }
      if(!plan.also||!include.checked)continue
      if(r.options.length>1){
        const override=check(line,'Print different acoustic chart')
        override.parentElement.className='acousticOverride'
        override.checked=!!r.overrideAcoustic
        override.onchange=()=>{
          r.overrideAcoustic=override.checked
          showRows(box,plan);update()
        }
      }
      if(r.overrideAcoustic){
        const alternate=add(line,'select')
        alternate.setAttribute('aria-label',r.title+' acoustic PDF')
        alternate.add(new Option('Choose acoustic PDF…',''))
        for(const f of r.options)alternate.add(new Option(f.attributes.filename,f.id))
        alternate.value=r.chosenAcoustic?.id||''
        alternate.onchange=()=>{
          r.chosenAcoustic=r.options.find(f=>f.id===alternate.value)
          showRows(box,plan);update()
        }
      }else add(line,'small',r.acoustic?.attributes.filename||'Same PDF for acoustic')
    }
  }
  function historyFor(group,path,display){
    const box=add(group,'div')
    box.className='pastPlans'
    const toggle=check(box,'Show Past Services')
    const past=add(box,'div'),plans=add(past,'div'),note=add(past,'small'),more=add(past,'button','Load Earlier')
    past.hidden=true
    const start=new Date()
    let months=0,offset=0,next=true
    const buffer=[]
    async function earlier(){
      if(more.disabled)return
      more.disabled=true
      note.textContent='Loading past services…'
      const floor=new Date(start.getFullYear(),start.getMonth()-months-1,1)
      floor.setDate(Math.min(start.getDate(),new Date(floor.getFullYear(),floor.getMonth()+1,0).getDate()))
      try{
        while(active()&&toggle.checked&&next&&(!buffer.length||Date.parse(buffer.at(-1).attributes.sort_date)>=+floor)){
          const page=await planCall({op:'list',path,query:{filter:'past',order:'-sort_date',per_page:10,offset}})
          if(!active())return
          if(!Array.isArray(page.data))throw Error('Could not read past services.')
          offset+=page.data.length
          next=!!page.links?.next&&page.data.length>0
          buffer.push(...page.data)
        }
        if(!toggle.checked||!active())return
        while(buffer.length&&!(Date.parse(buffer[0].attributes.sort_date)<+floor))display(buffer.shift(),plans)
        months++
        more.hidden=!next&&!buffer.length
        const since=floor.toLocaleDateString(undefined,{month:'short',day:'numeric',year:'numeric'})
        note.textContent=plans.children.length?'Past services since '+since:more.hidden?'No past services.':'No past services since '+since
      }catch(e){note.textContent=e.message}
      finally{more.disabled=false}
    }
    more.onclick=earlier
    toggle.onchange=()=>{
      past.hidden=!toggle.checked
      if(toggle.checked&&!months)return earlier()
      if(!toggle.checked)for(const input of plans.querySelectorAll('.planLine label:first-child input:checked')){
        input.checked=false;input.onchange()
      }
    }
  }
  function songSearch(){
    const box=add(body,'details')
    box.className='manualSongs'
    add(box,'summary','Search Planning Center Songs')
    const bar=add(box,'form'),input=add(bar,'input'),find=add(bar,'button','Search')
    bar.className='flex'
    input.type='search';input.placeholder='Song title';input.required=true
    const results=add(box,'div'),picks=add(box,'div')
    const manual={path:'manual',name:'Songs',sort:'~',rows:[],summary:add(picks,'small')}
    const list=add(picks,'div')
    list.className='planItems'
    let songs
    async function run(fn){
      results.replaceChildren()
      results.textContent='Loading…';find.disabled=true
      try{await fn()}
      catch(e){results.textContent=e.message}
      finally{find.disabled=false}
    }
    function option(text,fn){
      const b=add(results,'button',text)
      b.onclick=()=>run(fn)
    }
    async function attachments(path,title){
      const files=(await lib.list(path+'/attachments')).filter(f=>!f.attributes.deleted_at&&/\.(docx|pdf)$/i.test(f.attributes.filename))
      results.replaceChildren()
      if(!files.length)results.textContent='No DOCX or PDF here. Try another key or arrangement.'
      for(const f of files)option(f.attributes.filename,()=>{
        const source=path+'/attachments/'+f.id+'/open'
        const existing=manual.rows.find(r=>r.source===source)
        if(existing)existing.include=true
        else manual.rows.push({title,source,options:[f],band:f,include:true})
        selected.set(manual.path,manual)
        showRows(list,manual);update()
        results.textContent='Added '+title
      })
    }
    async function chooseSong(s){
      const title=s.attributes.title,path='/songs/'+s.id
      const arrangements=await lib.arrangements(s.id)
      results.replaceChildren()
      add(results,'strong',title)
      for(const a of arrangements){
        const base=path+'/arrangements/'+a.id
        option(a.attributes.name||'Default',async()=>{
          const keys=await lib.list(base+'/keys')
          results.replaceChildren()
          add(results,'strong',title+' · '+a.attributes.name)
          for(const k of keys)option(k.attributes.name||k.attributes.starting_key||'Key',()=>attachments(base+'/keys/'+k.id,title))
          option('Arrangement files',()=>attachments(base,title))
        })
      }
      option('Song files',()=>attachments(path,title))
    }
    bar.onsubmit=e=>{
      e.preventDefault()
      const q=input.value.trim().toLowerCase()
      if(!q||find.disabled)return
      return run(async()=>{
        songs??=await lib.list('/songs',{'fields[Song]':'title,author',order:'title'})
        const matches=songs.filter(s=>s.attributes.title?.toLowerCase().includes(q))
        results.replaceChildren()
        if(!matches.length)results.textContent='No matches.'
        for(const s of matches.slice(0,40))option([s.attributes.title,s.attributes.author].filter(Boolean).join(' · '),()=>chooseSong(s))
        if(matches.length>40)add(results,'small','Type more of the title to narrow the results.')
      })
    }
  }
  function show(plan,parent){
    const box=add(parent,'section'),line=add(box,'div')
    line.className='planLine'
    const include=check(line,plan.date+(plan.title?' · '+plan.title:''))
    const also=check(line,'Also print acoustic')
    also.parentElement.hidden=pro
    const details=add(box,'details')
    details.hidden=true
    const summary=add(details,'summary','Review PDFs')
    const list=add(details,'div')
    list.className='planItems'
    plan.summary=summary
    also.onchange=()=>{
      plan.also=also.checked
      if(!include.checked&&also.checked){include.click();return}
      if(plan.rows)showRows(list,plan)
      update()
    }
    include.onchange=async()=>{
      if(!include.checked){
        plan.also=also.checked=false;selected.delete(plan.path);details.hidden=true;update();return
      }
      details.hidden=false
      loading++;update()
      try{
        if(!plan.rows){
          include.disabled=also.disabled=true
          summary.textContent='Loading order and charts…'
          const [items,files,times]=await Promise.all(['items','all_attachments','plan_times'].map(k=>lib.list(plan.path+'/'+k)))
          if(!active())return
          plan.rows=folderItems(items,files,pro)
          plan.times=times.filter(t=>t.attributes.time_type==='service').map(t=>t.attributes.starts_at).sort()
        }
        selected.set(plan.path,plan);showRows(list,plan)
        details.open=pro||plan.rows.some(r=>r.include&&!r.band)
      }catch(e){summary.textContent=e.message;include.checked=also.checked=plan.also=false}
      finally{loading--;include.disabled=also.disabled=false;if(active())update()}
    }
  }
  build.onclick=async()=>{
    build.disabled=body.disabled=true
    try{
      const chosen=[...selected.values()].sort((a,b)=>a.sort.localeCompare(b.sort)||a.name.localeCompare(b.name))
      if(pro)return await buildPro(chosen,active,message)
      const outputs=await buildFolders(chosen,(plan,f)=>{
        if(!active())throw Error('Canceled')
        return planCall({op:'folderPDF',path:plan.path+'/all_attachments/'+f.id+'/open'})
      },message)
      for(const {name,doc} of outputs){
        if(!active())return
        const bytes=await doc.saveAsBase64()
        if(!active())return
        await planCall({op:'folderOutput',name,bytes})
      }
      message(outputs.length+(outputs.length===1?' PDF':' PDFs')+' saved in Exports · Print double-sided, flip on long edge')
    }catch(e){message(e.message)}
    finally{if(active())body.disabled=build.disabled=false}
  }
  body.disabled=false;build.disabled=true
  message('Checking Planning Center…')
  try{
    const state=await planCall({op:'status'})
    if(!active())return
    if(!state.signedIn){
      message(state.locked?restoreHint:'Sign in to Planning Center to see your services.')
      const login=add(body,'button',state.locked?'Restore Planning Center':'Link Planning Center')
      login.onclick=async()=>{
        login.disabled=true
        try{await planCall({op:state.locked?'restore':'login'});if(active()){dialog.close();openFolders(pro)}}
        catch(e){message(e.message);login.disabled=false}
      }
      return
    }
    if(pro)songSearch()
    message('Loading upcoming services…')
    const types=await lib.list('/service_types')
    if(!active())return
    for(const type of types){
      const group=add(body,'details')
      group.className='serviceType'
      group.dataset.name=type.attributes.name
      add(group,'summary',type.attributes.name)
      let loaded=false
      async function expand(){
        if(!active()||!group.open)return
        if(lastServiceType!==type.id){
          lastServiceType=type.id
          send('serviceType',{id:type.id})
        }
        if(loaded)return
        loaded=true
        const note=add(group,'p','Loading services…')
        const path='/service_types/'+type.id+'/plans'
        try{
          const upcoming=await lib.list(path,{filter:'future',order:'sort_date'})
          if(!active())return
          function display(p,parent){
            const a=p.attributes
            if(a.can_view_order===false)return
            show({path:path+'/'+p.id,name:type.attributes.name,title:a.title,date:a.dates,sort:a.sort_date||a.dates||''},parent)
          }
          for(const p of upcoming)display(p,group)
          if(group.querySelector('section'))note.remove()
          else note.textContent='No upcoming services.'
          historyFor(group,path,display)
        }catch(e){loaded=false;note.textContent=e.message}
      }
      group.ontoggle=()=>{
        if(!group.open&&!loaded)group.querySelector('p')?.remove()
        if(group.open)expand()
      }
      if(type.id===lastServiceType||types.length===1){
        group.open=true
        await expand()
      }
    }
    update()
    if(!types.length)message('No service types found.')
  }catch(e){message(e.message)}
}

function accountState(service,linked,description,locked=false){
  const button=$(service+'Link')
  $(service+'State').textContent=description||(linked?'Linked':'Not linked')
  button.textContent=locked?'Restore':linked?'Unlink':'Link'
  button.disabled=linked==null
  button.onclick=async()=>{
    $('accountInfo').textContent=''
    accountState(service,null,linked?'Unlinking…':'Signing in…')
    if(service==='ccli')return send(linked?'unlinkCCLI':'signin')
    try{
      const result=await planCall({op:locked?'restore':linked?'disconnect':'login'})
      accountState('pc',locked?result.signedIn:!linked)
    }catch(e){accountState('pc',linked,description,locked);$('accountInfo').textContent=e.message}
  }
}
async function openAccounts(){
  const dialog=$('accounts')
  if(dialog.open)return
  dialog.showModal()
  dialog.onclose=()=>send('stop')
  $('accountInfo').textContent=''
  accountState('pc',null,'Checking…')
  accountState('ccli',null,'Checking…')
  send('checkCCLI')
  try{
    const state=await planCall({op:'status'})
    accountState('pc',state.signedIn,state.locked?'Saved in Keychain':'',state.locked)
    if(state.locked)$('accountInfo').textContent=restoreHint
  }
  catch(e){accountState('pc',false,'Unavailable');$('accountInfo').textContent=e.message}
}

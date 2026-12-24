function servicesLibrary(call){
  async function list(path,query={}){
    const rows=[]
    for(;;){
      const page=await call({op:'list',path,query:{...query,per_page:100,offset:rows.length}})
      if(!Array.isArray(page.data))throw Error('Could not read the Services library.')
      rows.push(...page.data)
      if(!page.links?.next)return rows
      if(!page.data.length)throw Error('Incomplete Services results.')
    }
  }
  async function matches(chart){
    const found=new Map()
    const title=chart.title.trim(),short=title.replace(/\s+\([^()]+\)$/,'')
    const terms=[...new Set([title,short])].map(t=>({'where[title]':t}))
    if(/^\d+$/.test(chart.ccli))terms.unshift({'where[ccli_number]':chart.ccli})
    for(const term of terms)for(const item of await list('/songs',term))found.set(item.id,item)
    return [...found.values()]
  }
  const arrangements=id=>list('/songs/'+id+'/arrangements').then(items=>items.filter(a=>!a.attributes.archived_at))
  const keysFor=(path,key)=>list(path+'/keys').then(items=>items.filter(({attributes:a})=>
    !a.starting_minor && (a.starting_key||a.name)===key))
  async function create(path,type,attributes){
    const {data}=await call({op:'create',path,data:{type,attributes}})
    if(!data?.id||data.type!==type)throw Error('Could not confirm the new '+type.toLowerCase()+'.')
    return data.id
  }
  async function publish(plan,report){
    const {chart,name,files}=plan
    let {songID,arrID,keyID}=plan
    if(!files.length)throw Error('Choose a file.')
    if(!songID){
      if((await matches(chart)).some(item=>!plan.seen.includes(item.id)))throw Error('A matching song appeared. Check the library again.')
      const attrs={title:chart.title.trim()}
      if(/^\d+$/.test(chart.ccli))attrs.ccli_number=Number(chart.ccli)
      songID=await create('/songs','Song',attrs)
      report('Created song')
    }
    let path='/songs/'+songID+'/arrangements'
    if(!arrID){
      if((await arrangements(songID)).some(a=>a.attributes.name.trim().toLowerCase()===name.toLowerCase()))throw Error('That arrangement exists. Choose it or enter another name.')
      const attrs={name}
      if(+chart.bpm)attrs.bpm=+chart.bpm
      if('2/2 2/4 3/2 3/4 4/2 4/4 5/4 6/4 3/8 6/8 7/4 7/8 9/8 12/4 12/8'.split(' ').includes(chart.meter))attrs.meter=chart.meter
      arrID=await create(path,'Arrangement',attrs)
      report('Created arrangement')
    }
    path+='/'+arrID
    const current=await keysFor(path,chart.key)
    if(keyID?!current.some(k=>k.id===keyID):current.length)throw Error('The key list changed. Review the destination again.')
    if(!keyID){
      keyID=await create(path+'/keys','Key',{starting_key:chart.key,ending_key:chart.key})
      report('Added key '+chart.key)
    }
    path+='/keys/'+keyID+'/attachments'
    for(const file of files){
      const before=await list(path)
      if(file.word&&before.some(isWordAttachment))continue
      if(before.some(a=>!plan.known.includes(a.id)&&sameFilename(a,file.name)))throw Error('A matching file appeared. Review the files again.')
      const result=await call({op:'upload',...file})
      const uuid=result.data?.[0]?.id
      if(!uuid)throw Error('No file ID received for '+file.name)
      const id=await create(path,'Attachment',{file_upload_identifier:uuid,filename:file.name})
      if(!(await list(path)).some(item=>item.id===id))throw Error('Check Services before retrying. Could not verify '+file.name)
      report('Uploaded '+file.name)
    }
  }
  return {list,matches,arrangements,keysFor,publish}
}
function isWordAttachment({attributes:a}){
  return !a.deleted_at&&[a.filename,a.display_name].some(n=>/\.docx$/i.test(n?.trim()))
}
function sameFilename(item,name){
  return [item.attributes.filename,item.attributes.display_name].some(n=>n?.toLowerCase()===name.toLowerCase())
}
function openPlanning(call){
  const lib=servicesLibrary(call),dialog=$('pcDialog'),body=$('pcBody'),message=$('pcStatus'),close=$('pcClose'),disconnect=$('pcDisconnect')
  let uploading=false,busy=false,chart,files,found,org
  const log=[]
  function element(tag,text,parent=body){
    const el=document.createElement(tag)
    el.textContent=text
    parent.append(el)
    return el
  }
  async function run(fn){
    if(busy)return
    busy=true
    close.disabled=disconnect.disabled=body.disabled=true
    message.textContent='Checking Planning Center…'
    try{await fn();message.textContent=log.join('\n')}
    catch(e){
      body.replaceChildren()
      message.textContent=[...log,e.message||String(e),uploading?'Check Services before retrying an interrupted upload.':''].join('\n')
      button('Review again',init)
    }finally{busy=close.disabled=disconnect.disabled=body.disabled=false}
  }
  function button(label,fn,primary=false){
    const b=element('button',label)
    if(primary)b.className='primary'
    b.onclick=()=>run(fn)
    return b
  }
  function input(label,value){
    const el=element('input','',element('label',label))
    el.value=value
    return el
  }
  async function init(){
    uploading=false
    log.length=0
    body.replaceChildren()
    const state=await call({op:'status'})
    disconnect.hidden=!state.signedIn
    if(state.locked){
      element('p',restoreHint)
      button('Restore Planning Center',async()=>{
        await call({op:'restore'})
        await init()
      },true)
      return
    }
    if(!state.signedIn){
      element('p','Sign in to find a song and upload charts to its concert key.')
      button('Sign in to Planning Center',async()=>{
        message.textContent='Finish signing in with Planning Center…'
        await call({op:'login'})
        await init()
      },true)
      return
    }
    org=(await call({op:'list',path:''})).data.attributes.name
    const exportData=chartFiles(false,'PDF')
    chart=clone(song)
    files=exportData.files.map(f=>({...f,name:exportData.title.replace(/[\x00-\x1f"\\/:]/g,'-').slice(0,100)+(f.acoustic?' (ACOUSTIC).pdf':' (BAND).pdf')}))
    const band=files[0]
    const word={name:band.name.slice(0,-3)+'docx',word:docx(band.pages),footer:band.pages.length>1?wordFooter():''}
    files.push(word)
    found=await lib.matches(chart)
    body.replaceChildren()
    element('strong',org+' · '+chart.title+' · '+chart.key)
    element('p',found.length?'Choose an existing song or create a separate song.':'No match by title or CCLI number.')
    for(const {id,attributes:a} of found)button([a.title,a.author,a.ccli_number&&'CCLI '+a.ccli_number,'#'+id].filter(Boolean).join(' · '),()=>choose(id,a.title))
    button('Create new song…',()=>review('',chart.title),!found.length)
  }
  async function choose(id,title){
    const items=await lib.arrangements(id)
    body.replaceChildren()
    element('strong',title+' · Choose an arrangement')
    for(const item of items)button(item.attributes.name,()=>review(id,title,item))
    button('New arrangement…',()=>review(id,title))
    button('Back',init)
  }
  async function review(songID,title,arr){
    const path='/songs/'+songID+'/arrangements/'+arr?.id
    const matches=arr?await lib.keysFor(path,chart.key):[]
    async function show(key){
      const attachments=key?await lib.list(path+'/keys/'+key.id+'/attachments'):[]
      body.replaceChildren()
      element('strong',org+' · '+(songID?'':'New song · ')+title)
      const name=arr?null:input('New arrangement',chart.artist||'Default')
      if(arr)element('span',arr.attributes.name)
      element('strong',(key?'Use existing key ':'Add key ')+chart.key)
      if(attachments.length)element('p','Already here\n'+attachments.map(a=>a.attributes.display_name||a.attributes.filename).join('\n'))
      const hasWord=attachments.some(isWordAttachment)
      const options=files.map(file=>{
        if(file.word)return null
        const exists=attachments.some(a=>sameFilename(a,file.name))
        const label=element('label',file.name+(exists?' · Add another copy':''))
        label.className='check'
        const box=document.createElement('input')
        box.type='checkbox';box.checked=!exists;label.prepend(box)
        return box
      })
      element('p',hasWord?'Keeping the existing Word document.':'Included automatically · '+files.at(-1).name)
      element('p','Existing files stay in place. All charts use the band key.')
      const send=button('Upload Charts',async()=>{
        const selected=files.filter((file,i)=>file.word||options[i].checked)
        message.textContent='Uploading to '+org+'…'
        uploading=true
        await lib.publish({songID,arrID:arr?.id,keyID:key?.id,name:name?.value.trim(),chart,files:selected,seen:found.map(i=>i.id),known:attachments.map(i=>i.id)},step=>{
          log.push(step);message.textContent=log.join('\n')
        })
        body.replaceChildren()
        element('strong',title+' · '+(arr?.attributes.name||name.value)+' · '+chart.key)
        close.textContent='Done'
      },true)
      function validate(){send.disabled=!!(name&&!name.value.trim())||(hasWord&&!options.some(o=>o?.checked))}
      options.filter(Boolean).forEach(box=>box.onchange=validate)
      if(name)name.oninput=validate
      validate()
      button('Back',songID?()=>choose(songID,title):init)
    }
    if(matches.length<2)return show(matches[0])
    body.replaceChildren()
    element('strong','Choose the key in '+arr.attributes.name)
    for(const k of matches)button((k.attributes.name||chart.key)+' · #'+k.id,()=>show(k))
    button('Back',()=>choose(songID,title))
  }
  dialog.oncancel=e=>{if(busy)e.preventDefault()}
  close.textContent='Close'
  close.onclick=()=>dialog.close()
  disconnect.onclick=()=>run(async()=>{await call({op:'disconnect'});await init()})
  dialog.showModal()
  return run(init)
}
$('planning').onclick=()=>openPlanning(m=>webkit.messageHandlers.planning.postMessage(m))

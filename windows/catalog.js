const {BrowserWindow,session}=require('electron')
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto')
const script=fs.readFileSync(path.join(__dirname,'songselect.js'),'utf8')
const site='https://songselect.ccli.com'
const allowed=url=>{
  const u=new URL(url)
  return u.protocol==='https:'&&/(^|\.)ccli\.com$/.test(u.hostname)&&!u.username&&!u.password
}
module.exports=(win,send)=>{
  const store=session.fromPartition('persist:ccli')
  store.setPermissionRequestHandler((_,__,answer)=>answer(false))
  let matches=[],current,download
  store.on('will-download',(event,item,web)=>{
    const job=download
    if(!job||job.web!==web||web.getURL().split('?')[0]!==site+job.expected||job.item){event.preventDefault();return}
    job.item=item
    const tmp=path.join(os.tmpdir(),crypto.randomUUID()+'.pdf')
    item.setSavePath(tmp)
    item.on('updated',()=>{if(item.getReceivedBytes()>16000000)item.cancel()})
    item.once('done',async(_,state)=>{
      try{
        if(state!=='completed'||item.getReceivedBytes()>16000000)throw Error('Chart download failed.')
        const bytes=await fs.promises.readFile(tmp)
        if(bytes.subarray(0,5).toString()!=='%PDF-')throw Error('SongSelect did not return a PDF.')
        job.result={bytes:bytes.toString('base64'),name:item.getFilename()}
      }catch(e){job.error=e}
      finally{await fs.promises.rm(tmp,{force:true}).catch(()=>{})}
    })
  })
  function stop(){
    download?.item?.cancel()
    download=null
    const w=current
    current=null
    if(w&&!w.isDestroyed())w.destroy()
  }
  async function visit(w,mode,expected){
    const web=w.webContents
    let opened=false,key='',until=Date.now()+(mode==='login'?45000:60000)
    const job={web,expected}
    if(mode==='download')download=job
    web.loadURL(site+expected).catch(e=>{if(e.code!=='ERR_ABORTED')job.error=Error('Unable to reach SongSelect.')})
    while(w===current&&!w.isDestroyed()&&Date.now()<until){
      await new Promise(resolve=>setTimeout(resolve,200))
      if(job.error)throw job.error
      if(job.result){
        download=null
        if(!/\.pdf$/i.test(job.result.name))job.result.name='Song-'+(expected.endsWith('leadsheet')?'lead':'chords')+'-'+key+'.pdf'
        return job.result
      }
      if(w!==current||w.isDestroyed()||web.isLoadingMainFrame()||!web.getURL().startsWith('https:'))continue
      const login=new URL(web.getURL()).origin==='https://profile.ccli.com'
      if(login&&mode==='probe')return {signedIn:false}
      if(login&&mode==='login'&&!w.isVisible()){w.show();until=Date.now()+240000}
      const args=JSON.stringify([login?'remember':mode,expected,opened])
      const code='((mode,expected,opened)=>{'+script+'\n})(...'+args+')'
      const result=await web.executeJavaScriptInIsolatedWorld(1001,[{code}],true).catch(()=>null)
      if(!result)continue
      if(result.state==='account'&&mode!=='login')throw Error('Sign in to CCLI again.')
      if(result.state==='probe'||result.state==='connected'||result.state==='results')return result
      if(result.state==='serviceError')throw Error('SongSelect reported a service error.')
      if(result.state==='menu')opened=true
      if(result.state==='requested'){mode='waiting';key=result.key}
    }
    throw Error(w.isDestroyed()?'Sign-in canceled.':'SongSelect timed out. Try again.')
  }
  return async m=>{
    if(m.op==='checkVocal'&&current)return
    stop()
    if(m.op==='stop')return
    const w=current=new BrowserWindow({show:false,width:960,height:740,autoHideMenuBar:true,webPreferences:{session:store,sandbox:true,backgroundThrottling:false}})
    const web=w.webContents
    web.setWindowOpenHandler(()=>({action:'deny'}))
    for(const event of ['will-redirect','will-navigate'])web.on(event,(e,url)=>{if(!allowed(url))e.preventDefault()})
    try{
      if(m.op==='unlinkCCLI'){
        matches=[]
        await store.clearStorageData()
        send('accountCCLI',false)
      }else if(m.op==='checkCCLI'){
        const result=await visit(w,'probe','/')
        if(w===current)send('accountCCLI',result.signedIn)
      }else if(m.op==='signin'){
        send('checkingSession','Checking your CCLI session before search…')
        await visit(w,'login','/')
        if(w===current)send('connected')
      }else if(m.op==='search'||m.op==='checkVocal'){
        const result=await visit(w,'search','/search/results?search='+encodeURIComponent(m.query||m.number)+'&cat=all')
        if(w!==current)return
        if(m.op==='checkVocal'){
          const entry=result.results.find(r=>r.id===m.number&&r.hasVocal)
          if(entry)send('vocalAvailable',entry)
        }else{
          if(!result.signedIn)throw Error('Sign in to CCLI again.')
          matches=result.results
          send('matches',result)
        }
      }else{
        const vocal=m.op==='openVocal',entry=vocal?m:matches[m.index]
        if(!entry||!/^\/songs\/\d+\/[^/?#\\]+$/.test(entry.path)||new URL(site+entry.path).pathname!==entry.path||(!vocal&&entry.id!==m.id))throw Error('Choose the song again.')
        const get=type=>visit(w,'download',entry.path+'/view'+type+'sheet')
        if(vocal){const file=await get('vocal');if(w===current)send('vocalPDF',{...file,path:entry.path});return}
        send('catalogStatus','Downloading your chart…')
        const files=[]
        try{files.push(await get(entry.type==='lead'?'lead':'chord'))}catch(e){if(!entry.hasGuide)throw e}
        if(entry.hasGuide&&w===current){
          try{files.push(await get('chord'))}catch(e){if(!files.length)throw e}
        }
        if(w!==current)return
        if(entry.hasVocal)files[0].vocalPath=entry.path
        send('incoming',files)
      }
    }catch(e){
      if(w===current&&m.op!=='checkVocal')send(m.op==='openVocal'?'vocalError':'sessionError',e.message)
    }finally{if(w===current)stop()}
  }
}

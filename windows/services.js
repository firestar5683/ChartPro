const {safeStorage,shell}=require('electron')
const path=require('node:path'),fs=require('node:fs/promises'),crypto=require('node:crypto')
const {pdf,word}=require('./files')
const client_id=require('./package.json').ServicesClientID
const host='https://api.planningcenteronline.com',redirect_uri='io.github.firestar5683.chartpro://oauth/callback'
const random=()=>crypto.randomBytes(32).toString('base64url')
const post=value=>({method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(value)})
async function api(url,options){
  const res=await fetch(url,{...options,redirect:'error',signal:AbortSignal.timeout(45000)})
  if(!res.ok)throw Error('Planning Center request failed ('+res.status+'). Check your access or sign in again.')
  return res.status===204?{}:res.json()
}
module.exports=app=>{
  const file=path.join(app.getPath('userData'),'services.bin')
  let tokens,pending,refresh
  async function exchange(args){
    const data=await api(host+'/oauth/token',post({client_id,...args}))
    if(!data.access_token)throw Error('Sign in again.')
    tokens={access:data.access_token,refresh:data.refresh_token||tokens?.refresh,expires:Date.now()+1000*(data.expires_in||3600)}
    await fs.writeFile(file,safeStorage.encryptString(JSON.stringify(tokens)))
  }
  function callback(args){
    const uri=args.find(s=>s.startsWith(redirect_uri+'?'))
    if(!pending||!uri)return
    const params=new URL(uri).searchParams
    if(params.get('state')===pending.state)pending.resolve(params.get('code'))
  }
  async function request({op,path='',query={},data,pages,name,word:xml,footer}){
    if(op==='disconnect'){tokens=null;await fs.rm(file,{force:true});return}
    if(op==='status'){
      if(!tokens)try{tokens=JSON.parse(safeStorage.decryptString(await fs.readFile(file)))}catch{}
      return {signedIn:!!tokens}
    }
    if(op==='login'){
      if(pending)throw Error('Complete sign-in in your browser.')
      const state=random(),code_verifier=random(),code_challenge=crypto.createHash('sha256').update(code_verifier).digest('base64url')
      const url=new URLSearchParams({client_id,redirect_uri,state,code_challenge,code_challenge_method:'S256',response_type:'code',scope:'services'})
      let timer
      try{
        const code=await new Promise((resolve,reject)=>{
          pending={state,resolve}
          timer=setTimeout(()=>resolve(null),180000)
          shell.openExternal(host+'/oauth/authorize?'+url).catch(reject)
        })
        if(!code)throw Error('Sign-in canceled or timed out.')
        return await exchange({grant_type:'authorization_code',code,code_verifier,redirect_uri})
      }finally{clearTimeout(timer);pending=null}
    }
    if(!tokens)throw Error('Please sign in.')
    if(tokens.expires<Date.now()+60000){
      refresh??=exchange({grant_type:'refresh_token',refresh_token:tokens.refresh}).finally(()=>{refresh=null})
      await refresh
    }
    const headers={Authorization:'Bearer '+tokens.access}
    if(op==='upload'){
      if(!name||/["\r\n]/.test(name))throw Error('Invalid filename.')
      const body=new FormData()
      const type=xml?'application/vnd.openxmlformats-officedocument.wordprocessingml.document':'application/pdf'
      body.append('file',new Blob([xml?word({word:xml,footer}):await pdf(pages)],{type}),name)
      return api('https://upload.planningcenteronline.com/v2/files',{method:'POST',headers,body})
    }
    if(op==='folderPDF'||op==='folderWord'){
      if(!/^\/(service_types\/\d+\/plans\/\d+\/all_attachments|songs\/\d+(\/arrangements\/\d+(\/keys\/\d+)?)?\/attachments)\/\d+\/open$/.test(path))throw Error('Invalid plan attachment.')
      const result=await api(host+'/services/v2'+path,{method:'POST',headers})
      const url=result.data.attributes.attachment_url
      if(new URL(url).protocol!=='https:')throw Error('Missing download link.')
      const res=await fetch(url,{signal:AbortSignal.timeout(45000)})
      if(!res.ok||Number(res.headers.get('content-length'))>32000000)throw Error('Could not download the attachment.')
      const bytes=Buffer.from(await res.arrayBuffer())
      if(op==='folderWord')return {xml:require('./files').readWord(bytes)}
      if(bytes.length>32000000||bytes.subarray(0,5).toString()!=='%PDF-')throw Error('Choose a PDF under 32 MB.')
      return bytes.toString('base64')
    }
    if(op==='list'&&/^\/service_types(\/\d+\/plans(\/\d+\/(items|all_attachments|plan_times))?)?$/.test(path)){
      return api(host+'/services/v2'+path+'?'+new URLSearchParams(query),{headers})
    }
    if(!['list','create'].includes(op)||!(op==='list'&&(!path||/^\/songs\/\d+(\/arrangements\/\d+)?\/attachments$/.test(path))||/^\/songs(\/\d+\/arrangements(\/\d+\/keys(\/\d+\/attachments)?)?)?$/.test(path)))throw Error('Invalid Services destination.')
    const options=op==='create'?post({data}):{}
    return api(host+'/services/v2'+path+'?'+new URLSearchParams(query),{...options,headers:{...options.headers,...headers}})
  }
  return {request,callback}
}

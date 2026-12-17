const {dialog,app}=require('electron')
const fs=require('node:fs/promises'),path=require('node:path'),crypto=require('node:crypto')
const {spawn}=require('node:child_process')
const releases='https://github.com/firestar5683/ChartPro/releases/'
async function get(url){
  const response=await fetch(releases+url,{signal:AbortSignal.timeout(120000)})
  if(!response.ok)throw Error('GitHub could not supply the update.')
  return response
}
module.exports=(win,quit)=>{
  let busy=false,deferred
  const tell=message=>dialog.showMessageBox(win,{message})
  return async manual=>{
    if(busy){if(manual)await tell('An update check is running.');return}
    busy=true
    try{
      const manifest=await (await get('latest/download/windows.json')).json()
      require('./verify')(manifest,require('./package.json').SUPublicEDKey)
      const {version,sha256}=manifest
      if(+version.split('.')[2]<=+app.getVersion().split('.')[2]){
        if(manual)await tell('ChartPro is up to date.')
        return
      }
      if(!manual&&version===deferred)return
      deferred=version
      const bytes=Buffer.from(await (await get('download/v'+version+'/ChartPro-Setup.exe')).arrayBuffer())
      if(crypto.createHash('sha256').update(bytes).digest('hex')!==sha256)throw Error('Installer checksum failed.')
      const result=await dialog.showMessageBox(win,{message:'ChartPro '+version+' is ready.',buttons:['Install and restart','Later'],cancelId:1})
      if(!result.response)await quit(async()=>{
        const dir=await fs.mkdtemp(path.join(app.getPath('temp'),'ChartPro-'))
        const installer=path.join(dir,'ChartPro-Setup.exe')
        await fs.writeFile(installer,bytes,{flag:'wx'})
        await new Promise((resolve,reject)=>{
          const child=spawn(installer,['/SILENT','/NORESTART','/UPDATE=1'],{detached:true,stdio:'ignore'})
          child.once('error',reject).once('spawn',()=>{child.unref();resolve()})
        })
      })
    }catch(e){if(manual)await tell('Could not update ChartPro. '+e.message)}
    finally{busy=false}
  }
}

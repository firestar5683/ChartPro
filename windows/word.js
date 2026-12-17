function paragraphs(xml){
  const doc=new DOMParser().parseFromString(xml,'application/xml')
  if(doc.querySelector('parsererror'))throw Error('Unable to read Word document.')
  const elements=(node,tag)=>Array.from(node.getElementsByTagNameNS('*',tag))
  const rows=[]
  for(const p of elements(doc,'p')){
    let text='',bold=false,italic=false
    for(const r of elements(p,'r')){
      for(const el of r.children){
        if(el.localName==='t')text+=el.textContent
        if(el.localName==='tab')text+='\t'
        if(el.localName==='br')text+='\n'
      }
      if(text.trim()&&!bold&&elements(r,'b').length)bold=true
      if(elements(r,'i').length)italic=true
    }
    const tabs=elements(p,'tabs').flatMap(t=>elements(t,'tab').map(el=>Number(el.getAttribute('w:pos'))/20))
    const indent=Number(elements(p,'ind')[0]?.getAttribute('w:left')||0)/20
    rows.push({text,bold,italic,tabs,indent})
  }
  return rows
}
chartEvents((action,data)=>{
  if(action==='wordXML'){
    try{return receive('wordRows',{name:data.name,rows:paragraphs(data.xml)})}
    catch(e){return fail(e)}
  }
  if(action==='notice')return status(data)
  if(action==='save')return saveNow()
  if(action==='undo'||action==='redo')return $(action).click()
  return receive(action,data)
})

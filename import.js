function group(items,tolerance=2){
  const rows=[]
  for(let item of items.sort((a,b)=>a.y-b.y)){
    if(!rows.length||item.y-rows.at(-1).y>tolerance)rows.push({y:item.y,items:[]})
    rows.at(-1).items.push(item)
  }
  return rows.map(r=>({...r,items:r.items.sort((a,b)=>a.x-b.x),get text(){return this.items.map(i=>i.s).join(' ').trim()}}))
}
function chordPDF(pages,name){
  const first=group(pages[0]),header=first.find(r=>/Tempo\s*-|Time\s*-/.test(r.text))
  let text='{title: '+first[0].text+'}\n'
  for(const [label,k] of [['Key','key'],['Tempo','tempo'],['Time','time']]){
    const v=header?.text.match(new RegExp(label+'\\s*-\\s*([^ |]+)'))?.[1]
    if(v)text+='{'+k+': '+v+'}\n'
  }
  let started=false
  const directions=[]
  for(let [pi,page] of pages.entries()){
    const rs=group(page.filter(i=>i.y>(pi?15:header?.y||80)&&i.h>8),7)
    for(let i=0;i<rs.length;i++){
      const r=rs[i]
      if(pi&&r.text.replace(/\s*\d+$/,'').trim()===first[0].text.trim()&&/\d$/.test(r.text))continue
      if(heading.test(r.text))directions.push({name:cleanName(r.text),lines:[],page:pi+1})
      else if(directions.length){
        directions.at(-1).lines.push(r.text)
        if(/\b(to|repeat)\s+/i.test(r.text))directions.at(-1).page=pi+1
      }
      if(/^\|/.test(r.text)){
        text+=r.text.replace(/ (sus|\d|\()/g,'$1').replace(/ +(?=\/[A-G])/g,'').replace(/\S+/g,'[$&]')+'\n';continue
      }
      if(heading.test(r.text)){text+='{comment: '+r.text+'}\n';started=true;continue}
      if((pi&&r.y<60&&r.text.startsWith(first[0].text))||!started||/CCLI Song|^Page |©|^For use solely/.test(r.text))continue
      const isChord=s=>/^(?:[A-G][#b]?(?:m|maj|dim|add|sus|aug|[\d()/+#bA-G-])*|[|.:/]+|\/[A-G][#b]?|sus\d*|\d+|\(.*\))$/.test(s)
      if(!r.items.every(a=>isChord(a.s))){text+=r.text+'\n';continue}
      let chords=[]
      for(let a of r.items){
        if(a.s.startsWith('(')&&!/^\(\d+\)$/.test(a.s))continue
        if(chords.length&&/^(?:sus|\d|\(|\/.)/.test(a.s))chords.at(-1).s+=a.s
        else chords.push({...a})
      }
      const next=rs[i+1],words=next&&next.y-r.y<19&&!heading.test(next.text)&&!next.items.every(a=>isChord(a.s))?rs[++i].items:[]
      let events=[...chords.map(a=>({...a,s:'['+a.s+']',ch:true,x:a.x-1})),...words]
      text+=events.sort((a,b)=>a.x-b.x).map((a,k,all)=> (k&&!all[k-1].ch&&all[k-1].s!=='fi'?' ':'')+a.s).join('')+'\n'
    }
  }
  const song=readText(text,name)
  numberSections(directions)
  for(const {name,lines,page} of directions){
    const part=song.parts.find(p=>p.name===name)
    if(!part)continue
    const body=lines.join(' ')
    const jump=body.match(/\b(?:to|repeat)\s+(Ch\.?|Chorus|Verse|Bridge|Tag)\s*(\d+)\b/i)
    const route={}
    if(jump){
      route.target=(/^ch/i.test(jump[1])?'Chorus':cleanName(jump[1]))+' '+jump[2]
      route.direction=jump[0]
    }
    if(/\|\|:|:\|\|/.test(body)){
      if(/^\|\|:(?!.*\|\|:).*:\|\|$/.test(body))route.repeat=true
      else route.internal=true
    }
    if(Object.keys(route).length)part.route={...route,guidePage:page}
  }
  song.note='Check PDF spacing, split words and estimated bars. ChordPro gives cleaner lyrics.'
  return song
}
async function geometry(page){
  const op=await page.getOperatorList(),{OPS,Util}=pdfjsLib,stack=[],out=[]
  let m=[1,0,0,-1,0,page.view[3]]
  op.fnArray.forEach((k,i)=>{
    const a=op.argsArray[i]
    if(k===OPS.transform)m=Util.transform(m,a)
    if(k===OPS.save)stack.push(m)
    if(k===OPS.restore&&stack.length)m=stack.pop()
    if(k!==OPS.constructPath||!a[2]||!a[1]?.[0])return
    const [x,y,r,b]=a[2]
    out.push({x:x*m[0]+m[4],y:y*m[3]+m[5],w:(r-x)*m[0],h:(b-y)*m[3],n:a[1][0].length})
  })
  return out
}
const chordRE=/^[A-G][#b]?(?:(?:maj|min|dim|add|sus|aug|no|m)|[0-9()#b+\-])*(?:\/[A-G][#b]?)?$/
function versePhrases(body){
  const words=s=>s.replace(token,'').trim().split(/\s+/).filter(Boolean)
  if(!body.split('\n').some(line=>/\b(?:a|an|and|the|of|to|our|my|your|his|her|with|for|in|on)$/i.test(line.replace(token,'').trim())))return body
  const flat=body.replace(/\n/g,' ')
  const lines=[]
  let start=0
  for(const m of flat.matchAll(/[.,;!?]\s+/g)){
    const next=m.index+m[0].length
    const phrase=flat.slice(start,next).trim()
    const rest=flat.slice(next)
    if(words(phrase).length<4||words(rest.split(/[.!?]/)[0]).length<3)continue
    if(words(phrase).length<6&&m[0].startsWith(','))continue
    lines.push(phrase)
    start=next
  }
  if(!lines.length)return body
  lines.push(flat.slice(start))
  return lines.join('\n')
}
function expandChorusEndings(sections){
  const letters=line=>(line||[]).map(a=>a.s).join('').replace(/[^\p{L}]/gu,'').toLowerCase()
  const words=m=>letters(m.lyrics[0])
  for(let i=0;i<sections.length;i++){
    const chorus=sections[i]
    if(!/^Chorus \d+\s*&\s*\d+$/i.test(chorus.name))continue
    const last=chorus.measures.at(-1)
    if(!last||!words(last))continue
    const extra=[]
    for(const turn of sections.slice(i+1,i+3)){
      if(!/^Turnaround/i.test(turn.name))break
      const cut=turn.measures.findIndex((m,j)=>j>0&&words(m)===words(last)&&m.changes.map(c=>c.s).join()===last.changes.map(c=>c.s).join())
      if(cut<1||(extra.length&&cut!==turn.measures.length-1))break
      const pickup=turn.measures[cut-1]
      if(words(pickup)){
        const verse=sections.slice(0,i).findLast(p=>/^Verse/i.test(p.name))
        if(!verse?.measures[0]?.lyrics.some(line=>letters(line).startsWith(words(pickup))))break
        pickup.lyrics=[]
      }
      extra.push(turn.measures.splice(cut))
    }
    if(extra.length){
      chorus.name='Chorus'
      sections.splice(i+2,0,{name:'Chorus',measures:chorus.measures.slice(0,-1).concat(extra[0])})
    }
  }
}
function readLead(pages,paths,file){
  let f=group(pages[0]),song=base(f.find(r=>r.items.some(i=>i.h>=14))?.text||file.split('-lead')[0])
  song.bpm=f.map(r=>r.text).join(' ').match(/=\s*(\d+)/)?.[1]||''
  let key=file.match(/-lead-([A-G][#b]?)/)?.[1],meter='',current,lastChord='',barNo=0
  let sections=[]
  for(let [pi,items] of pages.entries()){
    let ps=paths[pi],lines=group(ps.filter(p=>p.n===6&&p.w>19&&Math.abs(p.h)<0.05),0.4)
    let staves=lines.filter(l=>lines.some(o=>Math.abs(o.y-l.y-4.55)<0.6)&&!lines.some(o=>Math.abs(l.y-o.y-4.55)<0.6))
    for(let [si,staff] of staves.entries()){
      const y=staff.y
      let labels=group(items.filter(a=>a.y<y&&a.y>y-49)).flatMap(r=>r.items.filter(a=>!/^coda$/i.test(a.s)&&(heading.test(a.s)||/^(?:VERSE|CHORUS) .*&/.test(a.s))))
      let words=group(items.filter(a=>a.y>y+22&&a.y<Math.min(y+100,(staves[si+1]?.y||999)-25)&&a.h>=8&&!/[\ue000-\uf8ff]|Coda|D\.S\.|repeat|Fine|^\d+$|CCLI|©/.test(a.s)&&!heading.test(a.s)&&!/^(?:VERSE|CHORUS) .*&/.test(a.s)))
      const nextStaff=staves[si+1]?.y??Infinity
      words=words.filter(r=>{
        const tokens=r.text.split(/\s+/)
        const nearNext=tokens.length>1&&r.y>nextStaff-37
        return (!nearNext&&r.y<y+66)||!tokens.every(t=>chordRE.test(t))
      })
      let chords=[]
      const above=items.filter(a=>a.y>y-49&&a.y<y+1)
      const candidates=above.filter(a=>a.y>y-37)
      if(!candidates.some(a=>a.s.split(/\s+/).some(s=>chordRE.test(s)))){
        const higher=group(above.filter(a=>a.y<=y-37),4).findLast(row=>
          row.items.some(a=>chordRE.test(a.s))&&row.items.every(a=>a.s.split(/\s+/).every(s=>
            chordRE.test(s)||/^(?:[\uea66\uea64\ue260\ue262]|m|maj|dim|add|sus|aug|\/)[0-9A-G#b()]*$/.test(s))))
        if(higher)candidates.push(...higher.items)
      }
      for(let a of candidates.sort((a,b)=>a.x-b.x)){
        if(/[\uea66\uea64\ue260\ue262]/.test(a.s)&&chords.length&&!/^[A-G]/.test(a.s)){
          chords.at(-1).s+=/[\uea66\ue262]/.test(a.s)?'#':'b';continue
        }
        if(chords.length&&/^(?:m|maj|dim|add|sus|aug|\/)[0-9A-G#b()]*$/.test(a.s)&&a.x-chords.at(-1).x<35){
          chords.at(-1).s+=a.s;continue
        }
        const list=a.s.split(/\s+/)
        for(let [i,s] of list.entries())if(chordRE.test(s))chords.push({s,x:a.x+a.w*i/list.length})
      }
      let bars=staff.items.filter((a,i,b)=>!i||a.x-b[i-1].x>2)
      if(!bars.length)continue
      const marks=items.filter(a=>a.y>=y-44&&a.y<y+3&&/\ue047|\ue048|\bcoda\b|D\.?\s*[SC]\.?\s+al|\bFine\b|^1,2/i.test(a.s))
      const dots=ps.filter(p=>p.n===32&&Math.abs(p.w-1.8)<.2&&Math.abs(p.h+1.8)<.2&&Math.abs(p.y-y-7.7)<.35)
      for(let [bi,bar] of bars.entries()){
        const x=bar.x,end=x+bar.w
        const label=labels.find(a=>a.x>=x-5&&a.x<end-5)
        if(label||!current){
          const pickup=!label&&!current&&labels.length&&!chords.some(c=>c.x<end-1)
          current={name:cleanName(pickup?labels.shift().s:label?.s||'Intro'),measures:[]}
          sections.push(current)
        }
        const numbers={87:4,167:3,188:2,143:6,154:8}
        let nums=ps.filter(p=>numbers[p.n]&&p.x>=x-0.5&&p.x<end-11&&Math.abs(p.h+9.1)<0.6&&p.y>=y+8&&p.y<=y+19)
        if(nums.length>=2){
          meter=numbers[nums[0].n]+'/'+numbers[nums.at(-1).n]
          if(!barNo)song.meter=meter
        }
        let changes=chords.filter(c=>c.x>=x-1&&c.x<end-1)
        let lyrics=words.map(r=>r.items.filter(a=>a.x+Math.min(a.w/2,6)>=x-1&&a.x+Math.min(a.w/2,6)<end-1).map(a=>{
          let hyphen=ps.some(p=>p.n===13&&p.w<5&&p.y<a.y&&p.y>a.y-5&&p.x>a.x+a.w-1&&p.x<a.x+a.w+12)
          return {...a,s:a.s.replace(/^\(?[1-9]\.\s*/,'')+(hyphen&&!/^\(?[1-9]\.$/.test(a.s)?'-':'')}
        }))

        const firstWord=lyrics.flat().find(w=>w.s)
        const offset=changes[0]?.x-x
        const lateChange=firstWord?changes[0]?.x-firstWord.x>16&&offset>bar.w*0.27:
          bi>0&&offset>bar.w*0.42&&offset>18
        if(lastChord&&(!changes.length||lateChange)){
          changes.unshift({x:x+1,s:lastChord,held:true})
        }
        if((meter||song.meter)==='4/4'&&changes.length===2){
          const beams=ps.filter(p=>p.n===16&&p.w>9&&p.x>=x&&p.x+p.w<=end+1&&Math.abs(p.y-y-9)<24)
          const starts=[...new Set(beams.map(p=>p.x))].sort((a,b)=>a-b)
          const rest=ps.some(p=>p.n===105&&Math.abs(p.x-changes[0].x)<4&&Math.abs(p.y-y-9)<14)
          if((starts.length===4||starts.length===3&&rest)&&Math.abs(starts.at(-1)-changes[1].x)<7&&
            changes[1].x-changes[0].x>(end-changes[0].x)*.62)changes[1].beat4=true
        }
        if(changes.length)lastChord=changes.at(-1).s
        const route={}
        for(const a of marks){
          const at=a.s.includes('\ue047')?labels.find(l=>l.x>=a.x&&l.x-a.x<14)?.x??a.x:a.x
          if((at<x-5&&bi)||(at>=end-5&&bi<bars.length-1))continue
          if(a.s.includes('\ue047'))route.segno=true
          if(/D\.?\s*[SC]\.?\s+al/i.test(a.s)){
            route.back=/D\.?\s*S/i.test(a.s)?'DS':'DC'
            route.fine=/fine/i.test(a.s)
            route.backPage=pi+1
          }else if(/to coda/i.test(a.s))route.toCoda=true
          else if(/^coda$/i.test(a.s)||a.s.includes('\ue048')&&!marks.some(m=>/to coda/i.test(m.s)))route.coda=true
          else if(/^fine$/i.test(a.s))route.fineStop=true
          else if(/^1,2/.test(a.s))route.internal=true
        }
        const repeatStart=dots.some(p=>p.x>x&&p.x<x+12)
        const repeatEnd=dots.some(p=>p.x<end&&p.x>end-12)
        current.measures.push({route,repeatStart,repeatEnd,changes,lyrics,meter:meter&&meter!==song.meter?meter:'',barNo:barNo++})
      }
    }
  }
  for(const {measures} of sections){
    const a=measures.at(-2),b=measures.at(-1)
    if(!a?.repeatEnd||b.repeatStart||!a.lyrics[0]?.length||a.meter!==b.meter)continue
    if(!measures.at(-3)?.lyrics[0]?.at(-1)?.s.endsWith('-'))continue
    const signature=m=>JSON.stringify([m.changes.map(c=>c.s),m.lyrics.map(row=>row.map(w=>w.s))])
    if(signature(a)===signature(b)){
      Object.assign(a.route,b.route)
      measures.pop()
    }
  }
  for(let i=1;i<sections.length;i++){
    const prev=sections[i-1].measures.at(-1),first=sections[i].measures[0]
    if(!prev||!first)continue
    prev.lyrics.forEach((line,j)=>{
      let at=line.findIndex(a=>a.x>(prev.changes.at(-1)?.x||0)+9&&/^[A-Z]/.test(a.s)&&!/[.!?,;]$/.test(a.s)&&!prev.changes[0]?.held)
      if(at>0&&line[at].s.endsWith('-')&&/[.!?]$/.test(line.at(-1).s)&&line.slice(at,-1).every(w=>w.s.endsWith('-')))return
      if(at>=0){const pickup=line.splice(at);first.lyrics[j]=[...pickup.map((a,k)=>({...a,x:-100+k})),...(first.lyrics[j]||[])]}
    })
  }
  for(let i=0;i<sections.length;i++){
    const sec=sections[i],before=sections[i-1],after=sections[i+1]
    if(/^Verse/i.test(sec.name)&&sec.name.includes('&')&&/^Turnaround/i.test(after?.name)){
      const ms=after.measures
      const hasWords=m=>m.lyrics.some(l=>l.length)
      const restart=ms.findIndex((m,j)=>j>1&&hasWords(m))
      if(restart>1&&restart+1<ms.length&&hasWords(ms[0])){
        const tail=ms.slice(restart+1)
        const shared=sec.measures
        const lastShared=shared.findLastIndex(m=>m.lyrics[1]?.length)
        if(lastShared>=0){
          sec.alternate=shared.slice(0,lastShared+1).map(m=>({...m,lyrics:[m.lyrics[1]||[]]})).concat(tail)
          sec.measures=shared.concat(ms[0])
          after.measures=ms.slice(1,restart+1)
          after.measures.at(-1).lyrics=[]
        }
      }
    }
    if(!before||!sec.measures.length)continue
    let m=before.measures.at(-1)
    if(m?.changes[0]?.held&&m.lyrics[0]?.length&&/^Verse/.test(sec.name)&&!before.name.includes('&')){
      sec.measures.unshift({...m,changes:[]})
      before.measures.pop()
    }
  }
  expandChorusEndings(sections)
  if(!barNo||!lastChord)throw Object.assign(Error('Could not read the score. Try the chord chart.'),{noScore:true})
  song.key=song.from=key||lastChord.match(/^[A-G][b#]?/)?.[0]||'C'
  song.melody=melodyNotes(pages,paths,song.from)
  for(let sec of sections){
    const verse=sec.name.match(/^Verse(?:s)?(?:\s+(\d+))?/i)
    const shared=!!verse&&sec.name.includes('&')
    let rows=shared?2:1
    while((verse||rows===1)&&sec.measures.filter(m=>m.lyrics[rows]?.length).length>=2)rows++
    for(let ri=0;ri<rows;ri++){
      const measures=ri&&sec.alternate?sec.alternate:sec.measures
      const rowIndex=ri&&sec.alternate?0:ri
      let body='',line=''
      for(let [i,bar] of measures.entries()){
        let events=(bar.lyrics[rowIndex]||[]).filter(e=>e.s)
        if(!i&&verse)events=events.map(e=>({...e,s:e.s.replace(/\)$/,'')}))
        let cs=bar.changes
        cs.forEach((c,j)=>{
          let near=events.filter(e=>!e.ch&&!c.held&&Math.abs(e.x-c.x)<(j===0?16:8)).sort((a,b)=>Math.abs(a.x-c.x)-Math.abs(b.x-c.x))[0]
          events.push({x:(near?.x??c.x)-0.5,s:(c.beat4?'[/][/]':'')+'['+(j?'':'|'+bar.meter+' ')+c.s+']',ch:true})
        })
        for(let e of events.sort((a,b)=>a.x-b.x)){
          if(line&&!line.endsWith(']')&&!line.endsWith('-'))line+=' '
          line+=e.s
        }
        if(cs.length===3&&song.meter==='4/4'&&!bar.meter)line+='[/]'
        const last=i===measures.length-1
        const count=(line.match(/\[\|/g)||[]).length
        const max=song.meter==='4/4'&&sec.name.startsWith('Verse')?2:4
        if(last||((count>=max||line.length>92)&&(!measures[i+1]?.changes[0]?.held||(verse&&measures[i+1].lyrics[rowIndex]?.length))&&!(bar.meter&&!bar.changes[0]?.held&&measures[i+1]?.lyrics[0]?.length))){
          const pick=last?null:line.match(/(?: |(?<=\]))(?:[A-Z][a-z’']*(?: [A-Za-z’']+){0,2}|and if You)-?$/)
          if(pick&&!line.slice(0,pick.index).endsWith(']')&&line.length-pick.index<16&&!line.endsWith('Him')&&!line.endsWith('God')){body+=line.slice(0,pick.index)+'\n';line=pick[0].trim()}
          else {body+=line+'\n';line=''}
        }
      }
      body=body.replace(/(\p{L})-(?=\p{L})/gu,'$1').replace(/(\p{L})-\n(?=\[)/gu,'$1-').replace(/\n(?=\[\|[^\]]+\](?:\[[^\]]+\])*[A-Za-z]{0,7}[.,!]?(?:\n|$))/g,' ').trim()

      if(verse)body=versePhrases(body)
      const name=verse&&rows>1?(verse[1]?'Verse '+(Number(verse[1])+ri):'Verse'):sec.name
      if(ri&&!verse&&song.parts.at(-1)?.measures===sec.measures)song.parts.at(-1).body+='\n'+body
      else if(body){
        const route=Object.assign({},...measures.map(m=>m.route))
        if(verse&&rows>1)route.stacked=true
        if(measures[0].repeatStart&&measures.at(-1).repeatEnd&&!route.stacked&&!route.internal&&
          measures.filter(m=>m.repeatStart).length===1&&measures.filter(m=>m.repeatEnd).length===1)route.repeat=true
        else if(measures.some(m=>m.repeatEnd)&&!route.stacked)route.internal=true
        song.parts.push({name,body,bold:false,measures:sec.measures,route})
      }
    }
  }
  numberSections(song.parts)
  song.note='Lead draft. Check pickups, syllables, repeats and meter. Import matching ChordPro alongside the PDF for cleaner lyrics.'
  return song
}
async function readPDF(bytes,name){
  const doc=await pdfjsLib.getDocument({data:bytes,isEvalSupported:false,useSystemFonts:true,disableFontFace:true}).promise
  try{
    if(doc.numPages>30)throw Error('Choose one song at a time (up to 30 pages).')
    let pages=[],paths=[],lead=false
    for(let i=1;i<=doc.numPages;i++){
      const page=await doc.getPage(i),content=await page.getTextContent()
      let items=content.items.filter(a=>a.str?.trim()).map(a=>({s:a.str.trim().replaceAll('\0','ﬁ').normalize('NFKC'),x:a.transform[4],y:page.view[3]-a.transform[5],w:a.width,h:a.height,bold:/bold/i.test(content.styles[a.fontName]?.fontFamily||'')}))
      if(i===1)lead=/-lead-/i.test(name)||items.some(a=>/[\ue000-\uf8ff]/.test(a.s))
      pages.push(items)
      if(lead)paths.push(await geometry(page))
    }
    if(!lead&&pages[0].filter(a=>a.s.includes('|')).length>=3&&!pages[0].some(a=>/Tempo\s*-|CCLI Song|Time\s*-/.test(a.s))){
      const rows=pages.flatMap(page=>{
        const margin=Math.min(...page.map(a=>a.x))
        return group(page).map(r=>({text:asSpacedText(r.items.map(a=>({x:a.x,t:a.s})),margin,false,false),bold:r.items.some(a=>a.bold)}))
      })
      return homeChart(rows,name)
    }
    const song=lead?readLead(pages,paths,name):chordPDF(pages,name)
    let lines=pages.flatMap(page=>group(page,1).map(r=>r.text))
    song.credit=lines.filter(s=>/CCLI (?:Song|License)|^©|^For use solely/.test(s)).join(' · ')
    song.artist=recordingArtist(lines.slice(0,20).join('\n'))
    song.ccli=song.credit.match(/Song #\s*(\d+)/)?.[1]
    return song
  }finally{await doc.destroy()}
}
function followLyricLines(body,reference){
  const letters=s=>s.replace(token,'').replace(/[^\p{L}\p{N}]/gu,'').toLowerCase()
  const lines=reference.split('\n').map(letters).filter(Boolean)
  if(!lines.length||!body||body.includes('[[')||/^[!^]/m.test(body))return null
  const flat=body.replace(/\n/g,' ')
  const positions=[]
  let words=''
  for(const m of flat.matchAll(/\[[^\]]+\]|[\p{L}\p{N}]/gu)){
    if(m[0].startsWith('['))continue
    words+=m[0].toLowerCase()
    positions.push(m.index)
  }
  const breaks=[0]
  let cursor=0
  for(const [i,line] of lines.entries()){
    let at=words.indexOf(line,cursor)
    if(at<0&&line.length>12)at=words.indexOf(line.slice(0,10),cursor)
    if(at<0||at>cursor+4||(!i&&at))return null
    if(i){
      let cut=positions[at]
      const prefix=flat.slice(0,cut).match(/(?:\[[^\]]+\])+$/)?.[0]
      if(prefix)cut-=prefix.length
      breaks.push(cut)
    }
    cursor=at+line.length
    if(words.slice(at,cursor)!==line){
      const last=words.indexOf(line.slice(-6),at+4)
      if(last<0||Math.abs(last+6-cursor)>4)return null
      cursor=last+6
    }
  }
  if(words.length!==cursor)return null
  const aligned=breaks.map((start,i)=>flat.slice(start,breaks[i+1]).trim()).join('\n')
  if(words!==lines.join(''))return aligned
  const guide=reference.replace(token,'')
  const lettersInGuide=[...guide.matchAll(/[\p{L}\p{N}]/gu)]
  let n=0
  return aligned.replace(/\[[^\]]+\]|[\p{L}\p{N}]| +(?=\[)/gu,s=>{
    if(s.startsWith('['))return s
    if(s.trim()){n++;return s}
    if(!n||n>=lettersInGuide.length)return s
    const gap=guide.slice(lettersInGuide[n-1].index+1,lettersInGuide[n].index)
    return gap==='-'?'-':s
  })
}
function checkChordGuide(part,reference,next){
  const changes=body=>{
    const result=[]
    for(const [,group] of body.matchAll(token)){
      for(const symbol of group.split(/\s+/)){
        if(!chordRE.test(symbol))continue
        const key=chartChords(symbol).replace(/[A-G][b#]?/g,n=>'('+pitch(n)+')')
        if(key!==result.at(-1))result.push(key)
      }
    }
    return result
  }
  const expected=changes(reference),actual=changes(part.body)
  if(!expected.length||reference.includes('[[')||/\[[^\]]*\[/.test(reference))return
  const lyrics=s=>s.replace(token,'').replace(/[^\p{L}\p{N}]/gu,'').toLowerCase()
  const sameWords=lyrics(reference)===lyrics(part.body)
  const missingOpening=lyrics(part.body.split('[')[0]).length>=12&&lyrics(reference.split('[')[0]).length<5
  if(sameWords&&(!actual.length||missingOpening&&actual.length<expected.length)){
    part.body=reference
    part.chordReview='Chords from the chord chart. Check the timing.'
    return
  }
  if(expected.length>1&&next&&expected.at(-1)===changes(next.body)[0]&&expected.at(-1)!==actual.at(-1))expected.pop()
  let at=0
  for(const chord of actual)if(chord===expected[at])at++
  if(at===expected.length)return
  if(sameWords&&expected.length>actual.length){
    let found=0
    for(const chord of expected)if(chord===actual[found])found++
    if(found===actual.length){
      const rows=part.body.split('\n'),guideRows=reference.split('\n')
      if(rows.length===guideRows.length&&rows.every((row,i)=>lyrics(row)===lyrics(guideRows[i]))){
        part.body=rows.map((row,i)=>changes(row).length<changes(guideRows[i]).length?guideRows[i]:row).join('\n')
      }else part.body=reference
      part.chordReview='Missing chords filled from the chord chart. Check the timing.'
      return
    }
  }
  part.chordReview='Chord changes differ between the two sheets. Check this section.'
}
function useLineGuide(lead,guide){
  if((lead.ccli&&guide.ccli)?lead.ccli!==guide.ccli:lead.title.toLowerCase()!==guide.title.toLowerCase())return 0
  lead.artist||=guide.artist
  const inKey=body=>body.replace(token,(_,ch)=>'['+transpose(ch,guide.from,lead.from)+']')
  const intro=guide.parts[0]
  if(intro?.name==='Intro'&&!lead.parts.some(p=>p.name==='Intro')&&intro.body.replace(token,'').trim()===''&&/\[[^\]]*[A-G]/.test(intro.body)){
    lead.parts.unshift({...intro,body:inKey(intro.body),chordReview:'Intro from the chord chart. Check the timing.'})
  }
  const ordered=guide.parts.map(g=>lead.parts.find(p=>p.name===g.name))
  const sameSections=ordered.length===lead.parts.length&&ordered.every(Boolean)&&new Set(ordered).size===ordered.length
  if(sameSections)lead.parts=ordered
  let count=0
  const remaining=guide.parts.slice()
  for(const [index,part] of lead.parts.entries()){
    const position=remaining.findIndex(p=>p.name===part.name)
    const match=position<0?null:remaining.splice(position,1)[0]
    if(!match)continue
    if(match.route){
      part.route={...part.route,...match.route}
      if(match.route.internal)delete part.route.repeat
    }
    let aligned=followLyricLines(part.body,match.body.replace(/^\(\s*(?:\[[^\]]+\])?[^)\n]+\)\s*/gm,''))
    if(!aligned&&/^bridge/i.test(part.name)){
      const next=lead.parts[lead.parts.indexOf(part)+1]
      const lines=part.body.split('\n')
      const words=s=>s.replace(token,'').toLowerCase().match(/\p{L}+/gu)||[]
      const extra=words(lines.pop())
      const ending=next&&/^ending/i.test(next.name)&&words(next.body).join(' ')
      if(ending&&extra.length>=3&&extra[0]===words(lines.at(-1)||'').at(-1)&&ending.endsWith(extra.slice(1).join(' '))){
        aligned=followLyricLines(lines.join('\n'),match.body)
      }
    }
    if(aligned)part.body=aligned
    if(lead.from&&guide.from)checkChordGuide(part,inKey(match.body),lead.parts[index+1])
    if(aligned||part.chordReview)count++
  }
  if(count||sameSections)lead.note=''
  if(!sameSections){
    lead.reviewSections=true
    lead.note=''
  }
  return count||Number(sameSections)
}
function combine(text,lead){
  if(!lead.parts.some(p=>p.measures)||((lead.ccli&&text.ccli)?lead.ccli!==text.ccli:lead.title.toLowerCase()!==text.title.toLowerCase()))throw Error('Choose a lead sheet and ChordPro for the same song.')
  text.artist||=lead.artist
  let matched=0,total=0
  for(let part of text.parts){
    const ref=lead.parts.find(p=>p.name===part.name)
    if(!ref||/\[\|\]/.test(part.body))continue
    const aligned=followLyricLines(ref.body,part.body)
    if(aligned){
      part.body=aligned.replace(token,(_,ch)=>'['+transpose(ch,lead.from,text.from)+']')
      const n=Array.from(part.body.matchAll(token)).length
      total+=n;matched+=n
      continue
    }
    const changes=ref.measures.flatMap(bar=>bar.changes.map((c,i)=>({s:transpose(c.s,lead.from,text.from),mark:i?'':'|'+bar.meter+' ',held:c.held})))
    let cursor=0
    part.body=part.body.replace(token,(all,inside)=>{
      const c=inside.replace(/^\|\s*/,'')
      total++
      const ix=changes.findIndex((a,i)=>i>=cursor&&i<=cursor+3&&a.s===c&&!a.held)
      if(ix<0)return all
      matched++
      let skipped=changes.slice(cursor,ix).filter(a=>a.held).map(a=>'['+a.mark+a.s+']').join('')
      cursor=ix+1
      return skipped+'['+changes[ix].mark+c+']'
    })
  }
  text.note='Matched '+matched+' of '+total+' section chords to the lead sheet. Review pickups, bar lines and repeats.'
  text.key=lead.key
  return text
}

function suggestedOrder(parts){
  const order=[],reasons=[]
  function add(part,reason=''){
    order.push(part)
    reasons.push(reason)
  }
  const source=(name,page)=>name+(page?', p. '+page:'')
  let list=parts.slice()
  const verses=list.filter(p=>p.route?.stacked)
  const moved=new Map()
  if(verses.length>1&&verses.every((p,i)=>list.indexOf(p)===list.indexOf(verses[0])+i)){
    const turns=list.filter(p=>/^Turnaround/i.test(p.name))
    if(turns.length===verses.length-1&&list.indexOf(turns[0])>list.indexOf(verses.at(-1))){
      list=list.filter(p=>!verses.slice(1).includes(p))
      turns.forEach((turn,i)=>{
        list.splice(list.indexOf(turn)+1,0,verses[i+1])
        moved.set(verses[i+1],'Estimated from verses printed on the same staff')
      })
    }
  }
  const jump=list.findIndex(p=>p.route?.back)
  const segno=list.findIndex(p=>p.route?.segno)
  const to=list.findLastIndex((p,i)=>i<=jump&&p.route?.toCoda)
  const coda=list.findIndex((p,i)=>i>=jump&&p.route?.coda)
  for(let i=0;i<list.length;i++){
    const part=list[i],route=part.route||{}
    add(part,moved.get(part))
    if(route.repeat)add(part,(route.guidePage?source('Chord sheet',route.guidePage):'Lead sheet')+' · Repeat signs around this section')
    if(route.target){
      const matches=list.filter(p=>p.name===route.target)
      if(matches.length===1&&matches[0]!==part&&matches[0]!==list[i+1]){
        const why=route.direction?'“'+route.direction+'” after '+part.name:part.name+' leads back to '+route.target
        add(matches[0],source('Chord sheet',route.guidePage)+' · '+why)
      }
    }
    if(i!==jump)continue
    const from=route.back==='DC'?0:segno
    const next=list[i+1]
    const ref=source('Lead sheet',route.backPage)
    if(next?.route?.stacked&&from>=0&&list[from].route?.stacked){
      if(!next.route.target&&to>from&&/^Chorus/.test(list[to].name)){
        add(next,moved.get(next));i++
        add(list[to],ref+' · Likely repeat after '+next.name+' based on the coda mark')
      }
      continue
    }
    const end=route.fine?list.findIndex(p=>p.route?.fineStop):to
    if(from<0||end<from||end>i||(!route.fine&&coda<0)||route.target)continue
    const reason=ref+' · '+(route.back==='DC'?'Back to the start':'Back to the sign')+' after '+part.name
    for(const repeated of list.slice(from,end+1))add(repeated,reason)
    if(route.fine)break
    i=Math.max(i,coda-1)
  }
  return {order,reasons}
}

function melodyPitch(step,key){
  const degree=((step+3)%7+7)%7
  const letter='CDEFGAB'[degree]
  const fifths=['Cb','Gb','Db','Ab','Eb','Bb','F','C','G','D','A','E','B','F#','C#'].indexOf(key)-7
  const offset=fifths>0&&'FCGDAEB'.indexOf(letter)<fifths?1:
    fifths<0&&fifths>=-7&&'BEADGCF'.indexOf(letter)<-fifths?-1:0
  return 72+Math.floor((step+3)/7)*12+[0,2,4,5,7,9,11][degree]+offset
}
function melodyNotes(pages,paths,key){
  const found=new Map()
  for(const [page,ps] of paths.entries()){
    const clefs=ps.filter(p=>p.n===468&&Math.abs(p.h+31.7)<1)
    const heads=ps.filter(p=>(p.n===32||p.n===71)&&Math.abs(p.w-5.7)<.25&&Math.abs(p.h+4.8)<.25)
    for(const clef of clefs){
      const top=clef.y-25.6
      const line=ps.find(p=>p.n===6&&p.w>19&&Math.abs(p.h)<.05&&Math.abs(p.y-top)<.4)
      if(!line)continue
      const lyrics=pages[page].some(a=>a.y>line.y+22&&a.y<line.y+83&&a.h>=8&&/[a-z]{2}/.test(a.s)&&!/coda|CCLI|©|Fine|D\.S\./i.test(a.s))
      if(!lyrics)continue
      for(const head of heads){
        const x=head.x+head.w/2,y=head.y+head.h/2
        const pos=(line.y-y)/2.275,step=Math.round(pos)
        if(x<clef.x+18||step>8||step< -16||Math.abs(step-pos)>.16)continue
        const midi=melodyPitch(step,key)
        if(!found.has(midi))found.set(midi,{midi,x,y,page})
      }
    }
  }
  return [...found.values()].sort((a,b)=>b.midi-a.midi)
}

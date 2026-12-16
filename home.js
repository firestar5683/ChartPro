function homeKey(chords){
  const notes=[...chords.matchAll(/(?:^|[\s|:<\[])([A-G][#b]?)(m(?!aj))?/g)]
  if(!notes.length)throw Error('No readable chord rows found. Choose a chart with bar lines and chords above the lyrics.')
  const scores=keys.map((key,i)=>{
    let score=0
    for(const [,note,m] of notes){
      const step=(12+pitch(note)-i)%12
      score+=(m?[1,0,3,0,3,0,0,1,0,4,0,0]:[5,0,1,0,0,4,0,4,0,1,1,0])[step]
    }
    return score
  })
  const best=scores.indexOf(Math.max(...scores))
  return notes.find(m=>pitch(m[1])===best)?.[1]||keys[best]
}
function homeChart(rows,file){
  const spaces=pt=>' '.repeat(Math.max(0,Math.min(160,Math.round(pt/width(' ')))))
  if(rows.length>4000||rows.some(r=>r.text.length>6000))throw Error('Choose a shorter Word chart.')
  const lines=rows.flatMap(r=>r.text.split(/[\r\n\v\f\u2028]/).map(raw=>{
    let s=spaces(r.indent||0)
    for(const [j,chunk] of raw.replaceAll('♭','b').replaceAll('♯','#').replaceAll('\u00a0',' ').split('\t').entries()){
      if(j){
        const x=width(s,12,r.bold,r.italic),stop=r.tabs?.find(t=>t>x+1)
        s+=spaces(stop?stop-x:36-x%36)||' '
      }
      s+=chunk
    }
    return {...r,s:s.trimEnd()}
  })).filter(r=>r.s&&!/^\s*\(?\d+\s+of\s+\d+\)?\s*$/i.test(r.s))
  const first=lines.findIndex(r=>/[|¦]/.test(r.s)&&/[A-G]/.test(r.s))
  if(first<0)throw Error('Choose a chart with editable text and bar lines such as | G | D |.')
  const header=lines.slice(0,first).map(r=>r.s.trim()).join(' ')
  const title=first?lines[0].s.trim():file.replace(/\.[^.]+$/,'')
  const song=base(title)
  song.meter=header.match(/\b\d{1,2}\s*\/\s*\d{1,2}\b/)?.[0].replace(/ /g,'')||'4/4'
  song.bpm=header.match(/(\d{2,3}(?:\.\d+)?)\s*bpm/i)?.[1]||header.match(/bpm\s*[:=]?\s*(\d{2,3}(?:\.\d+)?)/i)?.[1]||''
  const capo=(header+' '+file).match(/capo\s*[:=]?\s*(\d+)/i)?.[1]
  const key=header.match(/\b[Kk]ey(?: of)?\s*[:=]?\s*([A-G][#b]?)\b/)?.[1]||file.match(/(?:^|[ (])([A-G][#b]?)\)?\.(?:docx?|pdf)$/i)?.[1]
  let part,top,cues=[],all='',reduced=false
  const add=name=>{part={name,body:''};song.parts.push(part)}
  function emit(lyric){
    if(!part)add(lyric?'Verse 1':'Intro')
    let chords=top?.s||'',words=lyric?.s||''
    const bold=!!(top?.bold||lyric?.bold)
    if(lyric?.italic&&!/^chorus/i.test(part.name))part.italic=true
    all+=' '+chords
    const verse=part.name.match(/^Verse (\d+)$/i)
    const prefix=part.body?0:width((verse?verse[1]+'.':part.name+':')+'      ')
    const barX=[...chords.matchAll(/[|:]+/g)].map(m=>width(chords.slice(0,m.index),12,bold))
    const marks=[]
    for(const cue of cues){
      let text=cue.s.trim().replace(/^\|\s*(\d+\/\d+)\s*\|$/,'$1')
      const x=width(cue.s,12,true)-width(cue.s.trim(),12,true)/2
      if(text==='@'){
        const sym=chordSpans(chords).sort((a,b)=>Math.abs(width(chords.slice(0,a.start))-x)-Math.abs(width(chords.slice(0,b.start))-x))[0]
        if(sym){chords=chords.slice(0,sym.end)+'@'+chords.slice(sym.end);continue}
      }
      const bar=Math.max(1,barX.filter(v=>v<=x).length)
      marks.push('^'+bar+' '+text)
    }
    if(prefix&&lyric){
      const skip=Math.round(prefix/width(' '))
      chords=chords.slice(Math.min(skip,chords.search(/\S/)<0?0:chords.search(/\S/)))
    }
    const fit=(s,limit,italic=false)=>{
      s=s.replace(/ {150,}/g,' '.repeat(140))
      while(width(s,12,bold,italic)>limit){
        const gaps=[...s.matchAll(/ {2,}/g)]
        if(!gaps.length)break
        const at=gaps.reduce((a,b)=>a[0].length>=b[0].length?a:b).index
        s=s.slice(0,at)+s.slice(at+1);reduced=true
      }
      return s
    }
    chords=fit(chords,441-prefix)
    const italic=part.italic||/^chorus/i.test(part.name)
    words=fit(words,461-prefix,italic)
    const pairs=[]
    let limit=461-prefix
    while(width(words,12,bold,italic)>limit){
      let cut=0
      for(const match of words.matchAll(/ +/g)){
        if(width(words.slice(0,match.index),12,bold,italic)>limit)break
        cut=match.index
      }
      if(!cut)break
      let split=chords.length
      for(const bar of chords.matchAll(/\|/g)){
        if(width(chords.slice(0,bar.index),12,bold)>=width(words.slice(0,cut),12,bold,italic)-4){split=bar.index;break}
      }
      pairs.push([chords.slice(0,split).trimEnd(),words.slice(0,cut)])
      words=words.slice(cut).trimStart();chords=chords.slice(split)
      limit=461;reduced=true
    }
    pairs.push([chords,words])
    part.body=[part.body,...marks,...pairs.map(([c,w])=>(bold?'!':'')+'[['+c+']]'+w)].filter(Boolean).join('\n')
    top=null;cues=[]
  }
  for(const r of lines.slice(Math.max(0,first-1))){
    if(r===lines[first-1]&&(/capo/i.test(r.s)||!/^\s*(?:\(|@|[A-Za-z ]+\d*:\s*$)/.test(r.s)))continue
    if(/^(?:CCLI |©|For use solely)/i.test(r.s.trim()))break
    if(/^\s*(?:\|\s*\d+\/\d+\s*\||@|\([^|]+\))\s*$/.test(r.s)&&!/capo/i.test(r.s)){cues.push(r);continue}
    const label=r.s.match(/^\s*(?:(\d{1,2})\.|([A-Za-z][\w /&()’'\-]{0,33}):)\s*/)
    if(label)r.s=r.s.slice(label[0].length)
    const chord=/[|¦]/.test(r.s)&&/^(?:\s|[|¦:/<>[\]@.()0-9-]|[A-G][#b]?(?:m|dim|sus|maj|add|aug|[\d#b()-])*(?=$|[\s|/:@>\]]))+/.test(r.s.trimStart())&& !/^[^|¦]*[a-z]{4,}.*:\|/.test(r.s)
    if(top&&(chord||!r.s))emit()
    if(label)add(label[1]?'Verse '+label[1]:label[2].trim())
    if(!r.s)continue
    if(chord){
      r.s=r.s.replaceAll('¦','|')
      top=r
      if(label)emit()
    }else emit(r)
  }
  if(top)emit()
  if(part&&cues.length)part.body+='\n'+cues.map(c=>'^'+c.s.trim()).join('\n')
  song.parts=song.parts.filter(p=>p.body)
  const inferred=homeKey(all)
  song.from=song.key=key&&/^[A-G][#b]?$/.test(key)?key:inferred
  if(capo&&+capo<=11){
    song.acoustic=true;song.capo=+capo
    song.key=key&&pitch(key)===(pitch(inferred)+song.capo)%12?key:keys[(pitch(inferred)+song.capo)%12]
    song.from=inferred
  }
  song.note='Imported copy. Check key, spacing and cues.'+(reduced?' Wide gaps were tightened to fit.':'')
  return song
}

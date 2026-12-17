if (mode === 'remember') {
  if (location.origin !== 'https://profile.ccli.com') return
  const option = [...document.querySelectorAll('input[type="checkbox"]')].find(box =>
    [...box.labels].some(label => label.innerText.trim() === 'Keep me signed in' && label.getClientRects().length))
  if (option && !option.disabled && !option.checked) option.click()
  return
}
if (location.origin !== 'https://songselect.ccli.com') return {state:'account'}
if (document.title === 'Error' && /error occurred while processing your request/i.test(document.body?.innerText))
  return {state:'serviceError'}
if (mode === 'waiting') return {state:'wait'}
const visible = el => el && el.getClientRects().length && !el.disabled
const clean = text => text.replace(/\s+/g, ' ').trim()
const signIn = [...document.querySelectorAll('a,button')].find(el =>
  visible(el) && (/^sign in$/i.test(clean(el.innerText)) || /^sign in$/i.test(el.title)))
const profile = !!document.querySelector('button[title="Profile"], #ProfileNavUpgradeLink')
if (mode === 'probe') return profile || signIn ? {state:'probe',signedIn:profile&&!signIn} : {state:'wait'}
if (mode === 'login' || mode === 'account') {
  if (profile && !signIn) return {state:'connected'}
  if (signIn && mode === 'login') {
    signIn.click()
    return {state:'signingIn'}
  }
  return {state:'wait'}
}
if (mode === 'search') {
  const results = []
  for (const a of document.querySelectorAll('a.song-item[href]')) {
    const match = a.pathname.match(/^\/songs\/(\d+)\/[^/]+\/?$/)
    if (!match || a.origin !== location.origin) continue
    const path = a.pathname.replace(/\/$/, '')
    const lines = a.innerText.split('\n').map(clean).filter(Boolean)
    if (!lines.length) continue
    const formats = [...document.querySelectorAll('a[href]')].filter(link =>
      link.origin === location.origin && link.pathname.startsWith(path+'/')).map(link=>link.pathname.split('/').pop())
    const type = formats.includes('viewleadsheet') ? 'lead' : formats.includes('viewchordsheet') ? 'chords' : ''
    if (!type || results.some(r=>r.id===match[1])) continue
    results.push({title:lines[0],detail:lines[1]||'',id:match[1],path,type,hasVocal:formats.includes('viewvocalsheet'),hasGuide:type==='lead'&&formats.includes('viewchordsheet')})
    if (results.length === 10) break
  }
  if (results.length || document.querySelector('a.song-item[href]') ||
      /no (songs|results)|couldn.t find|did not find|no matches|0 song results\b/i.test(document.body.innerText))
    return {state:'results',results,signedIn:profile&&!signIn}
  if (location.pathname.startsWith('/songs/') && document.querySelector('h1')) {
    const link = document.querySelector('a[href$="/viewleadsheet"]') || document.querySelector('a[href$="/viewchordsheet"]')
    if (link) return {state:'results',signedIn:profile&&!signIn,results:[{title:document.querySelector('h1').innerText,
      id:link.pathname.split('/')[2],path:link.pathname.split('/').slice(0,4).join('/'),detail:'',hasVocal:!!document.querySelector('a[href$="/viewvocalsheet"]'),hasGuide:link.pathname.endsWith('viewleadsheet')&&!!document.querySelector('a[href$="/viewchordsheet"]'),type:link.pathname.endsWith('viewleadsheet')?'lead':'chords'}]}
  }
  return {state:'wait'}
}
if (mode !== 'download' || location.pathname !== expected) return {state:'wait'}
if (signIn && !profile) return {state:'account'}
if (!profile && /sign in to (access|view|download|see)/i.test(document.body.innerText)) return {state:'account'}
const lead = expected.endsWith('/viewleadsheet') || expected.endsWith('/viewvocalsheet')
const ready = lead ? document.querySelector('svg .measure, svg .staff, svg .note, svg .page-margin') : document.querySelector('code')
if (!profile || (lead&&!ready)) return {state:'wait'}
const buttons = [...document.querySelectorAll('button')].filter(visible)
const target = buttons.find(btn=>lead ? btn.id==='leadSheetDownloadButton' || btn.id==='vocalSheetDownloadButton' || btn.title==='Download' || /^Download$/i.test(clean(btn.innerText))
  : /Download PDF/i.test(btn.innerText))
if (target) {
  const key=buttons.map(b=>clean(b.innerText).replace('♭','b').replace('♯','#')).find(t=>/^[A-G][b#]?$/.test(t))
  setTimeout(()=>target.click(),0)
  return {state:'requested',key:key||''}
}
const menu = buttons.find(b=>b.title==='Export'||(!lead && b.title==='Download'))
if (menu && !opened) {menu.click();return {state:'menu'}}
return {state:'wait'}

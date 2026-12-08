import { icon } from './icons.js';

const main = document.querySelector('main');
const dialog = document.querySelector('#chat');
const toast = document.querySelector('#toast');
const question = document.querySelector('#question');
const escape = text => String(text ?? '').replace(/[&<>"']/g, m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
const normalize = text => text.normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
const link = (url,label) => `<a href="${escape(url)}" target="_blank" rel="noopener noreferrer">${escape(label)} ↗</a>`;
const heading = (title,detail) => `<header class="hero"><h1>${escape(title)}</h1><p>${escape(detail)}</p></header>`;
const stages = ['Shortlisted','Preparing','Submitted','Decision received'];
const fullView = [0,0,960,497];
const motion = matchMedia('(prefers-reduced-motion: no-preference)');
const state = { page:'explore', country:'', region:'', query:'', field:'', compare:[], view:fullView, frame:0, feed:null, feedError:false };
let plans = {};
let preferences = {};
try {
  const stored = JSON.parse(localStorage.getItem('globe-esf-plans'));
  if (stored && typeof stored === 'object' && !Array.isArray(stored)) plans = stored;
  preferences = JSON.parse(localStorage.getItem('globe-esf-profile')) || {};
} catch {}
let catalog, map, currentChat = '', pending = false, timer, searchTimer;

function notice(message) {
  toast.hidden = false;
  toast.textContent = message;
  clearTimeout(timer);
  timer = setTimeout(()=>{toast.hidden = true;},2500);
}
function storePlans() {
  try { localStorage.setItem('globe-esf-plans',JSON.stringify(plans)); }
  catch { notice('Browser storage is unavailable. Changes will last for this session.'); return false; }
  return true;
}
async function request(url, body) {
  const response = await fetch(url, body && {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Unable to load this view.');
  return data;
}
const country = code => catalog.countries.find(c => c.code === code);
const count = code => catalog.programs.filter(p => p.country === code).length;
const countryOptions = (selected, label='All destinations') => `<option value="">${label}</option>` +
  catalog.countries.map(c=>`<option value="${c.code}" ${c.code===selected?'selected':''}>${escape(c.name)}</option>`).join('');

function mapMarkup() {
  const codes = new Map(catalog.countries.map(c=>[c.iso,c.code]));
  return `<svg class="map-stage" viewBox="${state.view.join(' ')}" role="group" tabindex="0" aria-label="World map of study destinations. Use the arrow keys to pan.">
    <path class="gridlines" d="${map.grid}"></path>
    ${map.boundaries.map(b=>`<path class="geo${codes.has(b.id)?' available':''}" ${codes.has(b.id)?`data-geo="${codes.get(b.id)}"`:''} d="${b.path}"></path>`).join('')}
    ${map.markers.map(m=>`<g role="button" tabindex="0" class="marker" data-map="${m.code}" aria-label="${escape(country(m.code).name)}" aria-pressed="false" transform="translate(${m.point.join(' ')})"><title>${escape(country(m.code).name)}</title><circle class="halo" r="4.6"/><circle r="5"/></g>`).join('')}
  </svg>`;
}

function updateContext() {
  const panel = document.querySelector('.context');
  if (!panel) return;
  const c = country(state.country);
  panel.querySelector('.context-info').innerHTML = c ? `
    <span class="code">${c.code}</span><small>${c.region} · ${c.currency}</small><h2>${escape(c.name)}</h2><p>${escape(c.note)}</p>
    <div class="context-links">${link(c.portal,'Official study guide')}${link(c.immigration,'Immigration authority')}</div>
    <div class="card-actions"><a class="button" href="#programs?country=${c.code}">Browse ${count(c.code)} ${count(c.code)===1?'listing':'listings'} ${icon('arrow')}</a><button type="button" class="button light" data-chat>Ask about ${escape(c.name)}</button></div>
  ` : '<span class="code">' + icon('pin') + '</span><h2>Choose a destination</h2><p>Select a map marker or use the country menu to see study guides and graduate program listings.</p>';
  panel.querySelector('select').value = c?.code || '';
  for (const element of main.querySelectorAll('[data-geo]')) element.classList.toggle('selected',element.dataset.geo===state.country);
  for (const element of main.querySelectorAll('[data-map]')) element.setAttribute('aria-pressed',String(element.dataset.map===state.country));
}

function moveMap(next, animate=true) {
  cancelAnimationFrame(state.frame);
  const svg = main.querySelector('.map-stage');
  if (!svg) return;
  const from = state.view;
  const start = performance.now();
  function draw(now) {
    if (!svg.isConnected) return;
    const t = animate && motion.matches ? Math.min(1,(now-start)/330) : 1;
    state.view = next.map((v,i)=>from[i]+(v-from[i])*(1-(1-t)**3));
    svg.setAttribute('viewBox',state.view.join(' '));
    if (t<1) state.frame=requestAnimationFrame(draw);
  }
  draw(start);
}

function selectMap(code) {
  state.country = code;
  updateContext();
  const point = map.markers.find(m=>m.code===code)?.point;
  if (point) moveMap([Math.max(-25,Math.min(480,point[0]-237)),Math.max(-25,Math.min(260,point[1]-125)),475,246]);
  else moveMap(fullView);
}

function destinationCards() {
  const rows = catalog.countries.filter(c=>(!state.region || c.region===state.region) && (!state.query || normalize(c.name+' '+c.region).includes(normalize(state.query))));
  const collection = rows.length ? rows.map(c=>`<article class="card">
    <span class="code">${c.code}</span><h3>${escape(c.name)}</h3><p>${escape(c.region)} · ${count(c.code)} program listings</p>
    <div class="card-actions"><button class="button light" data-country="${c.code}">Show on map</button><button class="chip" data-compare="${c.code}" aria-pressed="${state.compare.includes(c.code)}">Compare</button></div>
  </article>`).join('') : '<p class="empty">No matching destinations. Try a different country or region.</p>';
  main.querySelector('#destinations').innerHTML = collection;
  const compare = main.querySelector('#compare');
  compare.hidden = !state.compare.length;
  compare.innerHTML = state.compare.length ? `<h2>Compare destinations</h2><p class="muted">Select up to three countries.</p><table><thead><tr><th scope="col">Destination</th><th scope="col">Currency</th><th scope="col">Listings</th><th scope="col">Official resources</th></tr></thead><tbody>${state.compare.map(code=>{
    const c=country(code);
    return `<tr><th scope="row">${escape(c.name)} <button type="button" class="chip" data-remove="${code}" aria-label="Remove ${escape(c.name)} from comparison">×</button></th><td>${c.currency}</td><td>${count(code)}</td><td>${link(c.portal,'Study guide')} · ${link(c.immigration,'Immigration')}</td></tr>`;
  }).join('')}</tbody></table>` : '';
}

function explore() {
  state.view = fullView;
  main.innerHTML = heading('Explore study destinations','Compare countries, find graduate programs, and plan your next application from official sources.') +
    `<div class="map-layout"><section class="map-card"><div class="map-head"><h2>World study map</h2><div class="map-control"><button type="button" data-zoom="in" aria-label="Zoom in">+</button><button type="button" data-zoom="out" aria-label="Zoom out">−</button><button type="button" data-zoom="reset" aria-label="Reset map">⌂</button></div></div>
      ${mapMarkup()}<p class="map-foot">${catalog.countries.length} destinations with study guides</p></section>
      <section class="context"><div class="context-info"></div><label for="map-country" class="sr">Map destination</label><select id="map-country">${countryOptions(state.country,'Select a destination')}</select></section></div>
      <section><div class="section-head"><h2>Destinations</h2><a href="#programs">Browse all programs →</a></div>
      <div class="regions" aria-label="Filter destinations by region">${['',...new Set(catalog.countries.map(c=>c.region))].map(name=>`<button class="chip" data-region="${escape(name)}" aria-pressed="${state.region===name}">${escape(name||'All regions')}</button>`).join('')}</div>
      <div id="compare" class="compare-sheet" hidden></div><div class="card-grid" id="destinations"></div></section>`;
  destinationCards();
  updateContext();
}

function programCard(p, saved=false) {
  const entry = plans[p.id];
  return `<article class="card"><span class="code">${p.country}</span><p>${escape(p.school)}</p><h3>${escape(p.title)}</h3><p>${escape(country(p.country).name)} · ${escape(p.field)}</p>
    <div class="card-actions">${link(p.url,'Official program page')}${p.faculty?link(p.faculty,'Faculty directory'):''}</div>
    <div class="card-actions"><button type="button" class="button light" data-save="${p.id}" aria-pressed="${Boolean(entry)}">${icon('bookmark')}${entry?'Remove from shortlist':'Save program'}</button></div>
    ${saved ? `<label>Application stage <select class="select" data-stage="${p.id}">${stages.map(stage=>`<option ${stage===entry.stage?'selected':''}>${stage}</option>`).join('')}</select></label><label>Application notes<textarea class="note-input" rows="2" maxlength="1200" data-note="${p.id}">${escape(entry.note)}</textarea></label>`:''}
  </article>`;
}

function results() {
  const target = main.querySelector('#results');
  if (!target) return;
  const q = normalize(state.query.trim());
  const match = item => !state.country || item.country === state.country || (item.country==='EU' && country(state.country)?.region==='Europe');
  if (state.page==='funding') {
    const rows = catalog.funding.filter(f=>match(f) && normalize(f.title+' '+f.provider).includes(q));
    target.innerHTML = rows.map(f=>`<article class="card"><span class="code">${f.country}</span><p>${escape(f.provider)}</p><h3>${escape(f.title)}</h3><div class="card-actions">${link(f.url,'Eligibility and application')}</div></article>`).join('');
    if (!rows.length) target.innerHTML='<p class="empty">No funding entries match your filters.</p>';
    return;
  }
  const rows = state.page==='saved' ? catalog.programs.filter(p=>plans[p.id]) :
    catalog.programs.filter(p=>match(p) && (!state.field||p.field===state.field) && normalize([p.school,p.title,p.field,country(p.country).name].join(' ')).includes(q));
  target.innerHTML = rows.map(p=>programCard(p,state.page==='saved')).join('');
  if (!rows.length) target.innerHTML = '<p class="empty">' + (state.page==='saved'?'Save a program from the Programs page to start your shortlist.':'No program listings match your filters.') + '</p>';
}
function listPage() {
  const funding = state.page==='funding';
  const saved = state.page==='saved';
  main.innerHTML=heading(saved?'My shortlist':funding?'Scholarships and funding':'Graduate programs',
    saved?'Track applications and keep notes in this browser.':funding?'Find scholarship providers and check their eligibility, award terms, and deadlines.':'Browse selected programs and departmental listings. Open the university’s page for fees and admissions details.') +
    (saved?`<form class="filters study-profile" id="study-profile"><label>Research interest<input name="interest" maxlength="120" value="${escape(preferences.interest)}"></label><label>Target intake<input name="intake" maxlength="60" value="${escape(preferences.intake)}" placeholder="e.g. Fall 2027"></label><button type="submit" class="button light">Save preferences</button>${preferences.interest?`<a class="button light" href="#programs?${escape(new URLSearchParams({q:preferences.interest}).toString())}">Search my interest</a>`:''}</form>`:`<div class="filters"><input type="search" id="list-query" aria-label="Filter listings" placeholder="Search listings" value="${escape(state.query)}"><select id="list-country" aria-label="Filter by country">${countryOptions(state.country)}</select>
    ${funding?'':`<select id="list-field" aria-label="Filter by subject"><option value="">All subjects</option>${[...new Set(catalog.programs.map(p=>p.field))].map(field=>`<option ${field===state.field?'selected':''}>${escape(field)}</option>`).join('')}</select>`}</div>`) +
    '<div class="card-grid" id="results" aria-live="polite"></div>';
  results();
}

function renderFeed() {
  const target=main.querySelector('#feed');
  if (!target) return;
  if (state.feedError) { target.innerHTML='<p class="empty">Updates could not load. Try refreshing the feed.</p>'; return; }
  const items=state.feed?.items || [];
  const active = state.feed?.sources.filter(s=>s.lastSuccess).length ?? 0;
  target.innerHTML = state.feed ? `<p class="muted">${active} of ${state.feed.sources.length} sources have returned articles in this session. Last successful results are kept while the service is running.</p>
    <ul class="source-list">${state.feed.sources.map(s=>`<li>${escape(s.name)} · ${s.lastSuccess ? (s.checked===s.lastSuccess?'Updated':'Using last results') : s.checked?'Unavailable':'Awaiting first check'}</li>`).join('')}</ul>` +
    (items.length ? '<div class="feed-list">'+items.map(i=>`<article class="feed-row"><p class="muted">${escape(i.source)} · ${escape(i.date.slice(0,10))}</p>${link(i.url,i.title)}</article>`).join('')+'</div>' :
      '<p class="empty">No publisher entries are available yet. Refresh after the next source check.</p>') : '<p class="empty">Loading official publisher updates…</p>';
}

async function loadFeed() {
  try { state.feed=await request('/api/feed'); state.feedError=false; }
  catch { state.feedError=true; }
  renderFeed();
}

function route() {
  const [page,raw] = location.hash.slice(1).split('?');
  const params = new URLSearchParams(raw);
  state.page = ['programs','funding','updates','saved'].includes(page)?page:'explore';
  state.country = country(params.get('country'))?.code || '';
  state.query = params.get('q')?.slice(0,120) || '';
  state.field = '';
  for (const nav of document.querySelectorAll('[data-nav]')) {
    if (nav.dataset.nav===state.page) nav.setAttribute('aria-current','page');
    else nav.removeAttribute('aria-current');
  }
  if (state.page==='explore') explore();
  else if (state.page==='updates') {
    main.innerHTML=heading('Updates from publishers','Research and university news from the linked publishers. The service checks their RSS feeds every 30 minutes while running.')+'<div class="section-head"><h2>Latest articles</h2><button class="button light" id="refresh-feed">Refresh feed</button></div><div id="feed" aria-live="polite"></div>';
    renderFeed();
    loadFeed();
  } else listPage();
}

function openChat() {
  currentChat = state.country;
  if (!dialog.open) dialog.showModal();
  question.focus();
}
function chatMessage(label,text,sources=[]) {
  const article=document.createElement('article');
  const heading=document.createElement('strong');
  const content=document.createElement('p');
  heading.textContent=label;
  content.textContent=text;
  article.append(heading,content);
  for (const source of sources) {
    const a=document.createElement('a');
    a.href=source.url;
    a.target='_blank';
    a.rel='noopener noreferrer';
    a.textContent=source.title+' ↗';
    article.append(a);
  }
  document.querySelector('#conversation').append(article);
  article.scrollIntoView({block:'nearest'});
}
async function chat(message) {
  if(!message || pending)return;
  pending=true;
  const send=document.querySelector('#chat-form button');
  const status=document.querySelector('#chat-status');
  send.disabled=true;
  question.value='';
  chatMessage('You',message);
  status.textContent='Searching Globe-ESF sources…';
  try {
    const answer=await request('/api/assistant',{message,country:currentChat});
    document.querySelector('#chat-mode').textContent=answer.mode==='ai'?'AI with directory sources':'Globe-ESF directory';
    chatMessage('Study Assistant',answer.answer,answer.sources);
  } catch(error) { status.textContent=error.message; question.value=message; return; }
  finally { pending=false; send.disabled=false; }
  status.textContent='';
}

document.addEventListener('click',event=>{
  const action=event.target.closest('button, [data-geo], [data-map]');
  if(!action || !catalog)return;
  const { chat:launch, prompt, zoom, geo, map:marker, country:code, region, compare, remove, save }=action.dataset;
  if(launch!==undefined)openChat();
  if(prompt)chat(prompt);
  if(action.id==='close-chat')dialog.close();
  if(action.id==='refresh-feed')loadFeed();
  if(geo || marker || code) {
    selectMap(geo || marker || code);
    if (code) main.querySelector('.map-card').scrollIntoView({block:'nearest'});
  }
  if(region!==undefined){
    state.region=region;
    for(const chip of main.querySelectorAll('[data-region]'))chip.setAttribute('aria-pressed',String(chip.dataset.region===region));
    destinationCards();
  }
  if(compare || remove) {
    const key=compare||remove;
    if(state.compare.includes(key))state.compare=state.compare.filter(c=>c!==key);
    else if(state.compare.length<3)state.compare.push(key);
    else { notice('Compare up to three destinations.'); return; }
    destinationCards();
    main.querySelector(`[data-compare="${key}"]`)?.focus({preventScroll:true});
  }
  if(zoom==='reset')selectMap('');
  if(zoom==='in'||zoom==='out'){
    const f=zoom==='in'?.73:1.37;
    const [x,y,w,h]=state.view;
    if(w*f>=115 && w*f<=1220)moveMap([x+w*(1-f)/2,y+h*(1-f)/2,w*f,h*f]);
  }
  if(save){
    if(plans[save])delete plans[save];
    else plans[save]={stage:stages[0],note:''};
    const stored=storePlans();
    if(stored)notice(plans[save]?'Added to shortlist.':'Removed from shortlist.');
    results();
    main.querySelector(`[data-save="${save}"]`)?.focus({preventScroll:true});
  }
});

main.addEventListener('keydown',event=>{
  const marker=event.target.closest('[data-map]');
  if(marker && ['Enter',' '].includes(event.key)){event.preventDefault();selectMap(marker.dataset.map);}
  const direction={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[event.key];
  if(direction && event.target.closest('.map-stage')){
    const [x,y,w,h]=state.view;
    event.preventDefault();
    moveMap([x+direction[0]*w*.13,y+direction[1]*h*.13,w,h]);
  }
});
main.addEventListener('submit',event=>{
  if(event.target.id!=='study-profile')return;
  event.preventDefault();
  preferences=Object.fromEntries(new FormData(event.target));
  try { localStorage.setItem('globe-esf-profile',JSON.stringify(preferences)); }
  catch { notice('Browser storage is unavailable. Preferences will last for this session.'); return; }
  listPage();
  notice('Study preferences saved.');
});
main.addEventListener('input',event=>{
  if(event.target.id==='list-query') {
    state.query=event.target.value;
    clearTimeout(searchTimer);
    searchTimer=setTimeout(results,80);
  }
  const id=event.target.dataset.note;
  if (id && plans[id]) { plans[id].note=event.target.value;storePlans(); }
});
main.addEventListener('change',event=>{
  const target=event.target;
  if(target.id==='map-country')selectMap(target.value);
  if(target.id==='list-country'){state.country=target.value;results();}
  if(target.id==='list-field'){state.field=target.value;results();}
  const id=target.dataset.stage;
  if(id && plans[id]){plans[id].stage=target.value;storePlans();}
});
document.querySelector('#global-search').addEventListener('submit',event=>{
  event.preventDefault();
  if(!catalog)return;
  const q=document.querySelector('#query').value.trim();
  const c=catalog.countries.find(item=>normalize(item.name)===normalize(q));
  location.hash=c?'explore?country='+c.code:'programs?'+new URLSearchParams({q});
  if(c && state.page==='explore')selectMap(c.code);
});
document.querySelector('#chat-form').addEventListener('submit',event=>{event.preventDefault();chat(question.value.trim());});
for(const el of document.querySelectorAll('[data-icon]'))el.innerHTML=icon(el.dataset.icon);
window.addEventListener('hashchange',()=>{if(catalog){route();if(state.page==='explore'&&state.country)selectMap(state.country);}});
setInterval(()=>{if(state.page==='updates'&&catalog)loadFeed();},60_000);
try{
  [catalog,map]=await Promise.all([request('/api/catalog'),request('/api/map')]);
  document.querySelector('#chat-mode').textContent=catalog.model==='ai'?'AI with directory sources':'Globe-ESF directory';
  route();
  if(state.page==='explore'&&state.country)selectMap(state.country);
}catch(error){main.innerHTML='<p class="empty">'+escape(error.message)+'</p>';}

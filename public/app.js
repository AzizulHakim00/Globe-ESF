import { mountGlobe } from './globe.js';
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
const motion = matchMedia('(prefers-reduced-motion: no-preference)');
const state = { page:'feed', country:'', region:'', query:'', field:'', compare:[], feed:null, feedError:false, feedFilter:'', feedLimit:8 };
let plans = {};
let preferences = {};
const savedNews = new Map();
try {
  const stored = JSON.parse(localStorage.getItem('globe-esf-plans'));
  if (stored && typeof stored === 'object' && !Array.isArray(stored)) plans = stored;
  preferences = JSON.parse(localStorage.getItem('globe-esf-profile')) || {};
  const articles = JSON.parse(localStorage.getItem('globe-esf-articles'));
  if (Array.isArray(articles)) {
    for (const article of articles) {
      if (typeof article?.url==='string' && article.url.startsWith('https://') && typeof article.title==='string') savedNews.set(article.url,article);
    }
  }
} catch {}
let catalog, globe, globeRequest, feedRequest, currentChat = '', pending = false, timer, searchTimer;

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

function globeMarkup(expanded) {
  return `<section class="spatial-hero${expanded?' spatial-expanded':''}" aria-label="Interactive world globe">
    <div class="spatial-copy">
      <h1>${expanded?'Explore study destinations':'Find your next place to study'}</h1>
      <p>${expanded?'Rotate the globe and choose a destination to see official guides and graduate programs.':'Compare programs, find scholarships, and follow university news around the world.'}</p>
      ${expanded?'':`<a class="button dark" href="#explore">Explore destinations ${icon('arrow')}</a>`}
      <div class="globe-selection"><label for="map-country" class="sr">Map destination</label><select id="map-country">${countryOptions(state.country,'Choose a destination')}</select>
        <a id="selected-destination" href="#explore" hidden>Destination guide →</a></div>
    </div>
    <div class="globe-surface">
      <canvas tabindex="0" aria-label="Rotatable 3D globe. Drag or use arrow keys to rotate. Select a highlighted country with the pointer or destination menu."></canvas>
      <span class="globe-tooltip" aria-hidden="true" hidden></span>
      <p class="globe-hint">Drag to rotate · Select a country</p>
      <div class="globe-tools" aria-label="Globe controls">
        <button type="button" data-globe="spin" aria-pressed="false">Play rotation</button>
        <button type="button" data-globe="in" aria-label="Zoom in">+</button>
        <button type="button" data-globe="out" aria-label="Zoom out">−</button>
        <button type="button" data-globe="reset" aria-label="Reset globe">↺</button>
      </div>
    </div>
  </section>`;
}

async function startGlobe() {
  const host=main.querySelector('.spatial-hero');
  if (!host) return;
  try {
    globeRequest ||= request('/api/globe').catch(error=>{globeRequest=null;throw error;});
    const data=await globeRequest;
    if (!host.isConnected) return;
    globe=mountGlobe(host,data,catalog.countries,selectMap,state.country);
    if(state.country)globe.select(state.country);
  } catch {
    if (!host.isConnected) return;
    host.querySelector('.globe-hint').textContent='Globe unavailable. Choose a destination using the menu.';
    for (const button of host.querySelectorAll('[data-globe]')) button.disabled = true;
  }
}

function updateContext() {
  const panel = document.querySelector('.context');
  const c = country(state.country);
  const select = main.querySelector('#map-country');
  if (select) select.value = c?.code || '';
  const guide = main.querySelector('#selected-destination');
  if (guide) {
    guide.hidden = !c || state.page==='explore';
    if (c) guide.href = '#explore?country='+c.code;
  }
  if (!panel) return;
  panel.querySelector('.context-info').innerHTML = c ? `
    <span class="code">${c.code}</span><small>${c.region} · ${c.currency}</small><h2>${escape(c.name)}</h2><p>${escape(c.note)}</p>
    <div class="context-links">${link(c.portal,'Official study guide')}${link(c.immigration,'Immigration authority')}</div>
    <div class="card-actions"><a class="button" href="#programs?country=${c.code}">Browse ${count(c.code)} ${count(c.code)===1?'listing':'listings'} ${icon('arrow')}</a><button type="button" class="button light" data-chat>Ask about ${escape(c.name)}</button></div>
  ` : '<span class="code">' + icon('pin') + '</span><h2>Choose a destination</h2><p>Select a map marker or use the country menu to see study guides and graduate program listings.</p>';
}

function selectMap(code) {
  state.country=code;
  globe?.select(code);
  updateContext();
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
  main.innerHTML = globeMarkup(true) + `<section class="context destination-context" aria-live="polite"><div class="context-info"></div></section>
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

const feedDate = new Intl.DateTimeFormat('en',{month:'short',day:'numeric',year:'numeric'});
function publisherStatus(source) {
  return source.lastSuccess ? (source.checked===source.lastSuccess?'Receiving updates':'Using last results') :
    source.checked?'Temporarily unavailable':'Checking source';
}
function feedCard(item,index) {
  const name=country(item.country)?.name || 'University';
  const initials=item.source.split(' ')[0];
  return `<article class="feed-story">
      <header><div class="publisher-logo publisher-${escape(item.country.toLowerCase())}">${escape(initials)}</div>
        <div><strong>${escape(item.source)}</strong><p>${escape(name)} · <time datetime="${escape(item.date)}">${escape(feedDate.format(new Date(item.date)))}</time></p></div>
      </header>
      <h3>${link(item.url,item.title)}</h3>
      <div class="story-actions"><button type="button" data-save-news="${index}" aria-pressed="${savedNews.has(item.url)}">${icon('bookmark')}${savedNews.has(item.url)?'Saved':'Save article'}</button></div>
    </article>`;
}

function feedPage() {
  main.innerHTML = globeMarkup(false) + `<div class="study-layout">
    <section class="study-timeline" aria-labelledby="feed-heading">
      <div class="timeline-head"><h2 id="feed-heading">Study Feed</h2><button class="button light reload-feed" type="button" id="refresh-feed">Reload updates</button></div>
      <div class="feed-filters" aria-label="Filter study feed"></div>
      <p id="feed-status" class="sr" role="status"></p>
      <div id="feed"></div>
      <button class="button light more-feed" type="button" id="more-feed" hidden>Show more updates</button>
    </section>
    <aside class="feed-rail" aria-label="Study resources">
      <section class="rail-card"><h2>Source monitor</h2><div id="feed-sources"><p>Checking publishers…</p></div></section>
      <section class="rail-card rail-tools"><h2>Plan your application</h2>
        <a href="#programs">${icon('cap')}<span>Find graduate programs</span>${icon('arrow')}</a>
        <a href="#funding">${icon('award')}<span>Find scholarships</span>${icon('arrow')}</a>
        <a href="#saved">${icon('bookmark')}<span>Open your shortlist</span>${icon('arrow')}</a>
      </section>
    </aside>
  </div>`;
  renderFeed();
  loadFeed();
}

function articleRows() {
  if(state.feedFilter==='saved')return [...savedNews.values()].sort((a,b)=>b.date.localeCompare(a.date));
  const items=state.feed?.items || [];
  return state.feedFilter ? items.filter(i=>i.source===state.feedFilter) : items;
}
function renderFeed() {
  const target=main.querySelector('#feed');
  if (!target) return;
  const filters=[['','Latest'],...(state.feed?.sources || []).map(s=>[s.name,s.name]),['saved','Saved']];
  const controls=main.querySelector('.feed-filters');
  const focused=controls.contains(document.activeElement) ? document.activeElement.dataset.feedFilter : null;
  controls.innerHTML=filters.map(([value,label])=>`<button type="button" data-feed-filter="${escape(value)}" aria-pressed="${value===state.feedFilter}">${escape(label)}</button>`).join('');
  if(focused!==null)[...controls.children].find(el=>el.dataset.feedFilter===focused)?.focus({preventScroll:true});
  const items=articleRows();
  target.innerHTML=items.length ? items.slice(0,state.feedLimit).map(feedCard).join('') :
    '<p class="empty">'+(state.feedFilter==='saved'?'Saved articles will appear here.':
      state.feedError?'Updates could not load. Try reloading.':
      !state.feed || state.feed.sources.every(s=>!s.checked)?'Checking publisher feeds…':'No articles are available for this selection yet.')+'</p>';
  main.querySelector('#feed-status').textContent=items.length ? items.length+' updates available' : '';
  main.querySelector('#more-feed').hidden=items.length<=state.feedLimit;
  if (state.feed) main.querySelector('#feed-sources').innerHTML=state.feed.sources.map(source=>
    `<div class="source-line"><span class="source-light${source.lastSuccess?' source-ready':''}" aria-hidden="true"></span><div><strong>${escape(source.name)}</strong><p>${publisherStatus(source)}</p></div></div>`).join('');
}
async function loadFeed() {
  if (feedRequest) return feedRequest;
  feedRequest=(async()=>{
    const reload=main.querySelector('#refresh-feed');
    if (reload) reload.disabled=true;
    let changed=false;
    try {
      const latest=await request('/api/feed');
      changed=state.feedError || JSON.stringify(state.feed)!==JSON.stringify(latest);
      state.feed=latest;
      state.feedError=false;
    } catch {
      changed=!state.feedError;
      state.feedError=true;
    }
    finally { feedRequest=null; }
    if (reload) reload.disabled=false;
    if (changed && state.page==='feed') renderFeed();
  })();
  return feedRequest;
}

function route() {
  globe?.destroy();
  globe=null;
  const [page,raw] = location.hash.slice(1).split('?');
  const params = new URLSearchParams(raw);
  state.page = ['explore','programs','funding','saved'].includes(page)?page:'feed';
  state.country = country(params.get('country'))?.code || '';
  state.query = params.get('q')?.slice(0,120) || '';
  state.field = '';
  for (const nav of document.querySelectorAll('[data-nav]')) {
    if (nav.dataset.nav===state.page) nav.setAttribute('aria-current','page');
    else nav.removeAttribute('aria-current');
  }
  main.dataset.page=state.page;
  if (state.page==='explore') explore();
  else if (state.page==='feed') feedPage();
  else listPage();
  updateContext();
  startGlobe();
  main.getAnimations().forEach(animation=>animation.cancel());
  if(motion.matches)main.animate([{opacity:.72,transform:'translateY(7px)'},{opacity:1,transform:'none'}],{duration:270,easing:'ease-out'});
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
  const action=event.target.closest('button');
  if(!action || !catalog)return;
  const { chat:launch, prompt, globe:globeAction, country:code, region, compare, remove, save, feedFilter, saveNews }=action.dataset;
  if(launch!==undefined)openChat();
  if(prompt)chat(prompt);
  if(action.id==='close-chat')dialog.close();
  if(action.id==='refresh-feed')loadFeed();
  if(action.id==='more-feed') {
    const next=state.feedLimit;
    state.feedLimit+=8;
    renderFeed();
    main.querySelectorAll('.feed-story h3 a')[next]?.focus({preventScroll:true});
  }
  if(feedFilter!==undefined) {
    state.feedFilter=feedFilter;
    state.feedLimit=8;
    renderFeed();
  }
  if(saveNews!==undefined) {
    const article=articleRows()[Number(saveNews)];
    if(!article)return;
    if(savedNews.has(article.url))savedNews.delete(article.url);
    else {
      if(savedNews.size>=150){notice('Remove a saved article before adding another.');return;}
      savedNews.set(article.url,article);
    }
    try { localStorage.setItem('globe-esf-articles',JSON.stringify([...savedNews.values()])); }
    catch { notice('Browser storage is unavailable. Saved articles will last for this session.'); }
    renderFeed();
    (main.querySelector(`[data-save-news="${saveNews}"]`) || main.querySelector('[data-feed-filter="saved"]'))?.focus({preventScroll:true});
  }
  if(globeAction==='reset')selectMap('');
  else if(globeAction)globe?.control(globeAction);
  if(code) {
    selectMap(code);
    main.querySelector('.spatial-hero').scrollIntoView({block:'start',behavior:motion.matches?'smooth':'instant'});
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
  if(save){
    if(plans[save])delete plans[save];
    else plans[save]={stage:stages[0],note:''};
    const stored=storePlans();
    if(stored)notice(plans[save]?'Added to shortlist.':'Removed from shortlist.');
    results();
    main.querySelector(`[data-save="${save}"]`)?.focus({preventScroll:true});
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
window.addEventListener('hashchange',()=>{
  if (!catalog) return;
  route();
  window.scrollTo({top:0,behavior:'instant'});
  main.focus({preventScroll:true});
});
setInterval(()=>{if(state.page==='feed'&&catalog&&!document.hidden)loadFeed();},30_000);
try{
  catalog=await request('/api/catalog');
  document.querySelector('#chat-mode').textContent=catalog.model==='ai'?'AI with directory sources':'Globe-ESF directory';
  route();
}catch(error){main.innerHTML='<p class="empty">'+escape(error.message)+'</p>';}

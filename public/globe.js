const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const initialView = [-12, -27];
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

export function mountGlobe(host, world, countries, onSelect, selected = '') {
  const canvas = host.querySelector('canvas');
  const tooltip = host.querySelector('.globe-tooltip');
  const ctx = canvas.getContext('2d');
  const { geoOrthographic, geoPath, geoGraticule10, geoDistance, geoContains } = globalThis.d3;
  const projection = geoOrthographic().precision(.65);
  const path = geoPath(projection, ctx);
  const grid = geoGraticule10();
  const shapeById = new Map(world.destinations.map(shape => [shape.id, shape]));
  const available = { type:'FeatureCollection', features:world.destinations };
  const pointers = new Map();
  let visible = true;
  let playing = !reduced.matches;
  let dirty = true;
  let frame = 0;
  let last = 0;
  let spinAfter = performance.now() + 2500;
  let rotation = initialView.slice();
  let scale = 1;
  let flight;
  let gesture;
  let hovered;
  let width, height, radius, center, markers = [];
  let active = selected;

  function invalidate() {
    dirty = true;
    if (!frame && visible && !document.hidden) frame = requestAnimationFrame(draw);
  }

  function resize() {
    const { width:w, height:h } = canvas.getBoundingClientRect();
    width = w;
    height = h;
    const pixels = Math.min(devicePixelRatio || 1, 2);
    canvas.width = Math.round(width*pixels);
    canvas.height = Math.round(height*pixels);
    ctx.setTransform(pixels,0,0,pixels,0,0);
    invalidate();
  }

  function paint(feature, fill, outline, weight = 1) {
    ctx.beginPath();
    path(feature);
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (outline) { ctx.strokeStyle = outline; ctx.lineWidth = weight; ctx.stroke(); }
  }

  function render(now) {
    center = [width*.5,height*.51];
    radius = Math.min(width*.455, height*.435)*scale;
    if (radius<=0) return;
    projection.translate(center).scale(radius).rotate(rotation);
    const [cx,cy] = center;
    ctx.clearRect(0,0,width,height);
    const atmosphere = ctx.createRadialGradient(cx,cy,radius*.97,cx,cy,radius*1.14);
    atmosphere.addColorStop(0,'#7af1c665');
    atmosphere.addColorStop(.34,'#47d6bd25');
    atmosphere.addColorStop(1,'#47d6bd00');
    ctx.fillStyle = atmosphere;
    ctx.beginPath(); ctx.arc(cx,cy,radius*1.14,0,Math.PI*2); ctx.fill();

    const water = ctx.createRadialGradient(cx-radius*.38,cy-radius*.5,radius*.09,cx,cy,radius*1.13);
    water.addColorStop(0,'#204a58');
    water.addColorStop(.52,'#173847');
    water.addColorStop(1,'#0a1c31');
    paint({type:'Sphere'},water);
    paint(grid,null,'#c2ede51a',.66);
    const land = ctx.createLinearGradient(cx-radius,cy-radius,cx+radius,cy+radius);
    land.addColorStop(0,'#7caaa7');
    land.addColorStop(.56,'#3e7777');
    land.addColorStop(1,'#244455');
    paint(world.land,land,'#b7ddd19c',.66);
    paint(available,'#649e8c');
    paint(world.borders,null,'#214851a7',.54);
    const shape = countries.find(country => country.code===active);
    const feature = shapeById.get(shape?.iso);
    if (feature) paint(feature,'#c6ed87','#e4ffc1',1.1);
    const shade = ctx.createRadialGradient(cx-radius*.47,cy-radius*.54,radius*.22,cx,cy,radius*1.02);
    shade.addColorStop(0,'#06132500');
    shade.addColorStop(.68,'#0613250b');
    shade.addColorStop(1,'#06132598');
    paint({type:'Sphere'},shade,'#b5f8db68',1);

    const face = [-rotation[0],-rotation[1]];
    markers = countries.filter(c => geoDistance(c.point,face) < 1.46).map(c => ({ c, point:projection(c.point) }));
    for (const { c, point:[x,y] } of markers) {
      const highlight = c.code===active || c.code===hovered?.c.code;
      const pulse = reduced.matches ? 0 : (Math.sin(now/690)+1)*2;
      ctx.beginPath();
      ctx.arc(x,y,highlight ? 9+pulse : 6,0,Math.PI*2);
      ctx.fillStyle = highlight ? '#e5ffb64e' : '#cdfba12b';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(x,y,highlight ? 4.7 : 3,0,Math.PI*2);
      ctx.fillStyle = highlight ? '#edffc3' : '#ccf78e';
      ctx.fill();
    }
  }

  function draw(now) {
    frame = 0;
    const elapsed = Math.min(now-last, 70);
    const spinning = playing && now>=spinAfter && !pointers.size && !hovered;
    if (flight) {
      const time = Math.min(1,(now-flight.start)/620);
      const progress = 1-(1-time)**3;
      rotation = flight.from.map((v,i) => v+(flight.to[i]-v)*progress);
      scale = flight.fromScale+(flight.toScale-flight.fromScale)*progress;
      if (time===1) flight = null;
      dirty = true;
    } else if (spinning) {
      rotation[0] = (rotation[0]+elapsed*.0055)%360;
      dirty = true;
    }
    if (dirty) { render(now); dirty = false; }
    last = now;
    if (visible && !document.hidden && (playing || flight)) frame = requestAnimationFrame(draw);
  }

  function travel(target, zoom=scale) {
    const delta = ((target[0]-rotation[0]+540)%360)-180;
    const to = [rotation[0]+delta,target[1]];
    if (reduced.matches) {
      rotation = to;
      scale = zoom;
      flight = null;
    } else flight = { from:rotation.slice(), to, fromScale:scale, toScale:zoom, start:performance.now() };
    spinAfter = performance.now()+9000;
    invalidate();
  }

  function coordinates(event) {
    const rect = canvas.getBoundingClientRect();
    return [event.clientX-rect.left,event.clientY-rect.top];
  }

  function pick(point) {
    if (!center || Math.hypot(point[0]-center[0],point[1]-center[1])>radius) return null;
    let nearest, distance = 17;
    for (const entry of markers) {
      const d = Math.hypot(entry.point[0]-point[0],entry.point[1]-point[1]);
      if (d<distance) { nearest=entry; distance=d; }
    }
    if (nearest) return nearest;
    const lonlat = projection.invert(point);
    const c = countries.find(c => shapeById.has(c.iso) && geoContains(shapeById.get(c.iso),lonlat));
    return c ? {c,point} : null;
  }

  function showHover(hit) {
    hovered = hit;
    tooltip.hidden = !hit;
    canvas.classList.toggle('over-destination',Boolean(hit));
    if (hit) {
      tooltip.textContent = hit.c.name;
      tooltip.style.left = canvas.offsetLeft+clamp(hit.point[0],64,width-64)+'px';
      tooltip.style.top = Math.max(31,hit.point[1]-13)+'px';
    }
    invalidate();
  }

  canvas.addEventListener('pointerdown', event => {
    if (event.button!==0) return;
    const point = coordinates(event);
    if (!center || Math.hypot(point[0]-center[0],point[1]-center[1])>radius) return;
    pointers.set(event.pointerId,point);
    canvas.setPointerCapture(event.pointerId);
    flight = null;
    showHover(null);
    if (pointers.size===1) gesture = { start:point, moved:false };
    else {
      const [a,b] = [...pointers.values()];
      gesture = { moved:true, length:Math.hypot(a[0]-b[0],a[1]-b[1]), scale };
    }
    canvas.classList.add('globe-dragging');
  });

  canvas.addEventListener('pointermove', event => {
    const point = coordinates(event);
    const previous = pointers.get(event.pointerId);
    if (!previous) {
      if (event.pointerType==='mouse' && !pointers.size) showHover(pick(point));
      return;
    }
    pointers.set(event.pointerId,point);
    if (pointers.size>1 && gesture.length) {
      const [a,b] = [...pointers.values()];
      scale = clamp(gesture.scale*Math.hypot(a[0]-b[0],a[1]-b[1])/gesture.length,.78,1.7);
    } else {
      if (!gesture.moved && Math.hypot(point[0]-gesture.start[0],point[1]-gesture.start[1])<5) return;
      gesture.moved = true;
      rotation = [(rotation[0]+(point[0]-previous[0])*63/radius)%360,
        clamp(rotation[1]-(point[1]-previous[1])*63/radius,-82,82)];
    }
    invalidate();
  });

  function release(event) {
    if (!pointers.delete(event.pointerId)) return;
    if (!pointers.size) {
      canvas.classList.remove('globe-dragging');
      spinAfter = performance.now()+6500;
      if (!gesture.moved && event.type==='pointerup') {
        const hit = pick(coordinates(event));
        if (hit) onSelect(hit.c.code);
      }
      gesture = null;
    }
  }

  canvas.addEventListener('pointerup',release);
  canvas.addEventListener('pointercancel',release);
  canvas.addEventListener('lostpointercapture',release);
  canvas.addEventListener('pointerleave',() => showHover(null));
  canvas.addEventListener('keydown',event => {
    const shift = {ArrowLeft:[-18,0],ArrowRight:[18,0],ArrowUp:[0,13],ArrowDown:[0,-13]}[event.key];
    if (!shift) return;
    event.preventDefault();
    travel([rotation[0]+shift[0],clamp(rotation[1]+shift[1],-82,82)]);
  });

  const resizeObserver = new ResizeObserver(resize);
  const intersection = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (visible) invalidate();
    else { cancelAnimationFrame(frame); frame = 0; }
  });
  resizeObserver.observe(canvas);
  intersection.observe(host);
  const pause = host.querySelector('[data-globe="spin"]');
  function labelSpin() {
    pause.textContent = playing ? 'Pause rotation' : 'Play rotation';
    pause.setAttribute('aria-pressed',String(playing));
  }
  const visibility = () => { if (!document.hidden) invalidate(); };
  const preference = () => { if (reduced.matches) { playing = false; labelSpin(); invalidate(); } };
  document.addEventListener('visibilitychange',visibility);
  reduced.addEventListener('change',preference);
  labelSpin();

  return {
    select(code) {
      active = code;
      const entry = countries.find(c => c.code===code);
      travel(entry ? entry.point.map(x=>-x) : initialView,entry ? Math.max(scale,1.06) : 1);
    },
    control(action) {
      if (action==='spin') {
        playing = !playing;
        spinAfter = 0;
        labelSpin();
        invalidate();
      } else travel(rotation,clamp(scale*(action==='in'?1.22:.82),.78,1.7));
    },
    destroy() {
      cancelAnimationFrame(frame);
      resizeObserver.disconnect();
      intersection.disconnect();
      document.removeEventListener('visibilitychange',visibility);
      reduced.removeEventListener('change',preference);
    }
  };
}

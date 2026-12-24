// The street and the rooms. The home page is a side-scrolling street: Ethan's
// ball rolls past the buildings, and every building opens into a room.
// The street is a native horizontal scroller, so swipe, trackpad, Tab and
// screen readers all work without the ball. The ball just follows the scroll.
export const BALL_ART = { arena: 'playball', bengals: 'football', warriors: 'basketball', knights: 'puck' };

// Which room does a hash open? undefined = leave the view alone, null = the street.
export function roomForHash(hash, find) {
  const id = String(hash || '').replace(/^#/, '');
  if (id === 'main') return undefined;
  if (!id || id === 'top') return null;
  return find(id) || null;
}
// Ball position is a pure function of scroll, so both ends of the street are reachable.
export const ballX = (scroll, max, width, pad) => pad + (max > 0 ? Math.min(1, Math.max(0, scroll / max)) : 0) * (width - 2 * pad);
export const scrollFor = (x, max, width, pad) => Math.min(max, Math.max(0, ((x - pad) / (width - 2 * pad)) * max));

function initWorld() {
  const $ = (id) => document.getElementById(id);
  const root = document.documentElement;
  const scroller = $('street-scroll');
  if (!scroller) return;
  const world = $('street-world'), ball = $('hero-ball'), skin = $('ball-skin'), wipe = $('wipe');
  const hop = ball.querySelector('.ball-hop'), squash = ball.querySelector('.ball-squash');
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const rooms = [...document.querySelectorAll('.room')];
  const doors = [...document.querySelectorAll('[data-door]')];
  const navLinks = [...document.querySelectorAll('.site-header nav a')];
  const baseTitle = document.title;
  let room = null;
  $('main').tabIndex = -1; // so focus can land here when a room closes

  /* ---------- confetti ---------- */
  const COLORS = ['#ff4d3d', '#ffd23f', '#2fb36a', '#3b8cff', '#ffffff', '#ff8f3c'];
  function burst(x, y, count = 22) {
    if (reduced || !ball.animate) return;
    for (let i = 0; i < count; i++) {
      const bit = document.createElement('i');
      bit.className = 'confetti';
      bit.style.cssText = 'left:' + x + 'px;top:' + y + 'px;background:' + COLORS[i % COLORS.length];
      document.body.append(bit);
      const angle = Math.random() * Math.PI * 2, reach = 60 + Math.random() * 130;
      const dx = Math.cos(angle) * reach, dy = Math.sin(angle) * reach - 70;
      bit.animate([
        { transform: 'translate(0,0) rotate(0)', opacity: 1 },
        { transform: 'translate(' + dx + 'px,' + dy + 'px) rotate(' + dx * 3 + 'deg)', opacity: 1, offset: .55, easing: 'ease-in' },
        { transform: 'translate(' + dx * 1.3 + 'px,' + (dy + 190) + 'px) rotate(' + dx * 6 + 'deg)', opacity: 0 }
      ], { duration: 900 + Math.random() * 400, easing: 'cubic-bezier(.1,.7,.4,1)' }).onfinish = () => bit.remove();
    }
  }
  const burstAt = (el, count) => { if (!el) return; const r = el.getBoundingClientRect(); if (r.width) burst(r.left + r.width / 2, r.top + r.height / 2, count); };
  document.addEventListener('arena:three', () => burstAt(document.querySelector('.room.is-open .rim'), 18));
  document.addEventListener('arena:unlocked', () => burst(window.innerWidth / 2, window.innerHeight * .35, 46));

  /* ---------- street ---------- */
  const PAD = 74;
  let width = 0, max = 0, height = 0, pos = 0, speed = 0, held = 0, glide = null;
  let y = 0, vy = 0, frame = 0, last = 0, lastX = PAD, turn = 0, near = null;
  let stops = [];
  const toys = [];
  const canPlay = () => !room && !document.hidden;

  // Bounce pads sit between buildings, with balloons above them to pop.
  if (!reduced) [1, 3, 5, 7].forEach((after, n) => {
    const pad = document.createElement('span');
    pad.className = 'bounce-pad'; pad.setAttribute('aria-hidden', 'true'); world.append(pad);
    const balloons = [0, 1, 2].map((i) => {
      const b = document.createElement('span');
      b.className = 'balloon'; b.setAttribute('aria-hidden', 'true');
      b.style.setProperty('--c', COLORS[(n + i * 3) % 4]); b.style.animationDelay = -i * .7 + 's';
      world.append(b); return { el: b, dx: (i - 1) * 74, popped: false };
    });
    toys.push({ pad, after, balloons, x: 0 });
  });

  function measure() {
    if (room) return;
    height = scroller.clientHeight; width = world.offsetWidth; max = scroller.scrollWidth - scroller.clientWidth;
    stops = doors.map((el) => { const li = el.parentElement; const x = li.offsetLeft + li.offsetWidth / 2; return { el, x, half: li.offsetWidth / 2, end: li.offsetLeft + li.offsetWidth }; });
    toys.forEach((toy) => {
      const a = stops[toy.after], b = stops[toy.after + 1];
      toy.x = (a.end + b.x - b.half) / 2; toy.pad.style.left = toy.x + 'px';
      toy.balloons.forEach((bl, i) => { bl.x = toy.x + bl.dx; bl.y = height * (i === 1 ? .43 : .35); bl.el.style.left = bl.x + 'px'; bl.el.style.setProperty('--y', bl.y + 'px'); });
    });
    draw(0);
  }
  function draw(dt) {
    const x = ballX(pos, max, width, PAD), dx = x - lastX;
    const art = document.body.dataset.team;
    // A puck slides, everything else rolls.
    turn = art === 'knights' ? Math.max(-14, Math.min(14, dx * 1.4)) : turn + (dx / 30) * 57.3;
    ball.style.transform = 'translateX(' + x + 'px)';
    hop.style.transform = 'translateY(' + -y + 'px)';
    skin.style.transform = 'rotate(' + turn + 'deg)';
    ball.style.setProperty('--look', Math.max(-1, Math.min(1, dx / 4)));
    ball.style.setProperty('--air', Math.min(1, y / 200));
    const street = scroller.parentElement;
    street.style.setProperty('--px', reduced ? '0px' : -pos + 'px');
    toys.forEach((toy) => {
      if (dt && y < 2 && vy <= 0 && (lastX - toy.x) * (x - toy.x) <= 0 && dx !== 0) {
        vy = Math.sqrt(2 * 2600 * height * .47);
        toy.pad.classList.remove('boing'); void toy.pad.offsetWidth; toy.pad.classList.add('boing');
      }
      toy.balloons.forEach((b) => {
        if (b.popped || y < 40 || Math.hypot(b.x - x, b.y - y - 30) > 58) return;
        b.popped = true; b.el.classList.add('popped'); burstAt(b.el, 14);
        window.setTimeout(() => { b.popped = false; b.el.classList.remove('popped'); }, 5000);
      });
    });
    lastX = x;
    const at = stops.find((s) => Math.abs(s.x - x) < s.half) || null;
    if (at !== near) {
      near?.el.classList.remove('near'); near = at; near?.el.classList.add('near');
    }
  }
  function jump(power = .2) {
    if (reduced || y > 0 || !canPlay()) return;
    vy = Math.sqrt(2 * 2600 * height * power); wake();
  }
  function tick(now) {
    frame = 0;
    if (!canPlay()) { speed = 0; return; }
    const dt = Math.min(.034, (now - (last || now - 16)) / 1000); last = now;
    if (Math.abs(scroller.scrollLeft - pos) > 2) { pos = scroller.scrollLeft; if (!held) speed = 0; } // the person scrolled
    if (glide !== null) {
      pos += (glide - pos) * Math.min(1, dt * 7);
      if (Math.abs(glide - pos) < 1.5) { pos = glide; glide = null; }
    } else {
      const top = 760 + window.innerWidth * .3;
      speed += (held * top - speed) * Math.min(1, dt * (held ? 5 : 7));
      if (Math.abs(speed) < 6) speed = 0;
      pos += speed * dt;
    }
    pos = Math.min(max, Math.max(0, pos));
    if (Math.abs(scroller.scrollLeft - pos) > .5) scroller.scrollLeft = pos;
    if (vy || y > 0) {
      y += vy * dt; vy -= 2600 * dt;
      if (y <= 0) {
        y = 0; vy = 0;
        squash.classList.remove('land'); void squash.offsetWidth; squash.classList.add('land');
      }
    }
    draw(dt);
    if (held || speed || vy || y > 0 || glide !== null) wake(); else last = 0;
  }
  function wake() { if (!frame) frame = requestAnimationFrame(tick); }
  function rollTo(x) {
    const target = scrollFor(x, max, width, PAD);
    if (reduced) { scroller.scrollLeft = pos = target; draw(0); } else { glide = target; wake(); }
  }
  scroller.addEventListener('scroll', wake, { passive: true });
  scroller.addEventListener('pointerdown', () => { glide = null; });
  // On the window, so the wheel also works with the pointer over the header.
  window.addEventListener('wheel', (event) => {
    if (room || event.ctrlKey || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
    event.preventDefault(); glide = null;
    scroller.scrollLeft += event.deltaY * (event.deltaMode === 1 ? 24 : 1) * 1.6;
  }, { passive: false });
  doors.forEach((door, i) => door.addEventListener('focus', () => { if (door.matches(':focus-visible')) rollTo(stops[i].x); }));
  document.querySelectorAll('[data-roll]').forEach((button) => {
    const roll = Number(button.dataset.roll);
    button.addEventListener('pointerdown', (event) => { button.setPointerCapture?.(event.pointerId); held = roll; glide = null; wake(); });
    ['pointerup', 'pointercancel', 'lostpointercapture'].forEach((type) => button.addEventListener(type, () => { held = 0; }));
    // Keyboard and switch users: each press rolls to the next building.
    button.addEventListener('click', (event) => {
      if (event.detail) return;
      const list = roll > 0 ? stops : [...stops].reverse();
      const next = list.find((s) => (s.x - lastX) * roll > 20);
      rollTo(next ? next.x : roll > 0 ? width : 0);
    });
  });
  if (reduced) $('jump-button').hidden = true;
  $('jump-button').addEventListener('pointerdown', () => jump());
  $('jump-button').addEventListener('click', (event) => { if (!event.detail) jump(); });

  document.addEventListener('keydown', (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (room) { if (event.key === 'Escape') location.hash = '#top'; return; }
    const target = event.target;
    const isButton = target.closest?.('button,input,summary'), isLink = target.closest?.('a');
    if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') { held = event.key === 'ArrowRight' ? 1 : -1; glide = null; event.preventDefault(); wake(); }
    else if (event.key === 'ArrowUp' || (event.key === ' ' && !isButton)) { event.preventDefault(); if (!event.repeat) jump(); }
    else if ((event.key === 'Enter' || event.key === 'ArrowDown') && !isButton && !isLink && near) { event.preventDefault(); location.hash = near.el.getAttribute('href'); }
  });
  document.addEventListener('keyup', (event) => { if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') held = 0; });
  window.addEventListener('blur', () => { held = 0; });
  window.addEventListener('resize', measure, { passive: true });
  document.fonts?.ready.then(measure);

  function dressBall() { $('ball-art').setAttribute('href', '#art-' + (BALL_ART[document.body.dataset.team] || 'playball')); turn = 0; if (!room) draw(0); }
  new MutationObserver(dressBall).observe(document.body, { attributes: true, attributeFilter: ['data-team'] });

  /* ---------- rooms ---------- */
  rooms.forEach((el, i) => {
    const names = navLinks.map((a) => a.textContent);
    const nav = document.createElement('nav');
    nav.className = 'room-exits'; nav.setAttribute('aria-label', 'Leave this room');
    const link = (href, text, cls) => { const a = document.createElement('a'); a.href = href; a.textContent = text; a.className = cls; return a; };
    if (rooms[i - 1]) nav.append(link('#' + rooms[i - 1].id, '← ' + names[i - 1], 'exit-prev'));
    nav.append(link('#top', 'BACK TO THE STREET', 'exit-street'));
    if (rooms[i + 1]) nav.append(link('#' + rooms[i + 1].id, names[i + 1] + ' →', 'exit-next'));
    el.append(nav);
  });
  let token = 0, point = null, startOver = false;
  document.addEventListener('click', (event) => {
    const link = event.target.closest?.('a[href^="#"]');
    if (!link) return;
    const box = link.getBoundingClientRect();
    point = [box.left + box.width / 2, box.top + box.height / 2];
    if (link.getAttribute('href') === '#top') {
      startOver = !link.classList.contains('exit-street');
      if (!room) { event.preventDefault(); rollTo(0); startOver = false; }
    }
  });
  function show(next, moveFocus) {
    const previous = room;
    room = next; held = 0; speed = 0; glide = null; y = 0; vy = 0;
    root.classList.remove('deep');
    root.classList.toggle('in-room', !!next);
    rooms.forEach((el) => el.classList.toggle('is-open', el === next));
    navLinks.forEach((a) => {
      const here = !!next && a.getAttribute('href') === '#' + next.id;
      if (here) { a.setAttribute('aria-current', 'page'); a.parentElement.scrollLeft = a.offsetLeft - a.parentElement.clientWidth / 2 + a.offsetWidth / 2; } else a.removeAttribute('aria-current');
    });
    const heading = next?.querySelector('h2');
    document.title = heading ? heading.textContent + ' ' + baseTitle.split(' — ')[0] : baseTitle;
    if (next) {
      const target = $(location.hash.slice(1));
      window.scrollTo(0, 0);
      if (target && target !== next) target.scrollIntoView({ block: 'start' });
      if (moveFocus) heading?.focus({ preventScroll: true });
      document.dispatchEvent(new CustomEvent('arena:room', { detail: next.id }));
    } else {
      window.scrollTo(0, 0);
      measure();
      const stop = !startOver && previous && stops.find((s) => s.el.dataset.door === previous.id);
      pos = stop ? scrollFor(stop.x, max, width, PAD) : 0;
      startOver = false;
      scroller.scrollLeft = pos; lastX = ballX(pos, max, width, PAD); draw(0);
      if (moveFocus) $('main').focus({ preventScroll: true });
    }
  }
  function change() {
    const next = roomForHash(location.hash, (id) => $(id)?.closest('.room'));
    if (next === undefined) return;
    if (next === room) { if (room) $(location.hash.slice(1))?.scrollIntoView({ block: 'start' }); return; }
    const mine = ++token;
    if (reduced || !wipe.animate) { show(next, true); return; }
    const [x, yy] = point || [window.innerWidth / 2, window.innerHeight / 2];
    point = null;
    wipe.style.setProperty('--x', x + 'px'); wipe.style.setProperty('--y', yy + 'px');
    wipe.classList.add('on');
    const far = Math.hypot(window.innerWidth, window.innerHeight) + 'px';
    wipe.animate([{ '--r': far }, { '--r': '0px' }], { duration: 300, easing: 'ease-in', fill: 'forwards' });
    window.setTimeout(() => {
      if (mine !== token) return;
      show(next, true);
      wipe.style.setProperty('--x', '50vw'); wipe.style.setProperty('--y', '50vh');
      wipe.animate([{ '--r': '0px' }, { '--r': far }], { duration: 380, easing: 'ease-out', fill: 'forwards' });
      window.setTimeout(() => { if (mine === token) wipe.classList.remove('on'); }, 390);
    }, 310);
  }
  window.addEventListener('hashchange', change);

  // First paint: open the linked room directly, with no transition.
  const first = roomForHash(location.hash, (id) => $(id)?.closest('.room'));
  dressBall();
  // Wait for the other modules so they hear about the first room too.
  if (first) document.addEventListener('DOMContentLoaded', () => show(first, false), { once: true });
  else { root.classList.remove('deep'); measure(); }
}
if (typeof document !== 'undefined') initWorld();

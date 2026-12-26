'use strict';
const $ = id => document.getElementById(id);
const strings = [40,45,50,55,59,64];
const roots = [40,43,46,49,52,55,58,61,64,68];
// Compensate for differences in attack level between the original recordings.
const trim = {40:.83,43:.63,46:.94,49:.89,52:.81,55:.93,58:1.13,61:1.26,64:1.42,68:1.48};
const stringLevel = [.78,.86,.95,1,1,1];
const chords = {
  Am:'002210', C:'032010', G:'320003', D:'000232',
  Em:'022000', E:'022100', A:'002220', Dm:'000231'
};
const free = 'Свободная игра';
const sequences = [['Am','C','G','D'],['Em','G','D','A']];
const points = new Map();
const frets = Array(6).fill(0);
const edges = Array.from({length:6},(_,i)=>(1-2**(-i/12))/(1-2**(-5/12)));
let mode = free, chordIndex = 0, mirrored = true, running = false;
let tempo = 80, pattern = 0, step = 0, nextTime = 0, timer;
const strokes = ['d.d.d.d.', 'd.du.udu'];
const buffers = new Map(), voices = [];
let context, master, loading;
const AudioEngine = window.AudioContext || window.webkitAudioContext;
const media = [];
const sampleURL = root => 'audio/'+root+'.mp3';
// Start fetching while the launch screen is visible. Decoding follows the tap.
const samples = new Map(roots.map(root => [root,fetch(sampleURL(root))
  .then(response=>response.ok ? response.arrayBuffer() : null).catch(()=>null)]));

function part(parent,kind,x,y){
  const node = document.createElement('div');
  node.className = kind;
  node.style.left = x*100+'%';
  node.style.top = y*100+'%';
  parent.append(node);
  return node;
}
function draw(board,hero){
  const rails = hero ? Array.from({length:13},(_,i)=>.015+i*.085) : edges;
  rails.forEach((x,i)=>{
    part(board,i===0&&!hero?'rail nut':'rail',x,0);
    if(!hero && i) part(board,'fret-number',(x+rails[i-1])/2,1).textContent = i;
    if(i && (hero ? i%2===0 : i===3||i===5)) part(board,'pearl',(x+rails[i-1])/2,.5);
  });
  [2.4,2,1.65,1.28,.9,.68].forEach((size,i)=>{
    const wire = part(board,i<4?'wire wound':'wire',0,(i+.5)/6);
    wire.style.height = size+'%';
    wire.dataset.note = 'EADGBE'[i];
  });
}
draw($('hero'),true);
draw($('board'),false);
function marker(kind,string,fret){
  return part($('board'),kind,(edges[fret-1]+edges[fret])/2,(string+.5)/6);
}
function guide(){
  document.querySelectorAll('.dot').forEach(node=>node.remove());
  const cycle = Array.isArray(mode);
  const chord = cycle ? mode[chordIndex] : mode;
  $('guide').textContent = cycle ? chord+' → '+mode[(chordIndex+1)%mode.length] : chord;
  if(chords[chord]) [...chords[chord]].forEach((f,s)=>{if(+f) marker('dot',s,+f)});
  $('hint').textContent = cycle && !running ? 'Включите «Авто-бой» для смены аккордов' : '';
}
function panel(id){
  for(const name of ['bar','choices','prefs']) $(name).hidden = name!==id;
}
for(const option of [free,...Object.keys(chords),...sequences]){
  const button = document.createElement('button');
  button.textContent = Array.isArray(option)?option.join(' → '):option;
  button.onclick = ()=>{
    mode = option;
    chordIndex = 0;
    step = 0;
    panel('bar');
    guide();
  };
  $('choices').append(button);
}
$('guide').onclick = ()=>panel('choices');
$('settings').onclick = ()=>{panel('prefs');fitSlider()};
$('done').onclick = ()=>panel('bar');
function setSize(value){
  $('width').value = value;
  $('studio').style.setProperty('--size',$('width').value+'px');
}
function fitSlider(){
  const room = Math.min(innerWidth,innerHeight)-75-$('prefs').offsetHeight;
  const slider = $('width');
  slider.max = Math.min(340,Math.floor(room/5)*5);
  slider.min = Math.max(100,Math.min(200,slider.max-50));
  slider.value = parseInt(getComputedStyle($('studio')).getPropertyValue('--size'),10);
}
$('less').onclick = ()=>setSize(+$('width').value-5);
$('more').onclick = ()=>setSize(+$('width').value+5);
$('width').oninput = e=>setSize(e.target.value);
function setMirror(value){
  mirrored = value;
  $('instrument').classList.toggle('reverse',mirrored);
  $('board').classList.toggle('mirror',mirrored);
  $('mirror').setAttribute('aria-pressed',mirrored);
  resetTouches();
}
let savedSide;
try{ savedSide = localStorage.getItem('lad.nut') }catch{}
setMirror(savedSide!=='left');
$('mirror').onclick = ()=>{
  setMirror(!mirrored);
  try{ localStorage.setItem('lad.nut',mirrored?'right':'left') }catch{}
};

async function loadSounds(){
  try{
    await Promise.all(roots.map(async root=>{
      if(buffers.has(root)) return;
      const data = await samples.get(root) || await fetch(sampleURL(root)).then(r=>r.arrayBuffer());
      samples.delete(root);
      const buffer = await context.decodeAudioData(data);
      buffers.set(root, buffer);
    }));
    $('retry').hidden = true;
  }catch{
    $('retry').hidden = false;
    loading = null;
  }
}
function unlock(){
  if(!AudioEngine){
    if(!media.length) for(const note of strings){
      const player = new Audio();
      player.preservesPitch = false;
      player.webkitPreservesPitch = false;
      media.push(player);
    }
    return;
  }
  if(!context){
    context = new AudioEngine({latencyHint:'interactive'});
    master = context.createGain();
    master.gain.value = .52;
    master.connect(context.destination);
    const silent = context.createBufferSource();
    silent.buffer = context.createBuffer(1,1,context.sampleRate);
    silent.connect(master);
    silent.start();
  }
  if(context.state!=='running') context.resume().catch(()=>{$('retry').hidden=false});
  loading ??= loadSounds();
}
$('retry').onclick = ()=>{loading=null;unlock()};
function play(s,volume,when=0){
  const note = strings[s]+frets[s];
  const root = roots.reduce((a,b)=>Math.abs(a-note)<=Math.abs(b-note)?a:b);
  const rate = 2**((note-root)/12);
  const level = volume*trim[root]*stringLevel[s];
  if(!context){
    const player = media[s];
    player.src = sampleURL(root);
    player.volume = Math.min(1,level*.52);
    player.playbackRate = rate;
    player.play().catch(error=>{if(error.name!=='AbortError') $('retry').hidden=false});
    return;
  }
  if(!buffers.has(root)){
    const start = performance.now();
    loading?.then(()=>{
      if(buffers.has(root) && frets[s]+strings[s]===note && performance.now()-start<180) play(s,volume);
    });
    return;
  }
  const source = context.createBufferSource(), gain = context.createGain();
  const t = Math.max(context.currentTime,when);
  const old = voices[s];
  if(old){
    old.gain.gain.cancelScheduledValues(t);
    old.gain.gain.setTargetAtTime(0,t,.008);
    old.source.stop(t+.045);
  }
  source.buffer = buffers.get(root);
  source.playbackRate.value = rate;
  const end = t+source.buffer.duration/source.playbackRate.value;
  gain.gain.value = level;
  gain.gain.setTargetAtTime(0,end-.38,.075);
  source.connect(gain).connect(master);
  voices[s] = {source,gain};
  source.start(t);
}
function refresh(){
  const highest = Array(6).fill(0);
  for(const {s,f} of points.values()) highest[s] = Math.max(highest[s],f);
  highest.forEach((f,s)=>{
    if(f===frets[s]) return;
    frets[s] = f;
    document.getElementById('press'+s)?.remove();
    if(f) marker('press',s,f).id = 'press'+s;
  });
}
function resetTouches(){points.clear();refresh()}
function position(e){
  const r = $('board').getBoundingClientRect();
  let x = (e.clientX-r.left)/r.width, y = (e.clientY-r.top)/r.height;
  if(innerWidth<innerHeight) [x,y] = angle===90 ? [y,1-x] : [1-y,x];
  if(mirrored) x=1-x;
  const prev = points.get(e.pointerId);
  if(x<0||x>=1||y<0||y>=1) points.delete(e.pointerId);
  else {
    const s = Math.floor(y*6), f = edges.findIndex(edge=>edge>x);
    if(prev?.s===s && prev.f===f) return;
    points.set(e.pointerId,{s,f});
    refresh();
    play(s,.42);
    return;
  }
  refresh();
}
$('board').onpointerdown = e=>{
  if(e.button!==0) return;
  unlock();
  $('board').setPointerCapture(e.pointerId);
  position(e);
};
$('board').onpointermove = e=>{if($('board').hasPointerCapture(e.pointerId)) position(e)};
for(const event of ['pointerup','pointercancel','lostpointercapture']){
  $('board').addEventListener(event,e=>{points.delete(e.pointerId);refresh()});
}

// Read the live fret independently at each string's attack.
const pending = new Set();
function stroke(down,accent){
  const start = context ? context.currentTime+.016 : 0;
  const strength = (down ? .72 : .56)*accent*(.97+Math.random()*.06);
  let delay = 0;
  for(let i=0;i<6;i++){
    const s = down ? i : 5-i;
    const when = start+delay/1000;
    const level = strength*(1-i*(down ? .018 : .05));
    const id = setTimeout(()=>{
      pending.delete(id);
      play(s,level,when);
    },delay);
    pending.add(id);
    delay += (down ? 22 : 20)+Math.random()*3;
  }
}
function tick(){
  if(!running) return;
  if(step===8){
    step = 0;
    if(Array.isArray(mode)){chordIndex = (chordIndex+1)%mode.length;guide()}
  }
  [...$('beats').children].forEach((node,i)=>node.classList.toggle('on',i===Math.floor(step/2)));
  const direction = strokes[pattern][step];
  if(direction!=='.') stroke(direction==='d',step===0 ? 1.08 : step===4 ? 1 : .93);
  step++;
  nextTime = Math.max(nextTime,performance.now()-30)+30000/tempo;
  timer = setTimeout(tick,Math.max(0,nextTime-performance.now()));
}
function strum(on){
  running = on;
  $('auto').setAttribute('aria-pressed',on);
  clearTimeout(timer);
  pending.forEach(clearTimeout);
  pending.clear();
  document.querySelectorAll('#beats i').forEach(i=>i.classList.remove('on'));
  guide();
  if(on){step=0;nextTime=performance.now();tick()}
}
$('auto').onclick = ()=>{unlock();strum(!running)};
$('rhythm').onclick = ()=>{
  pattern = 1-pattern;
  $('rhythm').textContent = pattern?'Шестёрка':'Вниз';
};
function changeTempo(delta){
  tempo = Math.min(200,Math.max(40,tempo+delta));
  $('bpm').textContent = tempo;
}
$('slower').onclick = ()=>changeTempo(-5);
$('faster').onclick = ()=>changeTempo(5);

let angle = 90;
function orient(e){
  const sideways = Math.sin(e.gamma*Math.PI/180)*Math.cos(e.beta*Math.PI/180);
  if(!Number.isFinite(sideways) || Math.abs(sideways)<.7) return;
  const rotation = sideways>0?-90:90;
  if(rotation!==angle){
    angle = rotation;
    if(innerWidth<innerHeight) resetTouches();
    $('studio').style.setProperty('--angle',angle+'deg');
  }
}
function sensors(){
  window.addEventListener('deviceorientation',orient);
}
async function landscape(){
  if(navigator.maxTouchPoints && document.fullscreenEnabled &&
     !matchMedia('(display-mode: standalone)').matches){
    try{ await document.documentElement.requestFullscreen({navigationUI:'hide'}) }catch{}
  }
  try{ await screen.orientation?.lock?.('landscape') }catch{}
}
$('start').onclick = ()=>{
  unlock();
  const api = window.DeviceOrientationEvent;
  if(api?.requestPermission) api.requestPermission().then(r=>{if(r==='granted') sensors()}).catch(()=>{});
  else sensors();
  landscape();
  $('intro').hidden = true;
  $('studio').hidden = false;
};
function pause(){resetTouches();strum(false)}
$('home').onclick = ()=>{
  pause();
  window.removeEventListener('deviceorientation',orient);
  try{screen.orientation?.unlock?.()}catch{}
  if(document.fullscreenElement) document.exitFullscreen().catch(()=>{});
  $('studio').hidden = true;
  $('intro').hidden = false;
};
window.addEventListener('blur',pause);
window.addEventListener('resize',()=>{
  resetTouches();
  if(!$('prefs').hidden) fitSlider();
});
document.addEventListener('visibilitychange',()=>{if(document.hidden) pause()});
for(const event of ['gesturestart','gesturechange','gestureend','contextmenu','selectstart','beforeinput','dblclick']){
  document.addEventListener(event,e=>e.preventDefault(),{passive:false});
}
for(const event of ['touchstart','touchmove','touchend']){
  document.addEventListener(event,e=>{
    if(e.target.closest('button,a,input') && e.touches.length<2) return;
    e.preventDefault();
  },{passive:false});
}

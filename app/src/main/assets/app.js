/* Ridgeline screens. All sleep maths lives in model.js. */
{
const M=self.Sleep,{H,MIN}=M,$=i=>document.getElementById(i),KEY='ridgeline-v1',N=self.RidgeNative;
const fmt=t=>new Date(t).toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit'}),short=t=>fmt(t).replace(':00','');
const two=n=>String(n).padStart(2,'0'),hm=t=>{const d=new Date(t);return two(d.getHours())+':'+two(d.getMinutes())};
const dur=h=>{const m=Math.round(h*60),a=Math.floor(m/60),b=m%60;return a?(b?a+'h '+b+'m':a+'h'):b+'m'};
const esc=s=>String(s).replace(/[&<>"']/g,c=>'&#'+c.charCodeAt()+';'),r5=t=>Math.round(t/(5*MIN))*5*MIN;
const DEF={k:'set',need:M.NEED,lat:15,bed:'23:00',wakes:['08:00','06:30','06:30','06:30','06:30','06:30','08:00'],caf:'cup',ease:true,rem:{}};
const DAYS=['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'],WEEK=[1,2,3,4,5,6,0];
const tick=()=>N?.tick?.();

/* Saved data */
let items={},ui={};
try{items=JSON.parse(localStorage.getItem(KEY)||'{}').items||{}}catch{}
try{ui=JSON.parse(localStorage.getItem(KEY+'-ui')||'{}')||{}}catch{}
const keep=()=>{try{localStorage.setItem(KEY,JSON.stringify({items,dirty:{}}))}catch{toast('Could not save. The phone may be out of space.')}};
const keepUi=()=>{try{localStorage.setItem(KEY+'-ui',JSON.stringify(ui))}catch{}};
function put(id,v){if(v)items[id]=v;else delete items[id];keep();render();remind()}
let tm;function toast(msg,undo){const t=$('toast');($('intake').open?$('intake'):$('sheet').open?$('sheet'):document.body).append(t);t.firstChild.textContent=msg;t.lastChild.hidden=!undo;t.lastChild.onclick=()=>{t.hidden=true;undo&&undo()};t.style.marginBottom=tab==='today'&&t.parentNode===document.body&&!$('sleepBar').hidden?'78px':'';t.hidden=false;clearTimeout(tm);tm=setTimeout(()=>t.hidden=true,6000)}
const save=(id,v,msg)=>{const old=items[id]&&{...items[id]};put(id,v);tick();toast(msg,()=>put(id,old))};
const of=k=>Object.entries(items).filter(([,v])=>v&&v.k===k).map(([id,v])=>({id,...v}));
const settings=()=>{const v={...DEF,...(items.settings||{})};if(!v.src&&v.need===8)v.need=M.NEED;return v};
const setS=(o,msg)=>{const v={...settings(),...o};msg?save('settings',v,msg):put('settings',v)};
const dow=key=>{const[y,m,d]=key.split('-').map(Number);return new Date(y,m-1,d).getDay()},plannedWake=(key,s)=>M.at(key,s.wakes[dow(key)]);

/* Everything the screens need, worked out from the saved items */
let tab='today',planOff=0,planWake=null,scrub=null,cur,nat={},longList=false;
function bedFor(wakeNext,debtH,s,nights){
  const full=r5(wakeNext-(s.need+Math.min(1,debtH*.2))*H-s.lat*MIN);
  if(!s.ease)return{full,best:full};
  /* Usual bedtime = middle one of the last three nights, as hours before waking noon to noon. */
  const l=nights.slice().sort((a,b)=>b.wake-a.wake).slice(0,3).map(n=>{const c=M.clock(n.bed);return c<12?c+24:c}).sort((a,b)=>a-b);
  let u=l.length?l[l.length>>1]:(()=>{const[p,q]=s.bed.split(':').map(Number),c=p+q/60;return c<12?c+24:c})();
  const noon=M.at(M.addDays(M.dayKey(wakeNext),-1),'12:00'),usual=noon+(u-12)*H;
  return{full,usual,best:Math.max(full,Math.min(r5(usual-30*MIN),wakeNext-5*H))};
}
function work(){
  const now=Date.now(),s=settings(),nights=of('night').filter(n=>n.wake>n.bed),naps=of('nap').filter(n=>n.wake>n.bed),live=items.live;
  const by={};for(const n of nights)by[M.dayKey(n.wake)]=M.slept(n);for(const n of naps){const k=M.dayKey(n.wake);if(by[k]!=null)by[k]+=M.slept(n)}
  const last=nights.filter(n=>n.wake<=now&&now-n.wake<22*H).sort((a,b)=>b.wake-a.wake)[0];
  let key=M.dayKey(now),wake;
  if(last){wake=last.wake;key=M.dayKey(wake)}else{wake=plannedWake(key,s);if(now<wake){key=M.addDays(key,-1);wake=plannedWake(key,s)}}
  const D=M.debt(by,s.need,key,14,s.seed||0),onset=s.work?(s.work.includes(dow(key))?s.onW:s.onF):null;
  const wk=M.at(key,s.wakes[1]),ub=M.at(key,s.bed),fall=s.phase??M.clock(wk-((wk-ub+24*H)%(24*H)-s.lat*MIN)/2);
  const mid=M.midSleep(nights,fall),checks=of('check').sort((a,b)=>b.t-a.t).slice(0,60),shift=M.fitShift(checks,mid);
  const tKey=M.addDays(key,1),wakeNext=planWake?M.at(tKey,planWake):plannedWake(tKey,s),B=bedFor(wakeNext,D.hours,s,nights),best=Math.max(wake+11*H,B.best);
  const bed=best+planOff*MIN,from=live?live.bed:Math.max(best,now),slept=last?by[key]:onset?M.wrap((wake-M.at(key,onset))/H):Math.max(0,M.wrap((wake-ub)/H)-s.lat/60);
  const sleeps=[...naps.filter(n=>n.bed>=wake).map(n=>({from:n.bed+(n.lat||0)*MIN,to:n.wake})),{from:from+s.lat*MIN,to:Math.max(wakeNext,from+H)}];
  const ctx={wake,slept,debt:D.hours,mid,shift,sleeps},pts=M.curve(ctx),z=M.zones(pts,wake,best);
  return{now,s,nights,naps,live,by,last,key,wake,D,mid,shift,checks,wakeNext,best,full:B.full,bed,slept,ctx,pts,z,got:Math.max(0,(wakeNext-bed)/H-s.lat/60)}
}
const NAME={groggy:'Still waking up',peak1:'Morning peak',dip:'Afternoon dip',peak2:'Evening peak',wind:'Time to wind down'};
function state(c,t){
  if(c.live&&t>=c.live.bed)return['Sleep well','In bed since '+fmt(c.live.bed)];
  if(t>=c.best)return['Time for bed','Aim for lights out now'];
  const z=c.z.find(z=>t>=z.from&&t<z.to);if(z)return[NAME[z.id],'Until '+fmt(z.to)];
  const n=c.z.filter(z=>z.from>t).sort((a,b)=>a.from-b.from)[0];
  return n?[n.id.startsWith('peak')?'Energy is rising':'Energy is easing',(n.id==='wind'?'Wind down':NAME[n.id])+' at '+fmt(n.from)]:['Energy is easing','Bed at '+fmt(c.best)];
}

/* The two drawings */
const line=(p,X,Y)=>p.map((q,i)=>(i?'L':'M')+X(q.t).toFixed(1)+' '+Y(q.e).toFixed(1)).join('');
const smooth=p=>p.map((q,i)=>{let a=0,n=0;for(let j=Math.max(0,i-3);j<=Math.min(p.length-1,i+3);j++){a+=p[j].e;n++}return{t:q.t,e:a/n}});
/* The hill is built once per change; dragging and the opening move only touch the sun, the trail and the text. */
let geo=null,anim=null;
const FAR=[[0,.66,.2,.5,.42,.64,.68,.46,1,.6],[0,.8,.28,.68,.56,.78,.82,.66,1,.74]];
const range=(p,W,Ht)=>{let d=`M0 ${p[1]*Ht}`;for(let i=2;i<p.length;i+=2){const x0=p[i-2]*W,y0=p[i-1]*Ht,x=p[i]*W,y=p[i+1]*Ht,m=(x0+x)/2;d+=`C${m} ${y0} ${m} ${y} ${x} ${y}`}return d+`V${Ht}H0Z`};
const pine=(x,y,s)=>`<path d="M${x} ${y-s}l${s*.3} ${s*.42}h-${s*.14}l${s*.26} ${s*.62}h-${s*.84}l${s*.26}-${s*.62}h-${s*.14}z"/>`;
const phase=(c,t)=>c.live||t>=c.best-H||t<c.wake?'night':t<c.wake+2*H?'dawn':t>=c.best-4*H?'dusk':'day';
function draw(){
  const c=cur,el=$('ridge'),W=el.clientWidth,Ht=320;if(!W||!c)return;
  const X=t=>(t-c.wake)/(24*H)*W,Y=e=>Ht-46-e/84*(Ht-112),pts=smooth(c.pts),free=smooth(M.curve({...c.ctx,debt:0,slept:Math.max(c.slept,c.s.need)}));
  const top=line(pts,X,Y),over=line(free,X,Y),bx=X(c.best),by=Y(M.energyAt(pts,c.best)),night=phase(c,c.now)==='night',at=h=>c.wake+h*H,yy=t=>Y(M.energyAt(pts,t)),close_=`L${W} ${Ht}L0 ${Ht}Z`;
  let o='<defs><linearGradient id="g" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#25605f"/><stop offset=".45" stop-color="#14393e"/><stop offset="1" stop-color="#0b2226"/></linearGradient><radialGradient id="gl"><stop offset="0" stop-color="#ffb08f" stop-opacity=".75"/><stop offset="1" stop-color="#ff8f6b" stop-opacity="0"/></radialGradient><clipPath id="past"><rect id="pastR" x="0" y="-20" height="400"/></clipPath><linearGradient id="fr" gradientUnits="userSpaceOnUse" x1="'+(bx-90)+'" x2="'+(bx-14)+'" y1="0" y2="0"><stop offset="0" stop-color="#d8f0ea"/><stop offset="1" stop-color="#d8f0ea" stop-opacity="0"/></linearGradient></defs>';
  for(let i=0;i<30;i++){const x=((i*61)%97)/97*W;if(!night&&x<bx-10)continue;o+=`<circle cx="${x}" cy="${6+(i*41)%130}" r="${i%4?1:1.8}" fill="#fff" opacity="${i%3?.55:.9}"/>`}
  const mx=Math.min((bx+W)/2,W-34);o+=`<path d="M${mx+4} 24a16 16 0 1 0 13 26a13 13 0 0 1-13-26z" fill="#fdeee2"/>`;
  o+=`<path d="${range(FAR[0],W,Ht)}" fill="#fff" opacity=".08"/><path d="${range(FAR[1],W,Ht)}" fill="#0e3a41" opacity=".2"/>`;
  /* What sleep debt takes away: the space up to the dashed line. */
  if(c.D.hours>1)o+=`<path d="${over+close_}" fill="url(#fr)" opacity=".2"/><path d="${over}" fill="none" stroke="url(#fr)" stroke-width="1.600" stroke-dasharray="2 6" stroke-linecap="round" opacity=".95"/>`;
  o+=`<g fill="#14393e">${[[6.3,12],[6.7,17],[7.1,13],[11.9,14],[12.3,19],[12.7,12]].filter(([h])=>at(h)<c.best-.8*H).map(([h,z])=>pine(X(at(h)),yy(at(h))+3,z)).join('')}</g>`;
  o+=`<path d="${top+close_}" fill="url(#g)"/><path d="${top}" fill="none" stroke="#fff" stroke-width="1.500" opacity=".28"/><path d="${top}" fill="none" stroke="#ff8f6b" stroke-width="4" stroke-linecap="round" clip-path="url(#past)"/>`;
  o+=`<g transform="translate(${M.clamp(bx,18,W-18)} ${by})"><circle r="30" cy="-6" fill="url(#gl)" opacity="${night?1:.45}"/><path d="M-15 4L0-18L15 4Z" fill="#fbe3d0"/><path d="M0-18L15 4H5Z" fill="#d98f79"/><path d="M-5 4L0-9L5 4Z" fill="${night?'#ffb35c':'#a85a45'}"/></g>`;
  for(const[id,w]of[['peak1','Peak'],['dip','Dip'],['peak2','Peak']]){const z=c.z.find(z=>z.id===id);if(!z)continue;const x=M.clamp(X(z.at),36,W-36),y=yy(z.at);o+=`<text x="${x}" y="${y+34}" text-anchor="middle">${w}</text><text x="${x}" y="${y+51}" text-anchor="middle" class="q">${esc(short(r5(z.at)))}</text>`}
  const p=c.z.find(z=>z.id==='peak1');if(p&&c.D.hours>3)o+=`<text x="${M.clamp(X(p.at),58,W-58)}" y="${Y(M.energyAt(free,p.at))-10}" text-anchor="middle">Fully rested</text>`;
  o+=`<text x="18" y="${Ht-12}" class="q">Woke ${esc(short(c.wake))}</text><text x="${M.clamp(bx,60,W-18)}" y="${Ht-12}" text-anchor="${bx>W-60?'end':'middle'}" class="q">Bed ${esc(short(c.best))}</text>`;
  o+=`<g id="sunG"><path id="sunL" d="M0 14V20" stroke="#fff" stroke-width="1.500" opacity="0"/><circle r="34" fill="url(#gl)"/><circle r="12" fill="#ff8f6b" stroke="#fff" stroke-width="3"/><g id="tip" visibility="hidden"><rect x="-44" y="-58" width="88" height="32" rx="16" fill="#eef6f2"/><text y="-37" text-anchor="middle" style="fill:#0b2226;font-size:15px"></text></g></g>`;
  el.innerHTML=o;document.querySelector('.sky').dataset.phase=phase(c,c.now);
  geo={W,X,Y,pts,sun:$('sunG'),past:$('pastR'),ln:$('sunL'),tip:$('tip'),tipT:$('tip').lastChild,tipR:$('tip').firstChild};
  place(scrub??anim??M.clamp(c.now,c.wake,c.wake+24*H));say()}
function place(t){const g=geo,x=M.clamp(g.X(t),13,g.W-13),on=scrub!=null;g.sun.setAttribute('transform',`translate(${x.toFixed(1)} ${g.Y(M.energyAt(g.pts,t)).toFixed(1)})`);g.past.setAttribute('width',Math.max(0,x));
  g.ln.setAttribute('opacity',on?.6:0);g.ln.setAttribute('d',`M0 14V${(276-g.Y(M.energyAt(g.pts,t))).toFixed(0)}`);g.tip.setAttribute('visibility',on?'visible':'hidden');if(on){g.tipT.textContent=fmt(t);const dx=M.clamp(x,54,g.W-54)-x;g.tip.setAttribute('transform',`translate(${dx} 0)`)}}
let said='';
function say(){const c=cur,[a,b]=state(c,scrub??c.now);if(scrub!=null&&said&&a!==said)tick();said=a;$('now').textContent=a;$('nowSub').textContent=scrub!=null?'At '+fmt(scrub):b;$('hint').hidden=!!ui.scrubbed;
  $('date').textContent=new Date(c.now).toLocaleDateString('en-US',{weekday:'long',month:'long',day:'numeric'})}
/* Once per opening, the sun walks from waking up to now. */
function walk(){if(matchMedia('(prefers-reduced-motion:reduce)').matches||!geo||!cur)return;const a=cur.wake,b=M.clamp(cur.now,a,a+24*H),t0=performance.now();
  const f=n=>{const k=Math.min(1,(n-t0)/900);if(scrub!=null||tab!=='today'){anim=null;return}anim=k<1?a+(b-a)*(1-(1-k)**3):null;place(anim??b);if(k<1)requestAnimationFrame(f)};anim=a;requestAnimationFrame(f);setTimeout(()=>{if(anim!=null){anim=null;if(scrub==null)place(b)}},1600)}
function drawNext(){
  const c=cur,el=$('next'),W=el.clientWidth;if(!W)return;
  const mk=g=>smooth(M.curve({wake:c.wakeNext,slept:g,debt:M.nextDebt(c.D.hours,c.s.need,g),mid:c.mid,shift:c.shift,sleeps:[]},16)),X=t=>(t-c.wakeNext)/(16*H)*W,Y=e=>140-e/85*112,area=p=>line(p,X,Y)+`L${W} 150L0 150Z`;
  el.innerHTML=(planOff>10?`<path d="${area(mk((c.wakeNext-c.best)/H-c.s.lat/60))}" fill="#5d9490"/>`:'')+`<path d="${area(mk(c.got))}" fill="#0b2226"/><text x="18" y="24">Your energy tomorrow</text>`+[0,5,10].map(h=>`<text x="${X(c.wakeNext+h*H)+18}" y="140">${esc(short(c.wakeNext+h*H))}</text>`).join('');
}

/* Text blocks */
const row=(t,h,d,cls='')=>`<li class="${cls}"><time>${esc(t)}</time><div><b>${esc(h)}</b><br><span class="soft">${esc(d)}</span></div></li>`;
const ICON={up:'M3 17l6-7 4 4 8-9M15 5h6v6',down:'M3 7l6 7 4-4 8 9M15 19h6v-6',cup:'M5 9h11v5a5 5 0 0 1-5 5h-1a5 5 0 0 1-5-5zM16 10h2a2.500 2.500 0 0 1 0 5h-2M8 3v2M12 3v2',lamp:'M8 3h8l3 8H5zM12 11v9M8 21h8',book:'M12 6c-2-2-5-2-8-2v14c3 0 6 0 8 2 2-2 5-2 8-2V4c-3 0-6 0-8 2zM12 6v14',moon:'M20 14.500A8.500 8.500 0 1 1 9.500 4a7 7 0 0 0 10.500 10.500z',nap:'M4 5h8l-8 9h8M14 12h6l-6 7h6',bolt:'M13 3L5 14h6l-1 7 8-11h-6z'};
const icon=k=>`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${ICON[k]}"/></svg>`;
/* e = [from, to, title, detail, icon] */
const steps=(ev,now)=>{const nx=ev.findIndex(e=>e[1]>now||e[0]>now);return ev.map((e,i)=>`<li class="${i===nx?'next':i<nx||nx<0?'past':''}"><span class="ic">${icon(e[4])}</span><div><b>${esc(e[2])}</b><span class="soft">${esc(e[3])}</span></div><time>${e[0]<=now&&e[1]>now?'Now':esc(fmt(e[0]))}</time></li>`).join('')};
const CAF={cup:8.8,strong:13.2};
function dayPlan(c){
  const z=id=>c.z.find(z=>z.id===id),ev=[],p1=z('peak1'),d=z('dip'),p2=z('peak2');
  if(p1)ev.push([p1.from,p1.to,'Morning peak','Best time for hard thinking','up']);
  if(CAF[c.s.caf]){const t=r5(c.best-CAF[c.s.caf]*H);ev.push([t,t,'Last coffee',c.s.caf==='strong'?'Strong caffeine lasts even longer':'So it wears off by bedtime','cup'])}
  if(d)ev.push([d.from,d.to,'Afternoon dip',d.at<c.best-7*H?'Easy tasks, a walk or a 10 to 20 minute nap':'Easy tasks or a walk','down']);
  if(p2)ev.push([p2.from,p2.to,'Evening peak','Good for practice, training or projects','up']);
  ev.push([c.best-3*H,c.best-3*H,'Dim the lights','Bright light keeps your body awake','lamp'],[c.best-H,c.best,'Wind down','Put work and bright screens away','book'],[c.best,c.best+H,'Lights out',dur((c.wakeNext-c.best)/H-c.s.lat/60)+' of sleep before '+fmt(c.wakeNext),'moon']);
  return ev.sort((a,b)=>a[0]-b[0])
}
const level=h=>h<3?'Low':h<7?'Moderate':'High';

/* One card at a time: whatever matters most right now */
const tonightKey=c=>'n-'+M.dayKey(c.now);
/* What the band recorded for a night, even if that night was typed, fixed or deleted here */
const bandNight=id=>M.detected([],nat.watch||[],{})[id];
const useBand=id=>{const b=bandNight(id);if(b)save(id,{...b,natural:!!items[id]?.natural},'Using the night from your band')};
/* True when the band has a night that is not shown because the person's own entry comes first */
const hidden=id=>{const v=items[id],b=v&&(v.k==='night'||v.k==='skip')&&v.auto!=='watch'&&bandNight(id);return b||null};
const hasBand=c=>c.nights.some(n=>n.auto==='watch');
const FACES=['Drained','Low','Okay','Good','Sharp'].map((w,i)=>`<button data-v="${i+1}"><i style="--h:${5+i*5}px"></i>${w}</button>`).join('');
function pickCard(c){
  if(!c.s.work)return'checkup';
  if(c.live)return'live';
  const n=items[tonightKey(c)],up=plannedWake(M.dayKey(c.now),c.s);
  if(n?.auto==='phone'&&c.now-n.wake<16*H)return'confirm';
  if(n?.k==='night'&&hidden(tonightKey(c))&&ui.mine!==tonightKey(c))return'mine';
  if(N&&!nat.phoneOn&&!nat.watchOn&&!ui.noTrack)return'track';
  if(!n&&c.now>=up&&c.now<c.best-3*H)return nat.watchOn&&nat.mi&&hasBand(c)?'sync':'log';
  if(N?.openMi&&nat.watchSupported&&!nat.watchOn&&c.s.work&&!(c.now-ui.bandLater<3*864e5))return'band';
  const lc=c.checks[0];if((!lc||c.now-lc.t>3*H)&&c.now>c.wake+H&&c.now<c.best-3*H)return'feel';
  return null
}
function renderCard(c){
  const k=pickCard(c),n=items[tonightKey(c)];$('cardBox').hidden=!k;if(!k)return;
  const T={
    checkup:'<h2>Make it yours</h2><p class="soft">Five quick questions, about a minute.</p><button class="go wide" data-do="checkup">Start the check-up</button>',
    confirm:()=>`<div><h2>Did you sleep ${esc(dur(M.slept(n)))}?</h2><p class="soft">${esc(fmt(n.bed))} to ${esc(fmt(n.wake))}, from your ${dev(n)}</p></div><div class="pair"><button data-do="fix">Fix it</button><button class="go" data-do="yes">Looks right</button></div><button class="bare" data-do="yesNat">Yes, and I woke up without an alarm</button>`,
    mine:()=>{const b=hidden(tonightKey(c));return`<div><h2>Your band says ${esc(dur(M.slept(b)))}</h2><p class="soft">${esc(fmt(b.bed))} to ${esc(fmt(b.wake))}${b.hy?', with sleep stages':''}. You saved ${esc(dur(M.slept(n)))}.</p></div><div class="pair"><button data-do="keepMine">Keep mine</button><button class="go" data-do="useBand">Use the band</button></div>`},
    live:'<div><h2>Tracking your sleep</h2><p class="soft">Tap the button below when you get up.</p></div><button data-do="cancel">Cancel sleep</button>',
    sync:'<div><h2>No sleep from your band yet</h2><p class="soft">Open Mi Fitness and pull down to sync, then come back.</p></div><button class="go wide" data-do="mi">Open Mi Fitness</button><button class="bare" data-do="fix">Add it myself</button>',
    band:'<div><h2>Got your band?</h2><p class="soft">Connect it for more exact nights and your sleeping heart rate.</p></div><button class="go wide" data-do="band">Set up my band</button><button class="bare" data-do="bandLater">Not yet</button>',
    track:'<h2>Skip the typing</h2><p class="soft">Your phone can log your sleep from movement and light. Keep it near your bed.</p><button class="go wide" data-do="phone">Track with this phone</button>'+(nat.watchSupported?'<button data-do="band">I have a watch or band</button>':'')+'<button class="bare" data-do="noTrack">I\'ll add nights myself</button>',
    log:'<h2>How did last night go?</h2><button class="go wide" data-do="fix">Add last night</button>',
    feel:()=>`<div><h2>How is your energy?</h2><p class="soft small">${c.checks.length<8?`${8-c.checks.length} more and your curve starts fitting you`:c.shift?`Your curve moved ${esc(dur(Math.abs(c.shift)))} ${c.shift>0?'later':'earlier'} to fit you`:'Your curve matches you so far'}</p></div><div class="faces">${FACES}</div>`
  }[k];$('card').innerHTML=typeof T==='function'?T():T;
}
const dev=n=>n.mi?'band':n.auto==='phone'||n.via==='phone'?'phone':'watch';
const confirmNight=natural=>{const id=tonightKey(cur),{auto,...v}=items[id];save(id,{...v,natural,via:auto},'Thanks, saved')};

function render(){
  const c=cur=work(),{s,D,now}=c,sw=(id,on)=>$(id).setAttribute('aria-checked',!!on);
  if(tab==='today'){
    const guess=D.logged<5&&s.seed!=null,known=D.logged||s.seed!=null,ln=c.nights.find(n=>M.dayKey(n.wake)===M.dayKey(now)),got=ln&&c.by[M.dayKey(now)],hw=M.heartOf(ln,c.nights),lv=level(D.hours);
    $('debt').textContent=known?dur(D.hours):'?';$('debtSay').textContent=known?lv+(guess?', estimate':''):'Add a night to start';$('debtBar').innerHTML=['Low','Moderate','High'].map(x=>`<i class="${known&&x===lv?'on':''}"></i>`).join('');
    $('lnBig').textContent=ln?dur(got):'Add it';$('lnSay').textContent=!ln?'Nothing logged yet':hw?.high?`Heart rate ${hw.diff} above usual`:got>=s.need-.25?'Target met':dur(s.need-got)+' short';$('lnBar').innerHTML=`<i style="width:${ln?M.clamp(got/s.need*100,4,100):0}%"></i>`;
    const left=(c.best-now)/H,done=M.clamp((now-c.wake)/(c.best-c.wake),0,1);$('bedAt').textContent=fmt(c.best);
    $('bedSay').textContent=(c.live?'Sleep well':left>0?'In '+dur(Math.max(1/60,left)):'Now')+(c.best>c.full+10*MIN?', 30 min earlier than usual':', for '+dur((c.wakeNext-c.best)/H-s.lat/60)+' of sleep');
    $('ring').setAttribute('stroke-dashoffset',(1-done)*100);
    $('glance').classList.toggle('eve',left<5);
    $('rows').innerHTML=steps(dayPlan(c).filter(e=>e[1]>now||e[0]>now).slice(0,3),now);
    renderCard(c);renderFocus(c);pulseTile();
    const eve=now>c.best-3*H&&now<c.wake+22*H;$('sleepBar').hidden=!c.live&&!eve;$('main').textContent=c.live?"I'm awake":'Going to sleep';
    $('today').style.paddingBottom=$('sleepBar').hidden?'':'84px';draw()}
  if(tab==='tonight'){
    $('alarm').hidden=!N?.alarm;$('alarm').textContent='Set an alarm for '+fmt(c.wakeNext);$('planBed').textContent=fmt(c.bed);$('plan').value=planOff;$('plan').setAttribute('aria-valuetext',fmt(c.bed));$('planReset').hidden=!planOff&&!planWake;
    if(document.activeElement!==$('planWake'))$('planWake').value=hm(c.wakeNext);
    const nd=M.nextDebt(D.hours,s.need,c.got);$('planSay').textContent=`You'd sleep ${dur(c.got)}. Your sleep debt would ${Math.abs(nd-D.hours)<.1?'stay at '+dur(nd):(nd<D.hours?'drop':'grow')+' to '+dur(nd)}.`;
    $('prep').innerHTML=steps([...(CAF[s.caf]?[[c.bed-CAF[s.caf]*H,'','Last coffee','So it wears off in time','cup']]:[]),[c.bed-3*H,'','Dim the lights','And finish your last big meal','lamp'],[c.bed-H,'','Wind down','Put work and bright screens away','book'],[c.bed,'','Lights out',`Gives you ${s.lat} minutes to drift off`,'moon']].map(e=>[r5(e[0]),r5(e[0]),...e.slice(2)]),now);
    drawNext()}
  if(tab==='nights')renderNights(c);
  if(tab==='me'){
    const k=s.work&&M.checkup(s);$('meType').textContent=k?TYPE[k.type][0]:'Your sleep profile';
    $('meSay').textContent=k?`About ${dur(k.week)} a night by your answers. ${Math.abs(k.shift)>=1?`Days off run ${dur(Math.abs(k.shift))} ${k.shift>0?'later':'earlier'}.`:'Your days off match your workdays.'}`:'Five quick questions set your body clock and targets.';
    $('retake').textContent=k?'Retake the check-up':'Take the sleep check-up';$('retake').className=k?'wide':'go wide';
    if(document.activeElement!==$('need'))$('need').value=s.need;$('needOut').textContent=dur(s.need);
    const w=WEEK.map(d=>s.wakes[d]);$('daysSay').textContent=new Set(w).size===1?'Every day '+short(M.at('2026-01-05',w[0])):new Set(w.slice(0,5)).size===1&&w[5]===w[6]?`Weekdays ${short(M.at('2026-01-05',w[0]))}, weekends ${short(M.at('2026-01-05',w[5]))}`:'Different each day';
    $('nativeSet').hidden=!N;$('watchBtn').hidden=!nat.watchSupported;sw('phoneSw',nat.phoneOn);$('phoneSay').textContent=nat.phoneOn&&nat.phoneStatus==='error'?'Could not start. Turn it off and on again.':'Uses movement and light';$('watchSay').textContent=nat.watchOn?(hasBand(c)?'Connected':'Connected, waiting for a night'):'Not connected';
    $('remBox').hidden=!N?.remind;$('remCaf').hidden=!CAF[s.caf];$('cafSay').textContent=CAF[s.caf]?`Around ${fmt(r5(c.best-CAF[s.caf]*H))} today`:'';
    $('where').textContent=N?'Everything stays on this phone. Ridgeline has no internet access.':'Saved in this browser only.'}
  sw('ease',s.ease);sw('remWind',s.rem?.wind);sw('remCaf',s.rem?.coffee);sw('remWind2',s.rem?.wind);sw('remMorn',s.rem?.morning);$('remWind2').hidden=!N?.remind;
  if(tab==='science')science(c);if(tab==='pulse')$('pulse').hidden=false,pulsePage();if(tab==='band')renderBand(c);
  for(const i of['today','tonight','nights','me','science','band','pulse'])$(i).hidden=i!==tab;
  document.querySelectorAll('nav button').forEach(b=>b.dataset.tab===(tab==='science'||tab==='band'?'me':tab==='pulse'?'today':tab)?b.setAttribute('aria-current','page'):b.removeAttribute('aria-current'));
  if(tab==='today')draw();if(tab==='tonight')drawNext();
}
const TYPE={early:['Early bird','Your body likes early nights and early mornings.'],middle:['In the middle','Your body clock sits between the early and late types.'],late:['Night owl','Your body clock runs late, so mornings are harder for you.']};

const FOCUS={longer:c=>['Get closer to your target','A set bedtime works better than general advice. Tonight: '+fmt(c.best)+'.'],
  steady:(c,f)=>['Keep the same bedtime','Aim for within 30 minutes of '+short(M.at('2026-01-05',two(Math.floor(f.usual%24))+':'+two(Math.floor(f.usual%1*60/5)*5)))+'. Late nights raise your sleeping heart rate.'],
  keep:()=>['Keep it going','Your sleep is long enough and steady. Protect it.']};
function renderFocus(c){
  const f=M.focus(c.nights,c.by,c.s.need,c.now);$('focusBox').hidden=!f;if(!f)return;const[t,d]=FOCUS[f.kind](c,f);
  $('focus').innerHTML=`<div><p class="soft small">This week</p><h2>${esc(t)}</h2></div><div class="dots" role="img" aria-label="${f.done} of ${f.logged} nights on track">${f.days.map(x=>`<span><i class="${x.hit?'hit':x.hit===false?'miss':''}"></i>${'SMTWTFS'[dow(x.key)]}</span>`).join('')}</div><p class="soft">${esc(d)}</p>`}

/* One night up close */
const STAGE={w:['Awake','#f3b08f'],r:['REM','#8fd0c8'],l:['Light','#4f9490'],d:['Deep','#2b6663']};
function detail(key){
  const n=cur.nights.find(n=>M.dayKey(n.wake)===key);if(!n||(!n.hy&&n.hr==null))return edit('night',key);
  const [y,m,d]=key.split('-').map(Number),total=(n.wake-n.bed)/MIN,w=M.heartOf(n,cur.nights),sum={};(n.hy||[]).forEach(([c,,l])=>sum[c]=(sum[c]||0)+l);
  const L=[head(key===M.dayKey(Date.now())?'Last night':'Night before '+new Date(y,m-1,d).toLocaleDateString('en-US',{weekday:'long',month:'short',day:'numeric'})),
    el(`<div><p class="mid">${esc(dur(M.slept(n)))} asleep</p><p class="soft">${esc(fmt(n.bed))} to ${esc(fmt(n.wake))}${n.lat?', awake for '+esc(dur(n.lat/60)):''}</p></div>`)];
  if(n.hr!=null)L.push(el(`<div class="heart"><b>${n.hr}</b><div><h3>Sleeping heart rate</h3><p class="soft">${w.need?`${w.need} more night${w.need===1?'':'s'} to learn your normal`:w.high?`${w.diff} above your usual ${w.usual}`:`Normal for you. Usual is ${w.usual}`}${n.lo!=null?`. Lowest ${n.lo}`:''}</p></div></div>`));
  if(w?.high)L.push(para('A later bedtime or alcohol can do this. One high night is common, so watch the trend.'));
  if(n.hy)L.push(el(`<div><div class="hyp">${n.hy.map(([c,s,l])=>`<i class="s-${c}" style="left:${M.clamp(s/total*100,0,100)}%;width:${M.clamp(l/total*100,.3,100)}%"></i>`).join('')}</div><div class="key">${['w','r','l','d'].filter(c=>sum[c]).map(c=>`<span><i class="s-${c}"></i>${STAGE[c][0]} ${esc(dur(sum[c]/60))}</span>`).join('')}</div><p class="soft small">Stages are a rough guess on any wrist band. The total is what counts.</p></div>`));
  const na=el('<button type="button" class="line" role="switch"><span>I woke up without an alarm</span><i class="sw"></i></button>');na.setAttribute('aria-checked',!!n.natural);
  na.onclick=()=>{const v=items[n.id];put(n.id,{...v,natural:!v.natural});na.setAttribute('aria-checked',!v.natural);tick()};
  L.push(na,pair(btn('Fix the times',()=>edit('night',key)),btn('Done',close,'go')));open(L)}

/* Pulse: the day comes from the band through Health Connect, a live reading straight from the band over Bluetooth */
const live={s:'',bpm:0,name:'',buf:[],avg:0},busy=()=>['search','connect','on','loose'].includes(live.s),reading=()=>live.s==='on'||live.s==='loose';
const day=()=>M.dayPulse([...(nat.pulse||[]),...(ui.pulse||[])],Date.now());
const ago=t=>{const m=Math.round((Date.now()-t)/MIN);return m<2?'Just now':m<60?m+' minutes ago':'At '+fmt(t)};
function bars(d,W,Ht,pad=0){const t0=Date.now()-24*H,lo=Math.min(d.lo-4,50),hi=Math.max(d.hi+4,90),w=Math.max(3,(W-pad)/48-2),X=t=>(t-t0)/(24*H)*(W-pad),Y=v=>6+(hi-v)/(hi-lo)*(Ht-12);
  return{X,Y,lo,hi,svg:d.bars.map(b=>{const y=Y(b.hi),h=Math.max(w,Y(b.lo)-y);return`<rect x="${M.clamp(X(b.t+15*MIN)-w/2,0,W-pad-w).toFixed(1)}" y="${M.clamp(y,0,Ht-h).toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" rx="${(w/2).toFixed(1)}" fill="#ff8f6b"/>`}).join('')}}
function pulseTile(){
  const on=!!N&&!!(nat.heartOn||nat.live&&nat.mi);$('pulseBox').hidden=!on;if(!on)return;const d=day();
  $('puBig').innerHTML=d?`${d.bpm} <small>bpm</small>`:'Measure';$('puSay').textContent=d?ago(d.t):'No readings yet today';$('puMini').innerHTML=d?bars(d,132,56).svg:''}
function pulsePage(){
  const d=day();$('puDay').hidden=!d;pulseNow(d);if(!d)return;
  $('puLo').textContent=d.lo+' bpm';$('puHi').textContent=d.hi+' bpm';
  const el=$('puChart'),W=el.clientWidth,P=34;if(!W)return;const b=bars(d,W,160,P),n=cur.last,g=[60,80,100,120,140,160,180].filter(v=>v>b.lo&&v<b.hi).filter((v,i,a)=>a.length<4||i%2===0);
  el.innerHTML=(n&&b.X(n.wake)>0?`<rect x="${Math.max(0,b.X(n.bed))}" y="0" width="${b.X(n.wake)-Math.max(0,b.X(n.bed))}" height="160" rx="8" fill="#14343a"/><text x="${(Math.max(0,b.X(n.bed))+b.X(n.wake))/2}" y="16" text-anchor="middle">Asleep</text>`:'')+g.map(v=>`<path d="M0 ${b.Y(v)}H${W-P}" stroke="#2a4f54"/><text x="${W}" y="${b.Y(v)+5}" text-anchor="end">${v}</text>`).join('')+b.svg+
    [0,1,2,3].map(i=>{const t=Math.ceil((Date.now()-24*H)/(6*H))*6*H+i*6*H;return[t,b.X(t)]}).filter(([,x])=>x>20&&x<W-P-10).map(([t,x])=>`<text x="${x}" y="182" text-anchor="middle">${esc(short(t))}</text>`).join('');
  el.setAttribute('aria-label',`Heart rate over the last 24 hours, from ${d.lo} to ${d.hi}`);$('puTip').textContent='Tap a bar to see its time.';
  el.onpointerdown=el.onpointermove=e=>{if(e.type==='pointermove'&&!e.buttons)return;const x=e.clientX-el.getBoundingClientRect().left,q=d.bars.slice().sort((p,r)=>Math.abs(b.X(p.t+15*MIN)-x)-Math.abs(b.X(r.t+15*MIN)-x))[0];
    $('puTip').textContent=`${fmt(q.t)} to ${fmt(q.t+30*MIN)}: ${q.lo===q.hi?q.lo:q.lo+' to '+q.hi} bpm`}}
const SAYS={search:'Looking for your band. Turn on sharing first:',connect:'Found it. Connecting.',none:'Could not find your band. Check these three things, then try again:',quiet:'Connected, but no pulse came through. Turn Share HR off and on, then try again.',lost:'The band disconnected.',off:'Bluetooth is off.',denied:'Ridgeline needs the Nearby devices permission to hear your band.',loose:'No contact. Move the band a little higher and tighten it.'};
function pulseNow(d=day()){
  const s=live.s,on=reading(),t=live.buf.length?(Date.now()-live.buf[0][0])/1000:0,old=!d||Date.now()-d.t>H;
  $('puTop').textContent=on?'Live'+(live.name?' from '+live.name:''):live.avg?'Your measurement':d?(nat.pulseMi?'Latest from your band':'Latest reading'):'Your pulse';
  $('puNum').textContent=on?(s==='on'?live.bpm:'...'):live.avg||d?.bpm||'...';$('puNow').hidden=!on&&!live.avg&&!d;$('puNow').className=s==='on'?'beat':'';if(s==='on')$('puNow').style.setProperty('--b',(60/live.bpm).toFixed(2)+'s');
  $('puText').textContent=s==='on'?(live.avg?`One-minute average: ${live.avg}. Stop when you like.`:`Sit still. ${Math.max(1,Math.ceil(60-t))} seconds to go.`):SAYS[s]||(live.avg?'Average of your live reading.':d?ago(d.t)+(old?'. Mi Fitness brings newer ones when it syncs.':''):nat.heartOn?'No readings yet. They arrive when Mi Fitness syncs.':'Take a live reading from your band.');
  $('puHow').hidden=!['search','none','quiet'].includes(s)&&!(s===''&&!live.avg&&nat.live&&!ui.shared);
  $('puLine').toggleAttribute('hidden',!on);if(on){const W=$('puLine').clientWidth||340,b=live.buf.filter(x=>x[0]>Date.now()-6e4),v=b.map(x=>x[1]),lo=Math.min(...v)-3,hi=Math.max(...v)+3;$('puLine').innerHTML=b.length>1?`<path d="${b.map((x,i)=>(i?'L':'M')+((x[0]-Date.now()+6e4)/6e4*(W-6)).toFixed(1)+' '+(6+(hi-x[1])/(hi-lo)*64).toFixed(1)).join('')}" fill="none" stroke="#ff8f6b" stroke-width="2.500" stroke-linejoin="round" stroke-linecap="round"/>`:''}
  $('puGo').hidden=!nat.live;$('puGo').textContent=busy()?'Stop':s==='off'?'Turn on Bluetooth':s==='denied'?'Allow it':s||live.avg?'Measure again':'Measure now';
  $('puAlt').hidden=busy()||!nat.mi||!old||!nat.heartOn;$('puAlt').textContent='Open Mi Fitness to sync'}
/* Readings of 15 seconds or more join the day, as one average. */
function keepPulse(){const b=live.buf;if(b.length>4&&b.at(-1)[0]-b[0][0]>=15e3){const end=b.at(-1)[0],v=b.filter(x=>x[0]>end-6e4).map(x=>x[1]);live.avg=Math.round(v.reduce((p,q)=>p+q,0)/v.length);ui.pulse=[...(ui.pulse||[]).filter(x=>x[0]>end-24*H),[end,live.avg]];keepUi()}live.buf=[]}
const stopPulse=()=>{if(!live.s)return;const b=busy();live.s='';if(b)N?.live(false);keepPulse()};
self.ridgePulse=(s,bpm,name)=>{const was=live.s;
  if(s==='on'){if(!was)return;live.s=s;live.bpm=bpm;live.name=name;live.buf.push([Date.now(),bpm]);if(!ui.shared){ui.shared=true;keepUi()}
    if(!live.avg&&Date.now()-live.buf[0][0]>=6e4){const v=live.buf.map(x=>x[1]);live.avg=Math.round(v.reduce((p,q)=>p+q,0)/v.length);tick()}pulseNow();return}
  if(s==='search'){live.avg=0;live.buf=[];if(tab!=='pulse'){N.live(false);return}}
  live.name=name;live.s=s==='stop'?'':s;if(!busy())keepPulse();if(tab==='pulse')pulsePage()};
self.ridgeDay=(a,mi)=>{nat.pulse=a;nat.pulseMi=mi;if(scrub!=null||sheet.open||$('intake').open)return;if(tab==='today')pulseTile();if(tab==='pulse')pulsePage();if(tab==='band')renderBand(cur)};

/* Band page: each step shows whether it is done, where the phone can tell */
function renderBand(c){
  const last=c.nights.filter(n=>n.auto==='watch').sort((a,b)=>b.wake-a.wake)[0],done=ui.band||{},mi=nat.mi;
  $('bandSay').textContent=last?`Last night received: ${new Date(last.wake).toLocaleDateString('en-US',{weekday:'long'})}, up at ${fmt(last.wake)}.`:nat.pulseMi?'Working. Your pulse is arriving, sleep comes after your first night.':nat.watchOn?'Connected. Waiting for your first night.':'Five steps, about three minutes.';
  const S=[
    ['Pair it in Mi Fitness','Open Mi Fitness, add your band and let it update.',mi&&!!(last||nat.pulseMi)||done[0],mi?'Open Mi Fitness':'Get Mi Fitness',()=>N?.openMi('app'),0],
    ['Share sleep and heart rate','In Mi Fitness: Profile, Third-party data, Health Connect, Connect. Allow sleep and heart rate.',!!(last||nat.pulseMi)||done[1],'Open Mi Fitness',()=>N?.openMi('app'),1],
    ['Let Ridgeline read it',nat.watchOn&&!nat.heartOn?'Sleep is on. Allow heart rate too, to see how it compares each night.':'Read only. It stays on this phone.',nat.watchOn&&nat.heartOn,'Allow access',()=>N?.watch(),null],
    ['Stop the phone from closing Mi Fitness','In its battery settings, choose Unrestricted. Without this, nights can arrive late or not at all.',done[3],'Open its settings',()=>N?.openMi('settings'),3],
    ['Turn on better sleep tracking','On the band: Sleep, swipe up, Sleep settings, Advanced monitoring. It uses more battery.',done[4],null,null,4]];
  $('bandSteps').replaceChildren(...S.map(([t,d,ok,b,f,i],k)=>{const li=el(`<li><span class="num ${ok?'yes':''}">${ok?'✓':k+1}</span><div><h3>${esc(t)}</h3><p class="soft">${esc(d)}</p><div class="chips"></div></div></li>`),ch=li.querySelector('.chips');
    if(!ok){if(b)ch.append(btn(b,f));if(i!=null)ch.append(btn('Done',()=>{ui.band={...done,[i]:true};keepUi();tick();render()}))}return li}));
}

function renderNights(c){
  const {s,D,now}=c,t0=M.dayKey(now),v=D.trail.filter(x=>x.got!=null),avg=v.length&&v.reduce((a,b)=>a+b.got,0)/v.length;
  $('avg').textContent=v.length?dur(avg)+' a night':'No nights yet';$('avgSay').textContent=v.length?(avg>=s.need-.25?'Right around your target.':`${dur(s.need-avg)} under your ${dur(s.need)} target.`)+' Tap a night to change it.':'Tap a day to add how you slept.';
  let h='';for(let k=0;k<(longList?14:7);k++){const key=M.addDays(t0,-k),n=c.nights.find(n=>M.dayKey(n.wake)===key),[y,m,d]=key.split('-').map(Number),lab=k?new Date(y,m-1,d).toLocaleDateString('en-US',{weekday:'short',day:'numeric'}):'Today';
    const base=M.at(M.addDays(key,-1),'20:00'),P=t=>M.clamp((t-base)/(16*H)*100,0,100);
    h+=`<button class="night" data-day="${key}"><span>${lab}</span><span class="track">${n?`<i class="${c.by[key]>=s.need-.5?'ok':''}" style="left:${P(n.bed)}%;width:${Math.max(2,P(n.wake)-P(n.bed))}%"></i>`:'<em>Add</em>'}</span><span>${n?dur(c.by[key]):''}</span></button>`}
  $('list').innerHTML=h;$('more').textContent=longList?'Show one week':'Show two weeks';
  const F=[],reg=M.regularity(c.nights,t0),rec=c.nights.filter(n=>now-n.wake<14*864e5);
  if(reg!=null)F.push([Math.round(reg)+'/100','Regular sleep times',reg>=81?'Steadier than most people in a large UK study':'Similar times each night would raise this']);
  const mids=w=>{const a=rec.filter(n=>(s.work?!s.work.includes(new Date(n.wake).getDay()):[0,6].includes(new Date(n.wake).getDay()))===w).map(n=>{const x=M.clock((n.bed+n.wake)/2);return x>14?x-24:x});return a.length>1?a.reduce((p,q)=>p+q,0)/a.length:null},we=mids(true),wd=mids(false);
  if(we!=null&&wd!=null&&Math.abs(we-wd)>=.25)F.push([dur(Math.abs(we-wd)),`Days off run ${we>wd?'later':'earlier'}`,Math.abs(we-wd)<1?'Close enough to keep Mondays easy':'Like changing time zones every week']);
  const short_=v.filter(x=>x.got<s.need-1).length;if(v.length>=3)F.push([`${short_} of ${v.length}`,'Short nights','More than an hour under your target']);
  const hs=c.nights.filter(n=>n.hr!=null&&now-n.wake<14*864e5).map(n=>n.hr);if(hs.length>=3)F.push([Math.round(M.median(hs))+' bpm','Usual sleeping heart rate',`Between ${Math.min(...hs)} and ${Math.max(...hs)} over two weeks`]);
  $('factBox').hidden=!F.length;$('facts').innerHTML=F.map(f=>row(...f)).join('');
}
function science(c){
  const T=M.needTest(c.nights),n=Math.min(7,T.nights),goal=T.ready?Math.round(T.need*4)/4:M.NEED,same=Math.abs(c.s.need-goal)<.01;
  $('sciNeed').textContent=dur(goal);$('sciFrom').textContent=T.ready?`Your own no-alarm nights averaged ${dur(T.avg)}. Blended with the research, your need is about ${dur(T.need)}, give or take ${dur(T.margin)}.`:'This is time asleep, averaged from three lab studies. One person can sit anywhere from about 7h 15m to 9h 15m.';
  $('testBar').style.width=n/7*100+'%';$('testSay').textContent=T.ready?'Test complete. More no-alarm nights in a row will sharpen it.':`${n} of 7 nights in a row so far.`;
  $('useNeed').hidden=same;$('useNeed').textContent='Use '+dur(goal)+' as my target';$('useNeed').dataset.v=goal;$('sciNow').textContent=same?'Your target is already set to this.':'Your target is '+dur(c.s.need)+' right now.';
}

/* Time control: big minus and plus, or tap the time for the phone's own clock */
function stepper(box,id,val,on,by=15){
  const w=document.createElement('div');w.innerHTML=`<button type="button" aria-label="${by} minutes earlier">−</button><input type="time" id="${id}" required><button type="button" aria-label="${by} minutes later">+</button>`;
  const[a,i,b]=w.children;i.value=val;const mv=d=>{const[p,q]=(i.value||'00:00').split(':').map(Number),t=(p*60+q+d+1440)%1440;i.value=two(Math.floor(t/60))+':'+two(t%60);tick();on?.(i.value)};
  a.onclick=()=>mv(-by);b.onclick=()=>mv(by);i.onchange=()=>i.value&&on?.(i.value);box.append(w);return i}
const stepBox=(label,id,val,on,by)=>{const d=document.createElement('div');d.className='step';const l=document.createElement('label');l.htmlFor=id;l.className='soft';l.textContent=label;d.append(l);stepper(d,id,val,on,by);return d};

/* Bottom sheet */
const sheet=$('sheet'),body=$('sheetBody');
const open=(...nodes)=>{body.replaceChildren(...nodes.flat());if(!sheet.open)sheet.showModal();sheet.scrollTop=0},close=()=>{if(sheet.open)sheet.close()};
sheet.onclick=e=>{if(e.target===sheet)close()};
const el=(h)=>{const t=document.createElement('template');t.innerHTML=h;return t.content.firstElementChild};
const btn=(t,f,c='')=>{const b=el(`<button type="button" class="${c}"></button>`);b.textContent=t;b.onclick=f;return b};
const head=t=>{const h=el('<h2 id="sheetTitle"></h2>');h.textContent=t;return h},para=t=>{const p=el('<p class="soft"></p>');p.textContent=t;return p};
const pair=(...b)=>{const d=el('<div class="pair"></div>');d.append(...b);return d};

function edit(kind,key,from){
  const s=settings(),id=kind==='nap'?'nap-'+Date.now():'n-'+key,old=items[id]?.k==='night'?items[id]:null,[y,m,d]=key.split('-').map(Number),nap=kind==='nap',onset=s.work?(s.work.includes(dow(key))?s.onW:s.onF):s.bed;
  let bed=from?hm(from):old?hm(old.bed):nap?hm(r5(Date.now()-20*MIN)):onset,wake=old?hm(old.wake):nap?hm(Date.now()):hm(Math.min(plannedWake(key,s),Date.now())),lat=old?old.lat:from?s.lat:0,natural=!!old?.natural;
  const sum=el('<p style="font-size:24px;font-weight:700"></p>'),err=el('<p class="err" role="alert"></p>');
  const calc=()=>{const w=M.at(key,wake);let b=M.at(key,bed);if(b>=w)b=M.at(M.addDays(key,-1),bed);const h=(w-b)/H-lat/60;return{b,w,h,bad:w>Date.now()+MIN?'That wake time is still in the future. Try an earlier one.':h<=0?'Those times leave no sleep. Check them once more.':h>(nap?6:16)?`That makes ${dur(h)}. Check that AM and PM are right.`:''}};
  const show=()=>{const r=calc();sum.textContent=r.bad?'':dur(r.h)+' asleep';err.textContent=r.bad;ok.disabled=!!r.bad;ok.style.opacity=r.bad?.45:1};
  const ok=btn('Save',()=>{const r=calc();if(r.bad)return;close();
    if(old&&(old.auto||old.via)&&lat===old.lat&&Math.abs(r.b-old.bed)<MIN&&Math.abs(r.w-old.wake)<MIN){const{auto,...v}=old;save(id,auto==='watch'?{...old,natural}:{...v,natural,via:auto||old.via},'Thanks, saved');return}
    save(id,{k:nap?'nap':'night',bed:r.b,wake:r.w,lat,...(nap?{}:{natural})},dur(r.h)+(nap?' nap saved':' of sleep saved'))},'go');
  const na=el('<button type="button" class="line" role="switch"><span>I woke up without an alarm</span><i class="sw"></i></button>');na.setAttribute('aria-checked',natural);na.onclick=()=>{natural=!natural;na.setAttribute('aria-checked',natural);tick()};
  const day=new Date(y,m-1,d).toLocaleDateString('en-US',{weekday:'long'}),L=[head(nap?'Add a nap':key===M.dayKey(Date.now())?'Last night':`Night before ${day} ${d}`),stepBox('Fell asleep','edBed',bed,v=>{lat=old&&v===hm(old.bed)?old.lat:0;bed=v;show()},5),stepBox('Woke up','edWake',wake,v=>{wake=v;show()},5),el('<p class="soft small">Tap a time to set it to the minute.</p>'),sum,err];
  if(!nap)L.push(na);
  const bn=!nap&&hidden(id);if(bn)L.push(btn(`Use my band: ${dur(M.slept(bn))}`,()=>{close();useBand(id)},'wide'));
  L.push(pair(old?btn('Delete',()=>{close();save(id,old.auto||old.via||nat.phoneOn||nat.watchOn?{k:'skip'}:null,'Night deleted')}):btn('Cancel',close),ok));if(old)L.push(btn('Cancel',close,'bare'));open(L);show()}

const EXPLAIN=c=>[head('Sleep debt: '+dur(c.D.hours)),para('The sleep you have missed over the last two weeks. Recent nights count most, and extra sleep pays it back.'),
  para(level(c.D.hours)==='Low'?'You are in good shape. Keep your times steady.':level(c.D.hours)==='Moderate'?'An earlier night or two brings it down.':'It is pulling your energy down. Small steps work: half an hour earlier each night.'),
  para(c.D.logged<5&&c.s.seed!=null?`This is still a first estimate from your check-up. It gets real as nights come in: ${c.D.logged} so far.`:`Based on ${c.D.logged} of the last 14 nights.`),btn('Plan tonight',()=>{close();go('tonight')},'go wide')];

/* The check-up: one question per screen, each with its reason, and an answer at the end */
let q=0,A;
const freshA=()=>{const s=settings();return{work:s.work||[1,2,3,4,5],onW:s.onW||'23:00',upW:s.upW||s.wakes[1],onF:s.onF||'00:00',upF:s.upF||s.wakes[6],alarm:!!s.alarm,lat:s.lat,caf:s.caf}};
const Q=[
  {t:'Which days do you have to get up for?',why:'Work, class or church. Your sleep is probably different on the others.',b:()=>{const w=el('<div id="week"></div>');w.append(...WEEK.map(d=>{const b=btn(DAYS[d].slice(0,2),()=>{A.work=A.work.includes(d)?A.work.filter(x=>x!==d):[...A.work,d];b.setAttribute('aria-pressed',A.work.includes(d));tick()});b.setAttribute('aria-label',DAYS[d]);b.setAttribute('aria-pressed',A.work.includes(d));return b}));return[w]}},
  {t:'On those days, when do you sleep?',why:'Think of the last few weeks, and when you really fall asleep.',on:()=>A.work.length>0,b:()=>[stepBox('Fall asleep around','qOnW',A.onW,v=>A.onW=v),stepBox('Wake up around','qUpW',A.upW,v=>A.upW=v)]},
  {t:'And on days off?',why:'This shows your natural body clock.',on:()=>A.work.length<7,b:()=>{const a=el('<button type="button" class="line" role="switch"><span>I use an alarm on days off too</span><i class="sw"></i></button>');a.setAttribute('aria-checked',A.alarm);a.onclick=()=>{A.alarm=!A.alarm;a.setAttribute('aria-checked',A.alarm);tick()};return[stepBox('Fall asleep around','qOnF',A.onF,v=>A.onF=v),stepBox('Wake up around','qUpF',A.upF,v=>A.upF=v),a]}},
  {t:'How long do you take to fall asleep?',why:'So your bedtime leaves room for it.',b:()=>pick([[5,'A few minutes'],[15,'About 15 minutes'],[30,'About 30 minutes'],[45,'45 minutes or more']],'lat')},
  {t:'What about caffeine?',why:'Stronger drinks need an earlier cutoff.',b:()=>pick([['none','I skip it'],['cup','Coffee, tea or soda'],['strong','Energy drinks or pre-workout']],'caf')},
];
function pick(o,k){const d=el('<div class="opts" role="radiogroup"></div>');d.append(...o.map(([v,t])=>{const b=btn(t,()=>{A[k]=v;tick();d.querySelectorAll('button').forEach(x=>x.setAttribute('aria-checked',x===b))},'opt');b.setAttribute('role','radio');b.setAttribute('aria-checked',A[k]===v);return b}));return[d]}
const list=()=>Q.filter(x=>!x.on||x.on());
function startCheckup(){A=freshA();q=0;if(!$('intake').open)$('intake').showModal();ask()}
function ask(){
  const L=list(),x=L[q],b=$('inBody'),f=$('inFoot');$('inBar').firstChild.style.width=(q+1)/(L.length+1)*100+'%';$('inBar').setAttribute('aria-valuenow',q+1);$('inBack').style.visibility=q?'visible':'hidden';$('inSkip').hidden=false;
  if(!x)return result();
  const h=el('<div><h1></h1><p class="why"></p></div>');h.firstChild.textContent=x.t;h.lastChild.textContent=x.why;b.replaceChildren(h,...x.b());b.scrollTop=0;f.replaceChildren(btn('Next',next,'go wide'))}
const next=()=>{q=Math.min(q+1,list().length);ask()};
function result(){
  const old=settings(),k=M.checkup(A),b=$('inBody');$('inBar').firstChild.style.width='100%';$('inSkip').hidden=true;
  const v={...old,...A,work:A.work.slice().sort(),bed:(()=>{const[p,r]=(A.work.length?A.onW:A.onF).split(':').map(Number),t=(p*60+r-A.lat+1440)%1440;return two(Math.floor(t/60))+':'+two(t%60)})(),wakes:DAYS.map((_,d)=>A.work.includes(d)?A.upW:A.upF),phase:k.phase,seed:k.seed};
  items.settings=v;keep();cur=work();
  const box=(big,t)=>`<div><b>${esc(big)}</b><span class="soft">${esc(t)}</span></div>`,miss=v.need-k.week;
  b.replaceChildren(el('<div><h1>Here is your sleep</h1></div>'),el(`<div class="result">${box(TYPE[k.type][0],TYPE[k.type][1]+(A.alarm?' A rough guess, since you use an alarm on days off.':''))}${box(dur(k.week)+' a night',miss>.25?`${dur(miss)} under the ${dur(v.need)} most young adults need. That adds up to about ${dur(k.seed)} of sleep debt.`:'That covers what most adults need. Nice.')}${box('Bed at '+fmt(cur.best),cur.best>cur.full+10*MIN?'Just 30 minutes earlier than usual. Small steps stick.':`For ${dur((cur.wakeNext-cur.best)/H-v.lat/60)} of sleep tonight.`)}</div>`));b.scrollTop=0;
  $('inFoot').replaceChildren(btn('See my day',()=>{$('intake').close();tab='today';render();remind();scrollTo(0,0)},'go wide'))}
$('inBack').onclick=()=>{q=Math.max(0,q-1);ask()};$('inSkip').onclick=()=>{ui.skipped=true;keepUi();$('intake').close();render()};$('intake').oncancel=e=>e.preventDefault();

/* Reminders for the next week, worked out here and set as phone alarms. Only a time and a kind are sent. */
function remind(){
  if(!N?.remind||!cur)return;const s=settings(),r=s.rem||{},out=[],now=Date.now();
  for(let k=1;k<=7;k++){const wk=plannedWake(M.addDays(cur.key,k),s),b=k===1?cur.best:bedFor(wk,cur.D.hours,s,cur.nights).best;
    if(r.wind&&b-H>now)out.push([b-H,'wind']);if(r.coffee&&CAF[s.caf]&&b-CAF[s.caf]*H-20*MIN>now)out.push([b-CAF[s.caf]*H-20*MIN,'coffee']);if(r.morning&&wk+30*MIN>now)out.push([wk+30*MIN,'morning'])}
  N.remind(JSON.stringify(out.map(([t,k])=>[Math.round(t),k])))}
const flip=k=>()=>{const r={...(settings().rem||{})};r[k]=!r[k];if(r[k]&&N&&!nat.notify){ui.want=k;keepUi();N.askNotify();return}setS({rem:r});tick();toast(r[k]?'Reminder on':'Reminder off')};

/* Buttons */
const go=t=>{if(t!=='pulse'){stopPulse();live.avg=0}tab=t;close();render();scrollTo(0,0)};
document.querySelector('nav').onclick=e=>{const b=e.target.closest('button');if(b){tick();go(b.dataset.tab)}};
$('card').onclick=e=>{const b=e.target.closest('button');if(!b)return;
  if(b.dataset.v){feel(+b.dataset.v);return}
  ({checkup:startCheckup,yes:()=>confirmNight(false),yesNat:()=>confirmNight(true),fix:()=>edit('night',M.dayKey(Date.now())),phone:()=>N.phone(true),mi:()=>N.openMi('app'),band:()=>go('band'),useBand:()=>useBand(tonightKey(cur)),keepMine:()=>{ui.mine=tonightKey(cur);keepUi();tick();render()},bandLater:()=>{ui.bandLater=Date.now();keepUi();render()},cancel:()=>save('live',null,'Sleep cancelled'),noTrack:()=>{ui.noTrack=true;keepUi();render()}})[b.dataset.do]?.()};
$('main').onclick=()=>{const now=Date.now(),l=items.live;
  if(!l){save('live',{k:'live',bed:now},'Good night. Tap again when you wake up.');return}
  const h=(now-l.bed)/H,key=M.dayKey(now),hr=new Date(l.bed).getHours(),ex=items['n-'+key];
  if(h<5/60){save('live',null,'Too short to count');return}
  if(h>16){put('live',null);edit('night',key,l.bed);return}
  const nap=(h<3&&hr>=9&&hr<20)||(ex?.k==='night'&&!ex.auto),id=nap?'nap-'+now:'n-'+key,lat=Math.round(nap?Math.min(10,h*15):Math.min(settings().lat,h*15));
  items[id]={k:nap?'nap':'night',bed:l.bed,wake:now,lat,...(nap?{}:{natural:false})};put('live',null);tick();
  toast(dur(h-lat/60)+(nap?' nap saved':'. Good morning!'),()=>{if(ex)items[id]=ex;else delete items[id];put('live',l)})};
const adder=(k,t,d,f)=>{const b=el(`<button type="button" class="line add"><span class="ic">${icon(k)}</span><span>${esc(t)}<small>${esc(d)}</small></span></button>`);b.onclick=()=>{close();f()};return b};
$('plus').onclick=()=>open(head('Add'),adder('moon',items[tonightKey(cur)]?.k==='night'?'Change last night':'Last night','When you slept',()=>edit('night',M.dayKey(Date.now()))),adder('nap','A nap','Short ones count too',()=>edit('nap',M.dayKey(Date.now()))),adder('bolt','How my energy feels','Helps the hill fit you',()=>open(head('How is your energy?'),faces())));
const faces=()=>{const d=el(`<div class="faces">${FACES}</div>`);d.onclick=e=>{const b=e.target.closest('button');if(b){close();feel(+b.dataset.v)}};return d};
function feel(v){const c=work(),t=Date.now();if(t<c.wake){toast('Check in once your day has started');return}save('c-'+t,{k:'check',t,v,wake:c.wake,slept:c.slept,debt:c.D.hours,mid:c.mid},'Got it, thanks')}
$('tNight').onclick=()=>cur.by[M.dayKey(Date.now())]!=null?detail(M.dayKey(Date.now())):edit('night',M.dayKey(Date.now()));
$('tDebt').onclick=()=>cur.D.logged||cur.s.seed!=null?open(EXPLAIN(cur)):go('nights');$('tBed').onclick=()=>go('tonight');$('tPulse').onclick=()=>go('pulse');$('puBack').onclick=()=>go('today');$('puAlt').onclick=()=>N?.openMi('app');
$('puGo').onclick=()=>{tick();if(busy()){stopPulse();pulsePage();return}if(live.s==='off'){N.bluetooth();return}live.avg=0;live.buf=[];live.s='search';pulseNow();N.live(true)};
$('allDay').onclick=()=>open(head('Your day'),el(`<ul class="tl">${steps(dayPlan(cur),Date.now())}</ul>`),btn('Close',close,'wide'));
const R=$('ridge'),seek=e=>{const b=R.getBoundingClientRect();scrub=cur.wake+M.clamp((e.clientX-b.left)/b.width,0,1)*24*H;place(scrub);say()};
const drop=()=>{if(scrub==null)return;scrub=null;if(!ui.scrubbed){ui.scrubbed=true;keepUi()}place(M.clamp(cur.now,cur.wake,cur.wake+24*H));say()};
R.onpointerdown=e=>{anim=null;R.setPointerCapture(e.pointerId);seek(e)};R.onpointermove=e=>{if(scrub!=null)seek(e)};R.onpointerup=R.onpointercancel=drop;
stepper(document.querySelector('[data-step=planWake]'),'planWake','06:30',v=>{planWake=v;render()});
$('plan').oninput=e=>{planOff=+e.target.value;render()};$('planReset').onclick=()=>{planOff=0;planWake=null;render()};
$('list').onclick=e=>{const b=e.target.closest('[data-day]');if(b)detail(b.dataset.day)};$('more').onclick=()=>{longList=!longList;render()};
$('retake').onclick=startCheckup;$('need').oninput=e=>$('needOut').textContent=dur(+e.target.value);$('need').onchange=e=>{const v=+e.target.value;e.target.blur();setS({need:v,src:'you'},'Target set to '+dur(v))};
$('ease').onclick=()=>{setS({ease:!settings().ease});tick()};
$('days').onclick=()=>{const w=settings().wakes.slice();open(head('Wake-up times'),...WEEK.map(d=>stepBox(DAYS[d],'w'+d,w[d],v=>w[d]=v)),pair(btn('Cancel',close),btn('Save',()=>{close();setS({wakes:w},'Wake-up times saved')},'go')))};
$('phoneSw').onclick=()=>N?.phone(!nat.phoneOn);$('watchBtn').onclick=()=>go('band');$('bandBack').onclick=()=>go('me');
$('remWind').onclick=$('remWind2').onclick=flip('wind');$('remCaf').onclick=flip('coffee');$('remMorn').onclick=flip('morning');
$('alarm').onclick=()=>{const d=new Date(cur.wakeNext);N?.alarm(d.getHours(),d.getMinutes())};
$('openSci').onclick=()=>go('science');$('sciBack').onclick=()=>go('me');$('useNeed').onclick=e=>setS({need:+e.target.dataset.v,src:'you'},'Target updated');
$('backup').onclick=async()=>{const t=JSON.stringify(items,null,1);if(N?.saveBackup){N.saveBackup(t);return}try{await navigator.clipboard.writeText(t);toast('Backup copied')}catch{toast('Copying was blocked here')}};
const bring=t=>{let n=0;try{const b=M.cleanBackup(JSON.parse(t));for(const id in b)if(id==='settings'?(!items.settings?.work||b[id].work):!items[id]||items[id].auto){items[id]=b[id];n++}}catch{}if(n){keep();render();remind()}toast(n?`Restored ${n} entries`:'No Ridgeline data found in that file')};
self.ridgeRestore=bring;self.ridgeSay=t=>toast(t);
$('restore').onclick=()=>{const ta=el('<textarea rows="4" id="paste" aria-label="Paste a backup" style="background:var(--ground);border:1px solid var(--line);border-radius:14px;padding:12px;width:100%"></textarea>');
  open(head('Restore a backup'),...(N?.openBackup?[btn('Choose a backup file',()=>{close();N.openBackup()},'go wide')]:[]),para('Or paste data copied from the web version:'),ta,btn('Add pasted data',()=>{const t=ta.value;close();bring(t)}))};
$('erase').onclick=()=>open(head('Erase everything?'),para('This deletes every night, nap and setting on this phone. It cannot be undone, so save a backup first if you might want them.'),pair(btn('Keep my data',close,'go'),btn('Erase it all',()=>{items={};ui={};keep();keepUi();close();remind();tab='today';render();startCheckup()})));

/* Called by the Android app */
self.ridgeSync=()=>{if(!N)return;try{nat=JSON.parse(N.read())}catch{return}
  const add=M.detected(nat.phone,nat.watch,items);if(Object.keys(add).length){Object.assign(items,add);keep()}
  if(ui.want){const k=ui.want;if(nat.notify){delete ui.want;keepUi();setS({rem:{...(settings().rem||{}),[k]:true}});toast('Reminder on')}}
  render();remind()};
self.ridgeDenied=()=>{if(ui.want){delete ui.want;keepUi();toast('Reminders need notifications allowed')}};
self.ridgeBack=()=>{if(sheet.open){close();return true}if($('intake').open){if(q>0){q--;ask();return true}return false}if(tab==='science'||tab==='band'){go('me');return true}if(tab!=='today'){go('today');return true}return false};

const ro=new ResizeObserver(()=>{if(tab==='today')draw();if(tab==='tonight')drawNext()});ro.observe($('ridge'));ro.observe($('next'));
setInterval(()=>{if(!document.hidden&&scrub==null&&!sheet.open){N?.pulse?.();render()}},60000);document.addEventListener('visibilitychange',()=>{if(!document.hidden){render();if(Date.now()-(self.hid||0)>10*MIN)walk()}else self.hid=Date.now()});
render();self.ridgeSync();walk();
if(!items.settings&&!ui.skipped)startCheckup();
}

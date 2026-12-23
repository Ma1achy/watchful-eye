// A worker of the sea: it owns some of the matches (each one Four's engine with two Rust bots, in WebAssembly), steps
// them in real time and posts their snapshots and lock events to the page. Built as its own file (dist/worker.js).
/* Every match keeps its own clock. The worker always steps whichever of its matches is furthest behind real time, one
   frame at a time (what's on screen first), and sends a match's state as soon as it has moved on. Nothing waits for a
   round over all the matches, so no match ever gets a burst of frames at once. When the machine can't keep up, a match
   far behind has its clock moved on (the frames are skipped, not played in a rush): the far sea runs a little slow,
   and what's on screen keeps its pace. */
import { openModule, EVLEN } from './module.js';
var X=null, E=null, LEN=0, M={}, ids=[], want={}, manual=false, busy=0, offFull=true, lastPost={}, given=null, restarts=0;
function tell(what){ postMessage({fault:what}); }
/* Nothing that goes wrong is passed over: the page's console gets the engine's own reason in full. A panic ends the module, and every
   match in it, so a new one is started and this worker's matches begin again in it, with the same players (three times, not for ever). */
function guard(f){ try{ f(); } catch(e){ if(!(e instanceof WebAssembly.RuntimeError)){ tell(String(e&&(e.stack||e.message)||e)); return; }
    var x=X; E=null; X=null; tell('the engine stopped: '+x.reason(e)+(restarts<3?' (its matches start again)':' (its matches stay stopped)')); if(restarts++<3) init(given); } }
function now(){ return performance.now(); }
function qual(m,full){ full=full===2?2:full?1:0; if(m.q!==full){ m.q=full; E.sea_quality(m.i,full); } }   // 2: the deep planner, for what's on screen
function post(list,done){ var out=[], tr=[];
  for(var k=0;k<list.length;k++){ var m=list[k], ev=null, s=null, nev=E.sea_drain(m.i);
    if(nev){ ev=new Int32Array(new Int32Array(E.memory.buffer,E.sea_events_ptr(),nev*EVLEN)); tr.push(ev.buffer); }
    s=new Int32Array(new Int32Array(E.memory.buffer,E.sea_snapshot(m.i),LEN)); tr.push(s.buffer);
    if(s[6]&&!m.faulted){ m.faulted=true; tell('match '+m.id+' stopped: '+X.fault(m.i)); }   /* an engine error stops that match alone */ out.push({id:m.id,g:m.d.g,s:s,ev:ev}); m.dirty=false; }
  postMessage({snaps:out,load:busy,full:offFull,done:!!done},tr); }
function heads(until,moved){ // head starts: the cheap search runs a new match on to mid-game; the ones on screen first, then the
  // nearest to done (so as many boards as possible are ready soonest)
  while(now()<until){ var h=null; for(var k=0;k<ids.length;k++){ var m=ids[k]; if(m.head>0&&(!h||(want[m.id]|0)>(want[h.id]|0)||((want[m.id]|0)===(want[h.id]|0)&&m.head<h.head))) h=m; }
    if(!h) return false; qual(h,0); var n=Math.min(30,h.head); E.sea_step(h.i,n); h.head-=n;
    if(h.head<=0){ E.sea_drain(h.i); h.base=now(); h.frame=0; h.dirty=true; moved[h.id]=h; } } return true; }
function slice(){ if(E) guard(sliceOn); }
function sliceOn(){ var t0=now(), stepped=0, moved={};
  heads(t0+(Object.keys(want).length?2:8),moved);   // a quarter of every slice, so new boards fill in even when the sea is busy (all of it before anything is on screen)
  while(now()-t0<8){ var best=null, bv=0, t=now();
    for(var k=0;k<ids.length;k++){ var m=ids[k]; if(m.head>0||m.paused) continue;
      var behind=(t-m.base)*0.06-m.frame, cap=want[m.id]?6:45;
      if(behind>cap){ m.base+=(behind-cap)/0.06; behind=cap; }   // too far behind: skip ahead, never rush
      var v=behind+(want[m.id]===2?3:want[m.id]?1.5:0); if(behind>=1&&v>bv){ bv=v; best=m; } }
    if(best){ qual(best,want[best.id]===2?2:(want[best.id]||offFull)?1:0); E.sea_step(best.i,1); best.frame++; best.dirty=true; moved[best.id]=best; stepped++; continue; }
    // nothing is due: the rest of the slice goes to head starts
    if(!heads(t0+8,moved)) break; }
  var work=now()-t0; busy=busy*.97+.03*Math.min(1,work/8);
  if(busy>.85) offFull=false; else if(busy<.5) offFull=true;
  // send what moved: what's on screen every slice, the rest at most twice a second
  var t1=now(), list=[]; for(var id in moved){ var mm=moved[id]; if(want[id]||t1-(lastPost[id]||0)>500){ list.push(mm); lastPost[id]=t1; } }
  if(list.length) post(list,false);
  // straight on while there's work (a message-channel turn: the add/want messages still get through between slices);
  // a short rest when everything is up to date
  if(work>=7.5) ch.port2.postMessage(0); else setTimeout(slice,4); }
var ch=new MessageChannel(); ch.port1.onmessage=function(){ if(!manual) slice(); };
// messages that come before the module is ready (matches are added as soon as the page has drawn its players) wait here
var pending=[];
self.onmessage=function(e){ var d=e.data; if(d.init){ given=d; init(d); return; } if(!E){ pending.push(d); return; } guard(function(){ handle(d); }); };
function init(d){ manual=!!d.manual; openModule(d).then(function(m){ X=m; E=m.E; LEN=m.len; postMessage({ready:true,len:LEN,books:m.books,setups:m.setups});
      var old=ids, q=pending; ids=[]; pending=[]; old.forEach(function(o){ guard(function(){ add(o.d,o); }); }); q.forEach(function(d){ if(E) guard(function(){ handle(d); }); else pending.push(d); }); if(!manual) slice(); },
    function(e){ postMessage({failed:String(e&&e.message||e)}); }); }
// a match from what the page asked for (`o`: the one it had before the module was started again)
function add(d,o){ var i=E.sea_add(d.a,d.b,d.seed); if(i<0) throw new Error('match '+d.id+' refused: '+X.why());
  var m={id:d.id,d:d,i:i,q:-1,frame:0,base:now(),head:o?0:d.head|0,paused:!!(o&&o.paused),dirty:true,pers:o?o.pers:{}}; M[d.id]=m; ids.push(m); for(var p in m.pers) persona(m,p,m.pers[p]); }
function persona(m,p,v){ m.pers[p]=v; new Float32Array(E.memory.buffer,E.sea_persona_ptr(),16).set(v); E.sea_persona(m.i,+p); }
function handle(d){
  if(d.tick!=null){ // the recorder's clock: every match exactly n frames on, head starts finished, then answer
    var list=[]; ids.forEach(function(m){ if(m.paused) return; if(m.head>0){ qual(m,0); E.sea_step(m.i,m.head); m.head=0; E.sea_drain(m.i); } qual(m,1); if(d.tick) E.sea_step(m.i,d.tick); m.frame+=d.tick; if(want[m.id]||m.frame%30<d.tick||m.dirty) list.push(m); });
    post(list,true); return; }
  if(d.add){ add(d); return; }
  if(d.replace){ var r=M[d.id]; if(E.sea_replace(r.i,d.a,d.b,d.seed)<0) throw new Error('match '+d.id+' refused: '+X.why()); r.d=d; r.q=-1; r.pers={}; r.faulted=false; r.paused=false; r.frame=0; r.base=now(); r.head=d.head|0; r.dirty=true; return; }
  if(d.want){ want={}; d.lo.forEach(function(id){ want[id]=1; }); d.want.forEach(function(id){ want[id]=2; }); return; }
  if(d.persona){ var pm=M[d.id]; if(pm) persona(pm,d.p,d.v); return; }
  if(d.pause){ var pz=M[d.id]; if(pz.paused&&!d.on) pz.base=now()-pz.frame/0.06; pz.paused=d.on; return; } }

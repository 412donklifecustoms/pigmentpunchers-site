'use strict';
(() => {
  const $ = selector => document.querySelector(selector);
  const all = selector => Array.from(document.querySelectorAll(selector));
  const stage = $('.story'), canvas = $('#sample'), box = $('.product');
  const pick = all('.swatches button'), lights = all('.lighting button');
  const names = ['Chameleon paint','Candy paint','Gloss wrap','Metallic wrap','Chrome wrap'];
  const modes = ['#492ac2','#c10b1e','#155a42','#692b94','#87929e'];
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  const clamp = n => Math.max(0,Math.min(1,n));
  const ease = n => (n=clamp(n),n*n*(3-2*n));
  let index=0, lamp=0, phase=0, spin=0, speed=0, active=true, raf=0, held=null;
  let px=0, py=0, goalX=0, goalY=0, mode=0, light=0, last=0, time=0, changed=true;
  let draw = null, paused=reduce.matches;
  function motionButton(){
    const label=paused?'Play rotation':'Pause rotation';
    $('#motion').setAttribute('aria-label',label);$('#motion').title=label;
    $('#symbol').setAttribute('d',paused?'M3 1l11 7-11 7z':'M3 2h3v12H3zm7 0h3v12h-3z');
  }
  $('#motion').onclick=()=>{paused=!paused;speed=0;motionButton();wake()};
  motionButton();
  function wake() {
    changed=true;
    if (!raf && active && !document.hidden) raf=requestAnimationFrame(frame);
  }
  function choose(i) {
    index=(i+pick.length)%pick.length;
    mode=index;
    pick.forEach((b,j)=>b.setAttribute('aria-pressed',j===index));
    const name=pick[index].title;
    $('#name').textContent=name;
    $('#lfinish').textContent=name;
    $('#kind').textContent=names[index];
    $('#num').textContent='0'+(index+1);
    canvas.setAttribute('aria-label',name+' on a grooved paint sample. Drag sideways or use the arrow keys to rotate.');
    $('.fallback').style.backgroundColor=modes[index];
    spin+=.31;
    wake();
  }
  $('#prev').onclick=()=>choose(index-1);
  $('#next').onclick=()=>choose(index+1);
  pick.forEach((b,i)=>b.onclick=()=>choose(i));
  lights.forEach((b,i)=>b.onclick=()=>{
    lamp=i;lights.forEach((l,j)=>l.setAttribute('aria-pressed',i===j));wake();
  });
  const chapters=all('.chapters button');
  chapters.forEach(btn=>btn.onclick=()=>{
    chapters.forEach(b=>b.setAttribute('aria-pressed',b===btn));
    const shot=$('#screen');
    shot.alt=btn.dataset.alt;
    shot.src=btn.dataset.src+'.jpg';
    if(!reduce.matches && shot.animate)shot.animate([{opacity:.55,transform:'scale(1.025)'},{opacity:1,transform:'scale(1)'}],{duration:330});
  });
  function scrub(){
    const rect=stage.getBoundingClientRect();
    const t=clamp(-rect.top/Math.max(1,rect.height-$('.stage').offsetHeight));
    phase=ease((t-.05)/.85);
    const show=ease((t-.44)/.44);
    stage.style.setProperty('--k',phase);
    stage.style.setProperty('--y',show);
    $('.controls').inert=phase>.36;
    $('.lightcopy').inert=show<.05;
    $('.controls').style.visibility=phase>.38?'hidden':'visible';
    $('.lightcopy').style.visibility=show===0?'hidden':'visible';
    active=rect.bottom>0 && !document.hidden;
    wake();
  }
  window.addEventListener('scroll',scrub,{passive:true});
  window.addEventListener('resize',scrub);
  window.addEventListener('pageshow',scrub);
  document.addEventListener('visibilitychange',scrub);
  reduce.addEventListener('change',()=>{paused=reduce.matches;motionButton();wake()});
  canvas.addEventListener('pointerdown',e=>{
    if(held || !e.isPrimary || e.button!==0)return;
    held={id:e.pointerId,x:e.clientX};
    canvas.setPointerCapture(e.pointerId);
    speed=0;
  });
  window.addEventListener('pointermove',e=>{
    if(held && e.pointerId===held.id){
      const dx=e.clientX-held.x;
      speed=Math.min(.14,Math.max(-.14,dx*.012));
      spin+=dx*.013;held.x=e.clientX;
    } else if(!reduce.matches && e.pointerType==='mouse'){
      goalX=e.clientX/innerWidth-.5;goalY=e.clientY/innerHeight-.5;
    }
    wake();
  },{passive:true});
  canvas.addEventListener('lostpointercapture',()=>{held=null;wake()});
  canvas.addEventListener('keydown',e=>{
    if(['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();spin+=e.key==='ArrowRight'?.46:-.46;wake()}
  });
  // A continuous helical groove, sampled over the polar angle and azimuth.
  // Store its analytic normal and the original surface location for the flakes.
  function mesh(){
    const n=336,m=176, data=new Float32Array((n+1)*(m+1)*6);
    const triangles=new Uint16Array(n*m*6);
    let d=0,q=0;
    const band=t=>ease((t-.62)/.24)*ease((2.44-t)/.24);
    for(let i=0;i<=n;i++){
      const t=i*Math.PI/n, st=Math.sin(t), ct=Math.cos(t), b=band(t);
      const db=(band(t+.001)-band(t-.001))*500;
      for(let j=0;j<=m;j++){
        const a=j/m*Math.PI*2,ca=Math.cos(a),sa=Math.sin(a);
        const w=t/.36-j/m, s=(w-Math.round(w))*.36, k=.0236*Math.exp(-s*s/(.034*.034));
        const r=1-k*b, dr=2*s*k*b/(.034*.034);
        const dt=(dr-k*db)/r, da=-.36*dr/(2*Math.PI*r*Math.max(st,.001));
        data[d++]=r*st*ca;data[d++]=r*ct;data[d++]=r*st*sa;
        data[d++]=st*ca-dt*ct*ca+da*sa;
        data[d++]=ct+dt*st;
        data[d++]=st*sa-dt*ct*sa-da*ca;
        if(i<n && j<m){
          const v=i*(m+1)+j,u=v+m+1;
          triangles[q++]=v;triangles[q++]=u;triangles[q++]=v+1;
          triangles[q++]=u;triangles[q++]=u+1;triangles[q++]=v+1;
        }
      }
    }
    return {data,triangles};
  }
  const vs = `attribute vec3 p,n;
  uniform vec3 angles;
  varying vec3 vN,vP,seed;
  mat2 rot(float a){return mat2(cos(a),sin(a),-sin(a),cos(a));}
  vec3 turn(vec3 a){
    a.xz=rot(angles.x)*a.xz;
    a.yz=rot(angles.y)*a.yz;
    a.xy=rot(angles.z)*a.xy;
    return a;
  }
  void main(){
    vP=turn(p);vN=turn(n);seed=p;
    gl_Position=vec4(.987*vP.xy,-vP.z*.5,1.);
  }`;
  const fs=`precision highp float;
  varying vec3 vN,vP,seed;
  uniform float finish,light,move;
  float grain(vec3 p){
    p=fract(p*vec3(.1031,.1030,.0973));p+=dot(p,p.yxz+33.33);
    return fract((p.x+p.y)*p.z);
  }
  float box(vec3 dir,vec3 axis,vec3 up,vec2 wh,float blur){
    axis=normalize(axis);
    vec3 side=normalize(cross(axis,up));
    vec2 pt=vec2(dot(dir,side),dot(dir,cross(side,axis)))/max(.001,dot(axis,dir));
    vec2 edge=abs(pt)-wh;
    return 1.-smoothstep(-blur,blur,length(max(edge,0.)) + min(max(edge.x,edge.y),0.));
  }
  vec3 travel(float t){
    vec3 c=mix(vec3(.002,.078,.090),vec3(.009,.85,.69),smoothstep(.0,.26,t));
    c=mix(c,vec3(.035,.33,1.),smoothstep(.22,.48,t));
    c=mix(c,vec3(.32,.026,.93),smoothstep(.43,.60,t));
    c=mix(c,vec3(.98,.045,.51),smoothstep(.55,.78,t));
    return mix(c,vec3(1.,.55,.13),smoothstep(.76,.96,t));
  }
  void main(){
    vec3 N=normalize(vN);
    float f=1.-clamp(N.z,0.,1.);
    vec3 R=reflect(vec3(0.,0.,-1.),N);
    float day=1.-smoothstep(0.,1.,abs(light-1.)), night=smoothstep(1.,2.,light);
    float theta=move+.48*day-1.23*night;
    R.xz=mat2(cos(theta),sin(theta),-sin(theta),cos(theta))*R.xz;
    float fleck=grain(floor(seed*485.));
    float u=clamp(.46+.27*N.y-.25*N.x+.28*f+.12*sin(move*2.)+.09*R.y,0.,1.);
    float shade=.48+.52*dot(N,normalize(vec3(-.52,.92,.48)));
    float flecks=(fleck-.5)*.075+.27*pow(fleck,23.);
    float soft=box(R,vec3(-.26,.99,.26),vec3(.33,1.,0.),vec2(1.27,.29),.34);
    float top=box(R,vec3(-.26,.99,.26),vec3(.33,1.,0.),vec2(1.32,.15),.036);
    float rim=box(R,vec3(.71,.79,-.45),vec3(-.44,1.,0.),vec2(1.04,.093),.033);
    float left=box(R,vec3(-.84,.17,-.45),vec3(-.32,1.,0.),vec2(.085,.82),.042);
    float streak=box(R,vec3(.98,.05,.45),vec3(.21,1.,0.),vec2(.145,.65),.152);
    float pin=pow(max(0.,dot(R,normalize(vec3(-.32,.52,.78)))),90.);
    float floorLight=exp(-pow(abs(R.y+.52)*4.,2.));
    float edge=pow(f,3.);
    vec3 env=vec3(.045,.05,.065)+.55*smoothstep(.18,.96,R.y)+.17*floorLight;
    env+=vec3(.28,.33,.42)*smoothstep(-.2,.22,-R.y)*smoothstep(.0,.85,-R.z);
    env+=vec3(.56,.61,.68)*(streak*.5+rim*.33+soft*.8+left*.4);
    float intensity=(.18+.92*shade+.28*R.y)*(.95+.14*day-.29*night);
    vec3 base=travel(u)*max(.11,intensity)+vec3(.009,.006,.048);
    if(finish>.5)base=mix(base,vec3(.92,.011,.027)*pow(max(.07,intensity),1.58)+vec3(.052,.002,.016),smoothstep(.5,1.,finish));
    if(finish>1.)base=mix(base,vec3(.046,.405,.287)*max(.044,intensity*intensity)+vec3(.006,.02,.029),smoothstep(1.,2.,finish));
    if(finish>2.)base=mix(base,vec3(.47,.18,.68)*max(.09,intensity)+vec3(.03,.006,.044),smoothstep(2.,3.,finish));
    float chrome=smoothstep(3.,4.,finish);
    float fine=1.-.85*smoothstep(.0,.9,finish)+.92*smoothstep(2.,3.,finish);
    vec3 rgb=mix(base+(base*.80+.25)*flecks*fine*(.48+shade),env,chrome);
    rgb+=vec3(.35,.55,.86)*edge*.58;
    rgb+=vec3(.55,.62,.89)*floorLight*(.028+.095*f);
    rgb*=1.-.54*clamp((1.-length(vP))*35.,0.,1.);
    float direct=soft*.33+top*.66+left*.69+rim*.63+streak*.36;
    vec3 highlights=mix(vec3(1.,.985,1.),vec3(.80,.87,1.),night)*direct;
    highlights+=vec3(1.,.94,.76)*pin*(day*2.65+.12);
    highlights+=night*(vec3(.94,.065,.43)*soft*.65+vec3(.08,.48,1.)*(rim+streak));
    highlights+=.22*vec3(1.)*edge;
    rgb+=highlights*(1.-clamp(rgb,0.,1.)*.68);
    gl_FragColor=vec4(clamp(rgb,0.,1.),1.);
  }`;
  function renderer(){
    const gl=canvas.getContext('webgl',{alpha:true,premultipliedAlpha:true,antialias:true,powerPreference:'low-power'});
    if(!gl)return null;
    const pg=gl.createProgram();
    for(const [type,src] of [[gl.VERTEX_SHADER,vs],[gl.FRAGMENT_SHADER,fs]]){
      const s=gl.createShader(type);gl.shaderSource(s,src);gl.compileShader(s);
      if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw new Error(gl.getShaderInfoLog(s));
      gl.attachShader(pg,s);gl.deleteShader(s);
    }
    gl.linkProgram(pg);
    if(!gl.getProgramParameter(pg,gl.LINK_STATUS))throw new Error(gl.getProgramInfoLog(pg));
    gl.useProgram(pg);gl.enable(gl.DEPTH_TEST);
    const {data,triangles}=mesh();
    gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());gl.bufferData(gl.ARRAY_BUFFER,data,gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,gl.createBuffer());gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,triangles,gl.STATIC_DRAW);
    ['p','n'].forEach((name,i)=>{
      const a=gl.getAttribLocation(pg,name);gl.enableVertexAttribArray(a);
      gl.vertexAttribPointer(a,3,gl.FLOAT,false,24,i*12);
    });
    const [angle,coat,env,offset]=['angles','finish','light','move'].map(x=>gl.getUniformLocation(pg,x));
    return (rot,tilt,roll,shift)=>{
      gl.viewport(0,0,canvas.width,canvas.height);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.uniform3f(angle,rot,tilt,roll);gl.uniform1f(coat,mode);gl.uniform1f(env,light);gl.uniform1f(offset,shift);
      gl.drawElements(gl.TRIANGLES,triangles.length,gl.UNSIGNED_SHORT,0);
    };
  }
  function connect(){
    try{draw=renderer()}catch(e){console.warn('Finish preview unavailable',e.message);draw=null}
    box.classList.toggle('ready',!!draw);wake();
  }
  canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();draw=null;box.classList.remove('ready');wake()});
  canvas.addEventListener('webglcontextrestored',connect);
  const size=()=>{
    const edge=Math.max(240,Math.min(1450,Math.round(canvas.clientWidth*Math.min(2.5,window.devicePixelRatio*1.4))));
    if(canvas.width!==edge)canvas.width=canvas.height=edge;
    wake();
  };
  function frame(now){
    raf=0;
    if(!active || document.hidden)return;
    const dt=Math.min(50,now-last||16);
    if(!changed && dt<32){raf=requestAnimationFrame(frame);return}
    last=now;
    const amt=reduce.matches?1:1-Math.exp(-dt*.012);
    px+=(goalX-px)*amt;py+=(goalY-py)*amt;
    mode+=(index-mode)*amt;light+=(lamp*phase-light)*amt;
    if(!held && !paused){
      spin+=speed*dt*.06;speed*=Math.pow(.89,dt*.06);
      time+=dt*.00028;
    }
    let rot=time+spin+px*.82+phase*5.1;
    let tilt=.47+py*.59+.18*Math.sin(rot*.7)+phase*.34;
    let roll=.62+Math.sin(rot*.72)*.19+phase*1.7+px*.32;
    let shift=.28*Math.sin(rot*.88)+px*.64+phase*.25;
    stage.style.setProperty('--turn',(rot*10)+'deg');
    if(draw)draw(rot,tilt,roll,shift);
    else {
      const fb=$('.fallback');
      fb.style.backgroundImage=index===0?'':('radial-gradient(ellipse at 40% 15%,#fff,transparent 18%),radial-gradient(ellipse at 36% 20%,#ffffff56,transparent 27%,#0001 53%,#000a 73%,#fff6)');
      fb.style.transform='rotate('+rot*.5+'rad)';
      fb.style.filter='brightness('+(1+Math.sin(light*2)*.34)+')';
    }
    changed=false;
    if(!held && (!paused || Math.abs(lamp*phase-light)>.002 || Math.abs(px-goalX)+Math.abs(py-goalY)>.002))raf=requestAnimationFrame(frame);
  }
  new ResizeObserver(size).observe(canvas);
  size();scrub();connect();
})();

/* 聽一首歌，排出整套 cue。
   analyzeSong 找節拍、段落、強弱；planSong 把段落變成燈光畫面。
   同一個檔案在網頁裡當函式庫，在 Worker 裡負責計算，不會卡住 3D 畫面。 */
const EN=1024,EH=256,EB=26;
/* 耳朵：一小段一小段收聲音，只留下頻段、和聲、音量的數字，聲音用完就丟。
   等麥克風時，聽到比現場安靜時大聲很多才開始算，那一刻就是歌的第0秒 */
function makeEar(sr,wait){const N=EN,H=EH,NB=EB,half=sr>30000;if(half)sr/=2;
 // 頻譜：每次把兩格塞進同一個複數 FFT，省一半時間
 const win=Float32Array.from({length:N},(_,i)=>.5-.5*Math.cos(2*Math.PI*i/N)),cs=new Float32Array(N/2),sn=new Float32Array(N/2),rev=new Uint16Array(N);
 for(let i=0;i<N/2;i++){cs[i]=Math.cos(2*Math.PI*i/N);sn[i]=-Math.sin(2*Math.PI*i/N)}for(let i=0;i<N;i++)rev[i]=rev[i>>1]>>1|(i&1?N/2:0);
 const re=new Float32Array(N),im=new Float32Array(N),bin=new Int8Array(N/2).fill(-1),pc=new Int8Array(N/2).fill(-1);
 for(let k=2;k<N/2;k++){const f=k*sr/N;if(f<10500)bin[k]=Math.min(NB-1,Math.floor(NB*Math.log(f/40)/Math.log(10500/40)));if(f>250&&f<4000)pc[k]=((Math.round(12*Math.log2(f/440))%12)+12)%12}
 let cap=8192,E=new Float32Array(cap*NB),CH=new Float32Array(cap*12),rms=new Float32Array(cap),n=0,odd=null;
 const grow=()=>{const g=(a,k)=>{const b=new Float32Array(cap*2*k);b.set(a);return b};E=g(E,NB);CH=g(CH,12);rms=g(rms,1);cap*=2};
 const put=(t,k,p)=>{if(bin[k]>=0)E[t*NB+bin[k]]+=p;if(pc[k]>=0)CH[t*12+pc[k]]+=Math.sqrt(p);rms[t]+=p};
 const buf=new Float32Array(N+H),fps=sr/H;let fill=0,on=!wait,lv=[],secs=[],floor=-200,hits=0,quiet=0,level=-200,soft=0,zero=0;
 function pair(){for(let i=0;i<N;i++){const j=rev[i];re[j]=buf[i]*win[i];im[j]=buf[i+H]*win[i]}
  for(let s=2;s<=N;s*=2){const h=s/2,q=N/s;for(let i=0;i<N;i+=s)for(let j=0;j<h;j++){const u=i+j,v=u+h,c=cs[j*q],d=sn[j*q],r=re[v]*c-im[v]*d,m=re[v]*d+im[v]*c;re[v]=re[u]-r;im[v]=im[u]-m;re[u]+=r;im[u]+=m}}
  if(n+2>cap)grow();const t=n;for(let k=2;k<N/2;k++){const j=N-k,ar=re[k]+re[j],ai=im[k]-im[j],br=im[k]+im[j],bi=re[j]-re[k];put(t,k,ar*ar+ai*ai);put(t+1,k,br*br+bi*bi)}n+=2;
  if(!wait)return;level=10*Math.log10((rms[t]+rms[t+1])/2+1e-12);
  // 底噪會跳動，取平滑後的音量，短暫雜音只扣一點，不整個重算
  soft=on?soft+(level-soft)*.1:level;if(on){quiet=soft<floor+8?quiet+2:Math.max(0,quiet-8);return}
  // 還沒開始：量現場底噪（最近8秒裡最安靜的半秒），一直保留最後幾格，才不會切掉第一下
  // 麥克風剛打開常有一小段完全沒訊號，不能當成底噪，否則一有雜音就以為歌開始了
  if(level<-100&&(zero+=2)<2*fps){n=0;hits=0;return}
  lv.push(level);if(lv.length>=fps/4){secs.push(lv.reduce((a,v)=>a+v)/lv.length);lv=[];if(secs.length>16)secs.shift();if(secs.length>1)floor=Math.max(-30,Math.min(...secs.slice(0,-1)))}
  hits=floor>-200&&level>floor+12?hits+1:Math.max(0,hits-2);const keep=hits>=12?24:0;
  if(keep){on=true}else if(n<64)return;const k=keep||32,a=n-k;E.copyWithin(0,a*NB,n*NB);CH.copyWithin(0,a*12,n*12);rms.copyWithin(0,a,n);E.fill(0,k*NB,n*NB);CH.fill(0,k*12,n*12);rms.fill(0,k,n);n=k}
 return{push(x){let i=0;const o=on;if(half&&odd!=null&&x.length){feed((odd+x[0])/2);odd=null;i=1}if(half){for(;i+1<x.length;i+=2)feed((x[i]+x[i+1])/2);if(i<x.length)odd=x[i]}else for(;i<x.length;i++)feed(x[i]);return on&&!o},
  get on(){return on},get sec(){return on?n/fps:0},get quiet(){return quiet/fps},get level(){return level-floor},ready:()=>floor>-200,start(){on=true;if(floor==-200)floor=-30},
  get:cut=>{const m=Math.max(0,n-Math.round((cut||0)*fps));return{E:E.slice(0,m*NB),CH:CH.slice(0,m*12),rms:rms.slice(0,m),n:m,sr}}};
 function feed(v){buf[fill++]=v;if(fill==N+H){pair();buf.copyWithin(0,2*H);fill=N-H}}}
function analyzeSong(x,sr){const e=makeEar(sr);e.push(x);return analyzeEar(e.get())}
function analyzeEar({E,CH,rms,n,sr}){
 const N=EN,H=EH,NB=EB,fps=sr/H,dur=((n-1)*H+N)/sr;if(n<fps*8)return null;
 let tot=0;for(const v of E)tot+=v;if(!(tot>1e-6*n))return null;const g=2000/(tot/E.length);for(let i=0;i<E.length;i++)E[i]=Math.log1p(E[i]*g);
 // 起音強度
 const flux=new Float32Array(n),low=new Float32Array(n);for(let t=2;t<n;t++){let s=0,l=0;for(let b=0;b<NB;b++){const d=E[t*NB+b]-E[(t-2)*NB+b];if(d>0){s+=d;if(b<8)l+=d}}flux[t]=s;low[t]=l}
 const cum=new Float64Array(n+1);for(let t=0;t<n;t++)cum[t+1]=cum[t]+flux[t];const o=new Float32Array(n),w=Math.round(fps*.4);let sd=0;
 for(let t=0;t<n;t++){const a=Math.max(0,t-w),b=Math.min(n,t+w+1);o[t]=Math.max(0,flux[t]-(cum[b]-cum[a])/(b-a));sd+=o[t]**2}sd=Math.sqrt(sd/n)||1;for(let t=0;t<n;t++)o[t]/=sd;
 // 速度：自相關，偏好 120 上下
 const ml=Math.ceil(fps*6.2),ac=new Float32Array(ml+2);for(let l=1;l<ml+2&&l<n;l++){let s=0;for(let t=l;t<n;t++)s+=o[t]*o[t-l];ac[l]=s/(n-l)}
 const at=l=>{const i=Math.floor(l);return i+1<ac.length?Math.max(ac[i],ac[i+1],ac[i-1]||0):0};let P=0,best=-1;
 for(let l=Math.floor(fps*60/210);l<=fps*60/50;l++){const s=(at(l)+.5*at(2*l)+.35*at(4*l))*Math.exp(-.5*(Math.log2(fps*60/l/118)/.75)**2);if(s>best){best=s;P=l}}
 let mp=4*P,mv=-1;for(let l=Math.round(4*P-2);l<=4*P+2;l++)if(ac[l]>mv){mv=ac[l];mp=l}const per=mp/4;
 // 逐拍追蹤（動態規劃），現場演奏忽快忽慢也跟得上
 const C=new Float32Array(n),from=new Int32Array(n).fill(-1),lo=Math.round(per/2),hi=Math.round(per*2),pen=Float32Array.from({length:hi+1},(_,d)=>d<lo?0:100*Math.log(d/per)**2);
 for(let t=0;t<n;t++){let m=-1e9,k=-1;for(let d=lo;d<=hi&&d<=t;d++){const v=C[t-d]-pen[d];if(v>m){m=v;k=t-d}}C[t]=o[t]+(k<0?0:Math.max(0,m));from[t]=k>=0&&m>0?k:-1}
 let e=n-1;for(let t=Math.max(0,n-Math.round(per));t<n;t++)if(C[t]>C[e])e=t;const bf=[];for(;e>=0;e=from[e])bf.unshift(e);
 while(bf[0]>per*.8)bf.unshift(bf[0]-per);while(bf.at(-1)<n-1-per*.8)bf.push(bf.at(-1)+per);if(bf.length<24)return null;
 const time=f=>(f*H+N*.5)/sr,beats=bf.map(f=>Math.max(0,time(f))),nb=bf.length-1;
 const pct=(a,p)=>[...a].sort((x,y)=>x-y)[Math.floor(p*(a.length-1))];
 // 每一拍的特徵：頻段、和聲、音量
 const DM=NB+12,F=[],dB=[],on=[],lw=[];
 for(let i=0;i<nb;i++){const a=Math.max(0,Math.round(bf[i])),b=Math.max(a+1,Math.min(n,Math.round(bf[i+1]))),v=new Float64Array(DM);let r=0,s=0,l=0;for(let t=a;t<b;t++){for(let k=0;k<NB;k++)v[k]+=E[t*NB+k]/(b-a);for(let k=0;k<12;k++)v[NB+k]+=CH[t*12+k];r+=rms[t]/(b-a);s+=flux[t]/(b-a)}
  for(let t=Math.max(0,a-3);t<Math.min(n,a+4);t++)l=Math.max(l,low[t]);let c=0;for(let k=0;k<12;k++)c+=v[NB+k]**2;c=Math.sqrt(c)||1;for(let k=0;k<12;k++)v[NB+k]/=c;F.push(v);dB.push(10*Math.log10(r+1e-9));on.push(s);lw.push(l)}
 // 小節：先看三拍還是四拍，再找第一拍
 const M=at(3*per)>1.12*at(4*per)&&at(3*per)>1.12*at(2*per)?3:4,sc=[];
 const jump=i=>{let s=0;if(i<2||i>nb-2)return 0;for(let k=0;k<12;k++)s+=(F[i][NB+k]+F[i+1][NB+k]-F[i-1][NB+k]-F[i-2][NB+k])**2;return s};
 for(let p=0;p<M;p++){let a=0,b=0,c=0;for(let i=p;i<nb;i+=M){a+=jump(i);b+=lw[i];c++}sc.push([a/c,b/c])}const mean=k=>sc.reduce((a,s)=>a+s[k],0)/M||1;let ph=0;sc.forEach((s,p)=>{s.v=s[0]/mean(0)+s[1]/mean(1);if(s.v>sc[ph].v)ph=p});
 // 歌尾的靜音不算一段
 const quiet=pct(dB,.6);let end=nb;while(end>1&&dB[end-1]<quiet-22)end--;
 const bars=[];for(let i=ph;i+M<=end+1&&i+M<=nb;i+=M)bars.push(i);const nr=bars.length;if(nr<6)return null;
 // 段落：讓每段內部盡量一致，長度偏好 4、8、16 小節
 const X=bars.map(b=>{const v=new Float64Array(DM+1);for(let j=0;j<M;j++){for(let k=0;k<DM;k++)v[k]+=F[b+j][k]/M;v[DM]+=dB[b+j]/M}return v});
 for(let k=0;k<=DM;k++){let m=0,s=0;for(const v of X)m+=v[k]/nr;for(const v of X)s+=(v[k]-m)**2/nr;s=Math.sqrt(s)||1;const wt=k==DM?2:k<NB?1:.8;for(const v of X)v[k]=(v[k]-m)/s*wt}
 const S1=[new Float64Array(DM+1)],S2=[0];X.forEach((v,i)=>{const s=S1[i].slice();let q=0;for(let k=0;k<=DM;k++){s[k]+=v[k];q+=v[k]**2}S1.push(s);S2.push(S2[i]+q)});
 const sse=(a,b)=>{let q=0;for(let k=0;k<=DM;k++)q+=(S1[b][k]-S1[a][k])**2;return S2[b]-S2[a]-q/(b-a)};
 let nz=0;for(let i=1;i<nr;i++)for(let k=0;k<=DM;k++)nz+=(X[i][k]-X[i-1][k])**2/2/(nr-1);const lam=2.2*nz+.012*S2[nr],lenP=l=>l%8==0?0:l%4==0?.12:l%2==0?.45:.8;
 const Q=[0],bk=[0];for(let b=1;b<=nr;b++){Q[b]=1e18;for(let a=Math.max(0,b-32);a<b;a++){const l=b-a,edge=a==0||b==nr,v=Q[a]+sse(a,b)+lam*(1+(edge?.3*lenP(l):lenP(l))+(l<4&&!edge?1.5:0));if(v<Q[b]){Q[b]=v;bk[b]=a}}}
 const cut=[];for(let b=nr;b>0;b=bk[b])cut.unshift([bk[b],b]);
 // 每段有多強：音量為主，加上起音密度
 const od=pct(on,.5)||1,pw=i=>dB[i]+4*Math.min(2,on[i]/od),bp=bars.map(b=>{let s=0;for(let j=0;j<M;j++)s+=pw(b+j)/M;return s});
 const seg=cut.map(([a,b])=>({a,b,e:bp.slice(a,b).reduce((s,v)=>s+v,0)/(b-a),c:S1[b].map((v,k)=>(v-S1[a][k])/(b-a))}));
 // 聽起來一樣的段落共用同一個強度，兩次副歌才不會一強一弱
 const dist=(p,q)=>p.c.reduce((s,v,k)=>s+(v-q.c[k])**2,0);seg.forEach((s,i)=>{const m=seg.slice(0,i).filter(q=>dist(s,q)<.9*nz&&Math.abs(s.e-q.e)<3).sort((p,q)=>dist(s,p)-dist(s,q))[0];s.g=m?m.g:i});
 for(const s of seg){const m=seg.filter(q=>q.g==s.g),l=m.reduce((a,q)=>a+q.b-q.a,0);s.m=m.reduce((a,q)=>a+q.e*(q.b-q.a),0)/l}
 const hiE=Math.max(...seg.filter(s=>s.b-s.a>=4||seg.length<4).map(s=>s.m)),loE=Math.min(pct(bp,.08),hiE-3);
 const T=i=>beats[Math.min(i,nb)];
 // 換段的那一拍再對準一次：前後四拍差最多的地方
 const F2=k=>{const m=new Float64Array(DM);for(let j=k;j<k+4;j++)for(let q=0;q<DM;q++)m[q]+=F[j][q]/4;return m},edge=k=>{if(k<4||k+4>nb)return 0;const p=F2(k-4),q=F2(k);let s=0;for(let j=0;j<NB;j++)s+=(p[j]-q[j])**2;return s};
 const st=seg.map((s,i)=>{const b=bars[s.a];if(!i)return b;let k=b,m=edge(b)*1.15;for(const d of[-1,1,-2,2]){const v=edge(b+d);if(v>m){m=v;k=b+d}}return k});
 return{dur,bpm:60*(beats.length-1)/(beats.at(-1)-beats[0]),meter:M,beats,ph,end:T(end),
  seg:seg.map((s,i)=>{const a=st[i],b=i<seg.length-1?st[i+1]:end;let gap=0;/* 進下一段前有沒有突然收掉 */for(let j=1;j<=2&&b-j>a;j++)if(dB[b-j]<quiet-9&&dB[b-j]<dB[b-3]-7)gap=j;else break;
   return{t:i?T(a):0,i:a,j:b,n:s.b-s.a,r:Math.max(0,Math.min(1,(s.m-loE)/(hiE-loE))),gap,g:s.g}})}}

/* 色系：[主色,對比色,深色,暖色] */
const AUTO_PAL={neon:['霓虹青粉',['#38d6ff','#ff4fa8','#7a3cff','#ffb45c']],warm:['暖橘紅',['#ff9a2e','#ff3b2f','#8a1f3d','#ffd08a']],cool:['冷藍紫',['#3f7dff','#38d6ff','#5a2be0','#cfe4ff']],rock:['紅白搖滾',['#ff2a20','#ffffff','#7a0f18','#ffb765']],pastel:['日系粉彩',['#ff9ccb','#8fdcff','#b79cff','#ffe3a8']]};
function planSong(a,o){const G=a.seg.slice();// 開頭、結尾連續的安靜段落併成一段
 const glue=i=>G.splice(i,2,{...G[i],j:G[i+1].j,n:G[i].n+G[i+1].n,gap:G[i+1].gap});while(G.length>3&&G[0].r<.3&&G[1].r<.3)glue(0);while(G.length>3&&G.at(-1).r<.3&&G.at(-2).r<.3)glue(G.length-2);
 let L=G.length;const out=[],T=i=>a.beats[Math.max(0,Math.min(a.beats.length-1,i))],fast=a.bpm>145?.5:1,slow=a.bpm<85?1:.5,many=o.many;
 let pal=AUTO_PAL[o.pal];if(!pal){const loud=G.reduce((s,g)=>s+(g.r>.7?g.n:0),0)/G.reduce((s,g)=>s+g.n,0);pal=AUTO_PAL[a.bpm<88?'cool':a.bpm>150?'rock':loud>.55?'neon':a.bpm<108?'pastel':'neon']}
 // 段落命名
 const kind=G.map((g,i)=>g.r>.74?'chorus':i==0?'intro':i==L-1?'outro':g.r<.3?'low':'verse');if(kind[0]=='chorus'&&L>2&&G[0].n<=8)kind[0]='intro';
 kind.forEach((k,i)=>{if(k=='verse'&&kind[i+1]=='chorus'&&i>0&&kind[i-1]!='chorus'&&kind[i-1]!='intro'&&G[i].n<=10)kind[i]='pre'});
 // 長主歌直接接副歌時，最後四小節當導歌往上推
 for(let i=L-2;i>=0;i--)if(kind[i]=='verse'&&kind[i+1]=='chorus'&&G[i].n>=12){const g=G[i],m=Math.round(4*(g.j-g.i)/g.n);G.splice(i,1,{...g,j:g.j-m,n:g.n-4,gap:0},{...g,i:g.j-m,t:T(g.j-m),n:4});kind.splice(i,1,'verse','pre')}L=G.length;
 // 副歌之後才第一次出現的段落是橋段
 kind.forEach((k,i)=>{if(k=='verse'&&kind[i-1]=='chorus'&&kind.indexOf('chorus')<i&&kind[i+1]!='pre'&&G.filter(g=>g.g==G[i].g).length==1)kind[i]='bridge'});
 const last=kind.lastIndexOf('chorus'),cnt={},NAME={intro:'開場',verse:'主歌',pre:'導歌',chorus:'副歌',low:'間奏',bridge:'橋段',outro:'結尾'};
 const add=(t,n,fade,led,rows,p)=>out.push({t:Math.max(0,+t.toFixed(2)),n,fade,led,rows,p});
 G.forEach((g,i)=>{const k=kind[i],c=cnt[k]=(cnt[k]||0)+1,big=k=='chorus'&&i==last&&c>1,odd=(c-1)%2,[A0,B0,D0,W0]=pal[1],A=odd?B0:A0,B=odd?A0:B0,nm=NAME[k]+(['intro','outro'].includes(k)?'':` ${c}`),len=g.j-g.i,step=k=='low'||k=='intro'||k=='outro'?1e9:many>1?16:many?32:1e9;
  const parts=len>=step*1.5?Math.min(6,Math.round(len/step)):1;
  // 副歌第一下：觀眾燈和 Blinder 全開，再落進副歌畫面
  let head=0;if(many&&k=='chorus'&&kind[i-1]!='chorus'){head=big?4:2;add(g.t,big?'最後爆點':`爆點 ${c}`,0,{m:7,a:'#ffffff',b:A,v:100},{back:{i:100,c:'#ffffff',f:40,t:34},mid:{i:85,c:A},front:{i:45},floor:{i:100,c:'#ffffff',f:42,t:24},aud:{i:100,c:'#ffffff'},bld:{i:100},bar:{i:100,c:'#ffffff'}},1)}
  for(let q=0;q<parts;q++){const b0=q?g.i+q*step:g.i+head,t=q||head?T(b0):g.t,v=(q+odd)%2,X=q%2?B:A,Y=q%2?A:B,n=parts>1?`${nm}-${q+1}`:nm,p=q?3:0;if(q&&b0>=g.j-2)break;
   if(k=='intro')add(t,n,3,{m:1,a:D0,b:'#0a0f2c',v:35},{back:{i:g.r>.5?85:50,c:A0,t:g.r>.5?20:8,f:g.r>.5?26:10,mv:2,sz:8,rt:.5,ph:.5},mid:{i:g.r>.5?60:25,c:D0},floor:{i:g.r>.5?60:0,c:B0,f:20,t:8},bar:{i:30,c:D0,dm:2,rt:.5,ph:1}},p);
   else if(k=='verse'||k=='bridge')add(t,n,q?2:1.5,{m:v?2:1,a:Y,b:'#1c1030',v:50},{back:{i:50,c:X,t:v?12:22,f:v?-24:20,mv:v?1:2,sz:12,rt:slow,ph:.5},mid:{i:65,c:D0,z:12,gb:v?2:1},front:{i:55},bar:{i:40,c:Y,dm:2,rt:.5,ph:.5}},p);
   else if(k=='pre')add(t,n,1,{m:2,a:W0,b:D0,v:65},{back:{i:75,c:W0,dm:1,ph:1,rt:fast,t:16,f:24},mid:{i:60,c:D0},front:{i:45},floor:{i:60,c:X,f:14,t:4},bar:{i:70,c:W0,dm:1,ph:.5}},p);
   else if(k=='chorus')add(t,n,q?.3:head?.15:.3,{m:v?3:6,a:X,b:Y,v:90},{back:{i:100,c:X,mv:v?1:3,mi:v,sz:24,ph:v?.25:1,rt:fast,f:26,cx:big&&q%2?1:0},mid:{i:80,c:Y,dm:v?2:0,rt:fast},front:{i:50},floor:{i:95,c:Y,mv:v?2:1,sz:24,mi:1,f:22,t:14,rt:fast},aud:{i:big?100:75,c:big?W0:'#ffc98a'},bld:{i:big?35:0,dm:2},bar:{i:90,c:X,dm:1,ph:1}},p);
   else if(k=='low')add(t,n,2,{m:1,a:X,b:'#0a0f2c',v:30},{back:{i:35,c:D0,t:4,f:v?0:-20,mv:2,sz:6,rt:.5,ph:.5},mid:{i:20,c:D0},front:{i:60,z:9},floor:{i:40,c:X,f:16,t:-4},bar:{i:20,c:D0,dm:2,rt:.25}},p);
   else add(t,n,3,{m:1,a:W0,b:'#20103a',v:40},{back:{i:30,c:D0,t:6,f:10},mid:{i:25,c:D0},front:{i:65,z:9},floor:{i:45,c:W0,f:22,t:-6}},p)}
  // 進下一段前音樂收掉，燈也收
  if(many&&g.gap&&i<L-1&&len>8)add(T(g.j-g.gap),`${nm}收`,0,{m:0,a:A,b:B,v:0},{mid:{i:8,c:D0},front:{i:15}},2)});
 add(Math.min(a.end,Math.max(0,a.dur-.5)),'收光',3,{m:0,a:'#000000',b:'#000000',v:0},{mid:{i:6,c:pal[1][2]}},0);
 // 位置不夠時先捨掉段落中間的變化，再捨收光點、爆點
 for(let p=3;p>=0&&out.length>o.max;p--)for(let i=out.length-1;i>0&&out.length>o.max;i--)if(out[i].p==p)out.splice(i,1);
 out.sort((x,y)=>x.t-y.t);out[0].t=0;return{pal:pal[0],cues:out.filter((c,i)=>!i||c.t>out[i-1].t+.05)}}
/* 速度抓成一半或兩倍時用；段落位置跟著換算 */
function retime(a,k){if(k==1)return a;const b=a.beats,n=[];if(k==2)b.forEach((t,i)=>{n.push(t);if(i<b.length-1)n.push((t+b[i+1])/2)});else for(let i=a.ph%2;i<b.length;i+=2)n.push(b[i]);
 const m=i=>k==2?i*2:Math.round((i-a.ph%2)/2);return{...a,beats:n,bpm:a.bpm*k,ph:Math.max(0,m(a.ph)),seg:a.seg.map(s=>({...s,i:m(s.i),j:m(s.j),n:s.n*k,gap:k==2?s.gap*2:Math.ceil(s.gap/2)}))}}
if(typeof document=='undefined'&&typeof postMessage=='function'&&typeof importScripts=='function')onmessage=e=>postMessage(e.data.x?analyzeSong(e.data.x,e.data.sr):analyzeEar(e.data));
/* 麥克風的聲音在音訊執行緒收，只往外送，不存 */
if(typeof registerProcessor=='function')registerProcessor('ear',class extends AudioWorkletProcessor{constructor(){super();this.b=new Float32Array(2048);this.i=0}process(q){const c=q[0]?.[0];if(c){this.b.set(c,this.i);this.i+=c.length;if(this.i>=2048){this.port.postMessage(this.b);this.b=new Float32Array(2048);this.i=0}}return true}});
if(typeof module!='undefined')module.exports={makeEar,analyzeEar,analyzeSong,planSong,retime,AUTO_PAL};

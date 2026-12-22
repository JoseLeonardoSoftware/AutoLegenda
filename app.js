const $=id=>document.getElementById(id);
const preview=$('preview'),canvas=$('renderCanvas'),ctx=canvas.getContext('2d');
let stream=null,recorder=null,chunks=[],recognition=null,recording=false,facing='user',finalText='',interimText='',startedAt=0,timerHandle=null,captionLog=[],videoBlob=null,raf=null;
let deferredPrompt=null, audioCtx=null, analyser=null, micSource=null, pitchTimer=null, pitchSamples=[], speakerBands=[], currentSpeaker=0, lastSpeakerAt=0;
const colors=['#55D6C2','#FFD166','#8AB4F8','#F78FB3','#C3A6FF','#FF9F68'];
const supportedSpeech=!!(window.SpeechRecognition||window.webkitSpeechRecognition);
function setStatus(s){$('status').textContent=s}
function fmt(ms){let s=Math.floor(ms/1000);return `${String(Math.floor(s/60)).padStart(2,'0')}:${String(s%60).padStart(2,'0')}`}
function setCaptionPosition(){const el=$('liveCaption');el.style.top='';el.style.bottom='';if($('captionPosition').value==='top'){el.style.top='12%'}else if($('captionPosition').value==='middle'){el.style.top='50%';el.style.bottom='auto';el.style.transform='translateY(-50%)'}else{el.style.bottom='6%';el.style.transform='none'}}
$('captionPosition').onchange=setCaptionPosition;
$('captionStyle').onchange=()=>{$('liveCaption').className='live-caption '+$('captionStyle').value};
$('fontSize').oninput=e=>$('liveCaption').style.fontSize=e.target.value+'px';
async function startCamera(){
 try{
  if(!navigator.mediaDevices?.getUserMedia)throw new Error('A câmera requer HTTPS ou localhost.');
  if(stream)stream.getTracks().forEach(t=>t.stop());
  stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:facing},width:{ideal:1920},height:{ideal:1080}},audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true}});
  preview.srcObject=stream;await preview.play();$('placeholder').hidden=true;$('flipBtn').disabled=false;$('recordBtn').disabled=false;$('fullscreenBtn').disabled=false;
  $('cameraLabel').textContent=facing==='user'?'Câmera frontal':'Câmera traseira';setStatus('Câmera ativa');setupVoiceAnalysis();
 }catch(e){alert('Não foi possível acessar câmera/microfone. Verifique as permissões e use HTTPS ou localhost.\\n\\n'+e.message);setStatus('Sem acesso à câmera')}
}
$('cameraBtn').onclick=startCamera;
$('flipBtn').onclick=async()=>{if(recording)return;facing=facing==='user'?'environment':'user';await startCamera()};
$('mirror').onchange=()=>{};
function updateTranscript(){const t=(finalText+interimText).trim();$('transcript').textContent=t||'Aguardando sua fala…';}
function updateLiveCaption(text,speaker=0){const tag=$('liveCaption').querySelector('.speaker-tag'),span=$('captionText');span.textContent=text||'';tag.textContent=text?'VOZ '+(speaker+1):'AUTO';tag.style.background=colors[speaker%colors.length];span.style.color=colors[speaker%colors.length];$('liveCaption').style.display=text?'flex':'none'}
function setupVoiceAnalysis(){
 try{
  audioCtx=audioCtx||new (window.AudioContext||window.webkitAudioContext)();if(audioCtx.state==='suspended')audioCtx.resume();
  if(micSource)try{micSource.disconnect()}catch(e){}
  micSource=audioCtx.createMediaStreamSource(stream);analyser=audioCtx.createAnalyser();analyser.fftSize=2048;micSource.connect(analyser);
 }catch(e){console.warn('Análise de voz indisponível',e)}
}
function estimatePitch(){
 if(!analyser||!recording)return null;
 const data=new Float32Array(analyser.fftSize);analyser.getFloatTimeDomainData(data);
 let rms=0;for(let i=0;i<data.length;i++)rms+=data[i]*data[i];rms=Math.sqrt(rms/data.length);if(rms<.012)return null;
 let bestLag=-1,best=-1;const minLag=Math.floor(audioCtx.sampleRate/350),maxLag=Math.floor(audioCtx.sampleRate/75);
 for(let lag=minLag;lag<=maxLag;lag++){let corr=0;for(let i=0;i<data.length-lag;i+=3)corr+=data[i]*data[i+lag];corr/=data.length-lag;if(corr>best){best=corr;bestLag=lag}}
 if(best<.18||bestLag<1)return null;return audioCtx.sampleRate/bestLag;
}
function classifyPitch(pitch){
 if(!pitch)return currentSpeaker;
 // Pitch clusters are only a rough proxy, not a biometric speaker identity.
 let best=-1,dist=Infinity;
 speakerBands.forEach((b,i)=>{const d=Math.abs(Math.log(pitch/b.center));if(d<dist){dist=d;best=i}});
 if(best<0||dist>.20){speakerBands.push({center:pitch,count:1});best=speakerBands.length-1}
 else{const b=speakerBands[best];b.center=(b.center*b.count+pitch)/(b.count+1);b.count++}
 if(speakerBands.length>colors.length)speakerBands=speakerBands.slice(0,colors.length);
 currentSpeaker=Math.min(best,colors.length-1);renderSpeakerLegend();return currentSpeaker;
}
function renderSpeakerLegend(){
 $('speakerLegend').innerHTML='';
 if(!speakerBands.length){$('speakerLegend').innerHTML='<span class="muted">Aguardando vozes…</span>';return}
 speakerBands.forEach((b,i)=>{const row=document.createElement('div');row.className='speaker-row';row.innerHTML=`<span class="speaker-swatch" style="background:${colors[i]}"></span><span>Voz ${i+1}</span><span class="muted">tom médio aprox. ${Math.round(b.center)} Hz</span>`;$('speakerLegend').appendChild(row)})
}
function startPitchMonitor(){if(pitchTimer)clearInterval(pitchTimer);pitchTimer=setInterval(()=>{if(!recording)return;const p=estimatePitch();if(p){const s=classifyPitch(p);lastSpeakerAt=Date.now();window.currentSpeakerIndex=s}},350)}
function speechStart(){
 const SR=window.SpeechRecognition||window.webkitSpeechRecognition;
 if(!SR){$('compatNotice').textContent='Este navegador não oferece reconhecimento de fala ao vivo. Use Chrome/Edge atualizado. A gravação de vídeo pode funcionar sem transcrição.';return}
 recognition=new SR();recognition.lang=$('language').value;recognition.continuous=true;recognition.interimResults=true;recognition.maxAlternatives=1;
 recognition.onresult=e=>{
  interimText='';for(let i=e.resultIndex;i<e.results.length;i++){
   const t=e.results[i][0].transcript.trim();
   if(e.results[i].isFinal){const speaker=window.currentSpeakerIndex||0;finalText+=t+' ';captionLog.push({time:Date.now()-startedAt,text:t,speaker});updateLiveCaption(t,speaker)}
   else{interimText=t;updateLiveCaption(t,window.currentSpeakerIndex||0)}
  }updateTranscript();
 };
 recognition.onerror=e=>{if(e.error!=='no-speech'&&e.error!=='aborted')$('compatNotice').textContent='Reconhecimento de voz: '+e.error+'. Confira a permissão do microfone e a conexão.'};
 recognition.onend=()=>{if(recording){try{recognition.start()}catch(e){}}};
 try{recognition.start()}catch(e){}
}
function drawFrame(){
 if(!recording){return}
 if(!preview.videoWidth){raf=requestAnimationFrame(drawFrame);return}
 let w=preview.videoWidth,h=preview.videoHeight;
 const orient=$('orientation').value;
 if(orient==='portrait'&&w>h){const tmp=w;w=h;h=tmp}else if(orient==='landscape'&&h>w){const tmp=w;w=h;h=tmp}
 if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h}
 ctx.fillStyle='#000';ctx.fillRect(0,0,w,h);
 const srcW=preview.videoWidth,srcH=preview.videoHeight,scale=Math.max(w/srcW,h/srcH),dw=srcW*scale,dh=srcH*scale;
 const mirror=facing==='user'&&$('mirror').checked;ctx.save();if(mirror){ctx.translate(w,0);ctx.scale(-1,1)}
 ctx.drawImage(preview,(w-dw)/2,(h-dh)/2,dw,dh);ctx.restore();
 const caption=($('captionText').textContent||'').trim(),speakerTag=$('liveCaption').querySelector('.speaker-tag').textContent;
 if(caption){
  const fs=Math.max(28,Math.round(w*.038));ctx.font=`850 ${fs}px system-ui,sans-serif`;ctx.textAlign='center';ctx.textBaseline='middle';
  const maxWidth=w*.88,words=caption.split(/\s+/),lines=[];let line='';
  for(const word of words){const test=line?line+' '+word:word;if(ctx.measureText(test).width>maxWidth&&line){lines.push(line);line=word}else line=test}if(line)lines.push(line);
  const shown=lines.slice(-3),lh=fs*1.22,tagH=fs*.95,boxH=shown.length*lh+tagH+fs*.55;
  let y=h-boxH-h*.06;if($('captionPosition').value==='top')y=h*.12;else if($('captionPosition').value==='middle')y=(h-boxH)/2;
  if($('captionStyle').value==='box'){ctx.fillStyle='rgba(0,0,0,.68)';roundRect(ctx,w*.045,y,w*.91,boxH,fs*.25);ctx.fill()}
  ctx.textAlign='center';ctx.font=`800 ${Math.round(fs*.48)}px system-ui`;ctx.fillStyle=colors[window.currentSpeakerIndex||0];ctx.fillText(speakerTag,w/2,y+tagH*.48);
  ctx.font=`850 ${fs}px system-ui,sans-serif`;ctx.fillStyle=colors[window.currentSpeakerIndex||0];
  shown.forEach((ln,i)=>{if($('captionStyle').value==='outline'){ctx.lineWidth=Math.max(3,fs*.12);ctx.strokeStyle='#000';ctx.strokeText(ln,w/2,y+tagH+fs*.3+lh*(i+.5),maxWidth)}ctx.fillText(ln,w/2,y+tagH+fs*.3+lh*(i+.5),maxWidth)});
 }
 raf=requestAnimationFrame(drawFrame);
}
function roundRect(c,x,y,w,h,r){c.beginPath();c.roundRect(x,y,w,h,r)}
function makeRecorder(){
 const vs=canvas.captureStream(30),out=new MediaStream([...vs.getVideoTracks(),...stream.getAudioTracks()]);
 let mime='';for(const m of ['video/webm;codecs=vp9,opus','video/webm;codecs=vp8,opus','video/webm'])if(MediaRecorder.isTypeSupported(m)){mime=m;break}
 return new MediaRecorder(out,mime?{mimeType:mime,videoBitsPerSecond:6000000}:undefined)
}
$('recordBtn').onclick=()=>{
 if(!stream)return;
 if(!supportedSpeech)alert('Este navegador não oferece transcrição ao vivo. Você ainda pode gravar, mas use Chrome/Edge para legendas.');
 recording=true;chunks=[];captionLog=[];finalText='';interimText='';speakerBands=[];window.currentSpeakerIndex=0;renderSpeakerLegend();updateTranscript();updateLiveCaption('');
 startedAt=Date.now();$('recordBtn').disabled=true;$('stopBtn').disabled=false;$('flipBtn').disabled=true;$('recBadge').hidden=false;setStatus('Gravando');
 recorder=makeRecorder();recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)};
 recorder.onstop=()=>{videoBlob=new Blob(chunks,{type:recorder.mimeType||'video/webm'});$('downloadBtn').disabled=false;$('srtBtn').disabled=false;$('recordingInfo').textContent=`Vídeo pronto · ${fmt(Date.now()-startedAt)} · ${(videoBlob.size/1024/1024).toFixed(1)} MB`;setStatus('Vídeo pronto')};
 recorder.start(1000);speechStart();startPitchMonitor();drawFrame();timerHandle=setInterval(()=>$('timer').textContent=fmt(Date.now()-startedAt),500)
};
$('stopBtn').onclick=stopRecording;
function stopRecording(){if(!recording)return;recording=false;clearInterval(timerHandle);clearInterval(pitchTimer);cancelAnimationFrame(raf);try{recognition&&recognition.stop()}catch(e){}recognition=null;if(recorder&&recorder.state!=='inactive')recorder.stop();$('recordBtn').disabled=false;$('stopBtn').disabled=true;$('flipBtn').disabled=false;$('recBadge').hidden=true}
$('downloadBtn').onclick=()=>{if(!videoBlob)return;const a=document.createElement('a');a.href=URL.createObjectURL(videoBlob);a.download='auto-legenda-'+new Date().toISOString().slice(0,19).replace(/:/g,'-')+'.webm';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000)};
$('srtBtn').onclick=()=>{let rows=[];captionLog.forEach((c,i)=>{const start=c.time/1000,end=(captionLog[i+1]?.time??(Date.now()-startedAt))/1000;rows.push(`${i+1}\\n${srtTime(start)} --> ${srtTime(Math.max(start+.5,end))}\\n${c.text}\\n`)});if(!rows.length){alert('Nenhuma fala reconhecida foi registrada.');return}downloadText(rows.join('\\n'),'auto-legenda.srt','text/plain;charset=utf-8')};
function srtTime(s){const ms=Math.floor(s%1*1000),sec=Math.floor(s)%60,min=Math.floor(s/60)%60,h=Math.floor(s/3600);return `${String(h).padStart(2,'0')}:${String(min).padStart(2,'0')}:${String(sec).padStart(2,'0')},${String(ms).padStart(3,'0')}`}
function downloadText(t,n,type){const a=document.createElement('a'),u=URL.createObjectURL(new Blob([t],{type}));a.href=u;a.download=n;a.click();setTimeout(()=>URL.revokeObjectURL(u),10000)}
async function enterFullscreen(){
 const shell=$('videoShell');try{
  if(shell.requestFullscreen)await shell.requestFullscreen();else{shell.classList.add('fullscreen-fallback');document.body.classList.add('fullscreen-mode');$('exitFullscreen').hidden=false}
  if(screen.orientation?.lock){const orient=$('orientation').value;try{await screen.orientation.lock(orient==='landscape'?'landscape':'portrait')}catch(e){}}
 }catch(e){shell.classList.add('fullscreen-fallback');document.body.classList.add('fullscreen-mode');$('exitFullscreen').hidden=false}
}
function exitFullscreen(){if(document.fullscreenElement)document.exitFullscreen().catch(()=>{});$('videoShell').classList.remove('fullscreen-fallback');document.body.classList.remove('fullscreen-mode');$('exitFullscreen').hidden=true;try{screen.orientation?.unlock()}catch(e){}}
$('fullscreenBtn').onclick=enterFullscreen;$('exitFullscreen').onclick=exitFullscreen;
document.addEventListener('fullscreenchange',()=>{const full=!!document.fullscreenElement;document.body.classList.toggle('fullscreen-mode',full);$('exitFullscreen').hidden=!full});
document.addEventListener('keydown',e=>{if(e.key==='Escape')exitFullscreen()});
window.addEventListener('beforeunload',()=>stream&&stream.getTracks().forEach(t=>t.stop()));
// PWA install prompt: Chrome/Edge. iOS uses Share > Add to Home Screen.
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();deferredPrompt=e;$('installBtn').hidden=false});
$('installBtn').onclick=async()=>{if(!deferredPrompt){showIOSInstallHelp();return}deferredPrompt.prompt();await deferredPrompt.userChoice;deferredPrompt=null;$('installBtn').hidden=true};
window.addEventListener('appinstalled',()=>{setStatus('Aplicativo instalado');$('installBtn').hidden=true});
function showIOSInstallHelp(){alert('Para instalar no iPhone/iPad: toque em Compartilhar no Safari e escolha “Adicionar à Tela de Início”. Se essa opção não aparecer, publique e abra o app por um endereço HTTPS.')}
if(/iphone|ipad|ipod/i.test(navigator.userAgent)&&!window.MSStream){$('installBtn').hidden=false;$('installBtn').textContent='Como instalar';$('installBtn').onclick=showIOSInstallHelp}
if(!supportedSpeech)$('compatNotice').textContent='Reconhecimento ao vivo não suportado neste navegador. Use Chrome/Edge atualizados. No iPhone, a API de fala pode não estar disponível.';
if(!navigator.mediaDevices?.getUserMedia){$('compatNotice').textContent='A câmera exige HTTPS ou localhost. Abra o app em um endereço seguro.';$('cameraBtn').disabled=true}
if('serviceWorker'in navigator)window.addEventListener('load',()=>navigator.serviceWorker.register('./sw.js').catch(()=>{}));

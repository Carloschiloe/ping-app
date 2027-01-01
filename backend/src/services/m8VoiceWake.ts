// The morning alarm, said out loud: Vorian asks whether to tell the day, waits
// ten seconds and, if nobody answers, says it will be back. The phone rings
// again by itself (BriefingScheduler.kt) unless the page reports an answer.
// Each page says what `inExchange`, `hearing` and `sayLast` mean.
export const VOICE_WAKE_SOURCE = String.raw`  const WAKE_WAIT_MS=10000,WAKE_NOISE_MS=25000,WAKE_NO_VOICE_MS=20000;
  const wakeAnswer=(value)=>{const t=String(value||'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/[^a-z0-9\s]/g,' ').replace(/\s+/g,' ').trim();if(!t||t.split(' ').length>8)return null;
    if(/\b(?:mas tarde|mas rato|despues|luego|en un rato|otro rato|ahora no|aun no|todavia no|no todavia|espera|esperame|dejame dormir|\d+ minutos|cinco minutos|diez minutos|un ratito)\b/.test(t))return 'later';
    if(/^(?:(?:ya|bueno|ok) )?(?:no|nop|nada|callate|silencio|apagate|cierrate)\b/.test(t))return 'no';
    if(/^(?:(?:oye|vorian|buenos dias|buen dia|hola|ya|a ver|bueno) )*(?:si|sip|sii+|ya|dale|ok|okey|bueno|claro|cuenta|cuentame|cuentamelo|dime|dimelo|adelante|perfecto|por supuesto|por favor|porfa|obvio|vale|hola|buenos dias|buen dia)(?: (?:si|ya|dale|ok|claro|cuenta|cuentame|cuentamelo|dime|dimelo|adelante|por favor|porfa|gracias|vorian|mi|el|dia|po|pues|nomas|todo|buenos|dias))*$/.test(t))return 'tell';
    return null};
  let wakePending=false;
  const wakeQuestion=()=>{const q=cfg&&cfg.wake&&typeof cfg.wake.question==='string'?cfg.wake.question.trim().slice(0,200):'';wakePending=Boolean(q);return q};
  const wakeLater=()=>String((cfg&&cfg.wake&&cfg.wake.later)||'Más tarde te pregunto de nuevo.').slice(0,200);
  // What to do with the first thing the person says; null when it is a request like any other.
  const takeWake=(text)=>{if(!wakePending)return null;wakePending=false;const kind=wakeAnswer(text);telemetry('voice_stage',{stage:'wake_answered',detailCode:kind||'other_request',sideEffects:0});
    if(kind==='later'){post({type:'snooze'});return {text:wakeLater(),end:true}}
    post({type:'wake_answered'});
    if(kind==='no')return {text:'Está bien. Que tengas un buen día.',end:true};
    if(kind!=='tell')return null;
    const day=typeof cfg.briefing==='string'?cfg.briefing.trim().slice(0,1500):'';return day?{text:day,end:false}:{ask:'¿Qué tengo para hoy?'}};
  const wakeTouched=()=>{if(wakePending){wakePending=false;post({type:'wake_answered'})}};
  const wakeWatch=setInterval(()=>{if(closed||failed){clearInterval(wakeWatch);return}if(!wakePending)return;if(inExchange()){lastExchangeAt=Date.now();return}const quiet=Date.now()-lastExchangeAt;if(quiet<(audioResponseCount>0?WAKE_WAIT_MS:WAKE_NO_VOICE_MS)||(hearing()&&quiet<WAKE_NOISE_MS))return;wakePending=false;telemetry('voice_stage',{stage:'wake_unanswered',detailCode:hearing()?'only_noise':'nobody_spoke',sideEffects:0});post({type:'snooze'});sayLast(wakeLater(),'wake_unanswered')},500);`;

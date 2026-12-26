let themeRotation=0;let themeInitialized=false;const PRESSABLE_SELECTOR='.theme-toggle-btn, .freshness-pill, .refresh-btn, .line-pill, .subfilter-chip, .tt-day-chip, .btc-close-btn, .drawer-back-btn, .drawer-action-pill, .platform-expand-btn, .back-to-top';const MIN_PRESS_MS=110;const pressTimers=new WeakMap();const pressStarts=new WeakMap();document.addEventListener('pointerdown',(e)=>{const target=e.target&&e.target.closest&&e.target.closest(PRESSABLE_SELECTOR);if(!target)return;clearTimeout(pressTimers.get(target));pressStarts.set(target,performance.now());target.classList.add('is-pressed');},{passive:true});const releasePressedTarget=(e)=>{const target=e.target&&e.target.closest&&e.target.closest(PRESSABLE_SELECTOR);if(!target||!target.classList.contains('is-pressed'))return;const elapsed=performance.now()-(pressStarts.get(target)||0);const remain=Math.max(0,MIN_PRESS_MS-elapsed);pressTimers.set(target,setTimeout(()=>{target.classList.remove('is-pressed');},remain));};document.addEventListener('pointerup',releasePressedTarget,{passive:true});document.addEventListener('pointercancel',releasePressedTarget,{passive:true});function applyTheme(isLight,persist=false){document.documentElement.classList.toggle('light-mode',isLight);const themeMeta=document.querySelector('meta[name="theme-color"]');if(themeMeta)themeMeta.setAttribute('content',isLight?'#f7f4ef':'#141311');if(persist){try{localStorage.setItem('metro-theme-pref',isLight?'light':'dark');}catch(e){}
}
const btn=document.getElementById('themeToggle');if(!btn)return;const targetParity=isLight?1:0;if(!themeInitialized){themeRotation=targetParity*90;btn.classList.add('no-anim');btn.style.setProperty('--btn-rot',`${themeRotation}deg`);requestAnimationFrame(()=>btn.classList.remove('no-anim'));themeInitialized=true;}else if((themeRotation/90)%2!==targetParity){themeRotation+=90;btn.style.setProperty('--btn-rot',`${themeRotation}deg`);}
btn.innerHTML=`<span>${isLight?'深':'淺'}</span>`;btn.setAttribute('aria-label',isLight?'切換為深色模式':'切換為淺色模式');}
function toggleTheme(){const isLight=!document.documentElement.classList.contains('light-mode');applyTheme(isLight,true);}
function initTheme(){let saved=null;try{saved=localStorage.getItem('metro-theme-pref');}catch(e){}
const mq=window.matchMedia?window.matchMedia('(prefers-color-scheme: light)'):null;applyTheme(saved?saved==='light':(mq?mq.matches:false),false);if(mq){const onChange=(e)=>{let pref=null;try{pref=localStorage.getItem('metro-theme-pref');}catch(err){}
if(!pref)applyTheme(e.matches,false);};if(mq.addEventListener)mq.addEventListener('change',onChange);else if(mq.addListener)mq.addListener(onChange);}
}
function scrollToTop(){window.scrollTo({top:0,behavior:'smooth'});}
function updateBackToTop(){const btn=document.getElementById('back-to-top');if(!btn)return;btn.classList.toggle('is-visible',window.scrollY>Math.min(window.innerHeight*0.75,520));}
window.addEventListener('scroll',updateBackToTop,{passive:true});window.addEventListener('resize',updateBackToTop);const CHIP_CHECK_SVG=
'<svg class="chip-check" viewBox="0 0 16 16" aria-hidden="true">'+
'<polyline points="3.2 8.5 6.6 11.8 12.8 4.6"></polyline>'+
'</svg>';function attachSegmentedScrubber(container,keys,getActiveKey,onSelectKey,itemSelector,keyAttr){if(!container)return{sync:()=>{}};const thumb=container.querySelector('.seg-thumb');const count=keys.length;container.style.setProperty('--seg-count',String(count));const sync=(animate=true,overrideKey=null)=>{if(!thumb)return;const activeKey=overrideKey||getActiveKey();const idx=Math.max(0,keys.indexOf(activeKey));const slotW=(container.clientWidth-8)/count;if(!animate)container.classList.add('no-anim');container.style.setProperty('--thumb-x',`${idx*slotW}px`);container.style.setProperty('--thumb-scale','1');if(!animate){void thumb.offsetWidth;container.classList.remove('no-anim');}
};const updateVisualButtons=(previewKey)=>{container.querySelectorAll(itemSelector).forEach(btn=>{const isOn=btn.dataset[keyAttr]===previewKey;btn.classList.toggle('active',isOn);btn.setAttribute('aria-selected',String(isOn));});};let pointerId=null;let startX=0;let startThumbX=0;let cachedSlotW=0;let cachedMaxX=0;let hasDragged=false;let downBtn=null;let previewKey=getActiveKey();const applyRubberBand=(x,maxX)=>{if(x<0)return x*0.28;if(x>maxX)return maxX+(x-maxX)*0.28;return x;};container.addEventListener('pointerdown',(e)=>{if(e.button!==0&&e.pointerType==='mouse')return;pointerId=e.pointerId;downBtn=e.target&&e.target.closest&&e.target.closest(itemSelector);container.setPointerCapture(pointerId);cachedSlotW=(container.clientWidth-8)/count;cachedMaxX=cachedSlotW*(count-1);const curKey=getActiveKey();const idx=Math.max(0,keys.indexOf(curKey));startX=e.clientX;startThumbX=idx*cachedSlotW;hasDragged=false;previewKey=curKey;});container.addEventListener('pointermove',(e)=>{if(e.pointerId!==pointerId)return;const dx=e.clientX-startX;if(!hasDragged){if(Math.abs(dx)<=4)return;hasDragged=true;container.classList.add('is-dragging');container.style.setProperty('--thumb-scale','0.91');}
const rawX=startThumbX+dx;const clampedX=applyRubberBand(rawX,cachedMaxX);container.style.setProperty('--thumb-x',`${clampedX}px`);const nearestIdx=cachedSlotW>0
?Math.max(0,Math.min(count-1,Math.round(rawX/cachedSlotW)))
:0;const nextKey=keys[nearestIdx];if(nextKey!==previewKey){previewKey=nextKey;updateVisualButtons(previewKey);if(navigator.vibrate)navigator.vibrate(8);}
});const finishDrag=(e)=>{if(e.pointerId!==pointerId)return;if(container.hasPointerCapture(pointerId))container.releasePointerCapture(pointerId);pointerId=null;let targetKey=previewKey;if(!hasDragged){const btn=downBtn||(e.target&&e.target.closest&&e.target.closest(itemSelector));if(btn&&btn.dataset[keyAttr])targetKey=btn.dataset[keyAttr];}
downBtn=null;container.classList.remove('is-dragging');updateVisualButtons(targetKey);sync(true,targetKey);if(targetKey!==getActiveKey()){onSelectKey(targetKey);}
};container.addEventListener('pointerup',finishDrag);container.addEventListener('pointercancel',finishDrag);window.addEventListener('resize',()=>sync(false));requestAnimationFrame(()=>sync(false));return{sync};}
let systemScrubberApi=null;const state={activeSystem:'taipei',activeLineId:'BL',activeSubFilter:'all',selectedTrainUid:null,selectedTrainKey:null,activeStationId:null,trainsBySource:{trtc:[],ntmetro:[],tymetro:[],tmrt:[],kmrt:[]
},apiStatus:{trtc:{ok:null,latency:0,updatedAt:null},ntmetro:{ok:null,latency:0,updatedAt:null},tymetro:{ok:null,latency:0,updatedAt:null},tmrt:{ok:null,latency:0,updatedAt:null},kmrt:{ok:null,latency:0,updatedAt:null}
},lastPollTime:null,countdownSec:15,activeBoardMode:'live',activeTimetableDayCode:null
};const alignedCache={manifestPromise:null,manifest:null,segmentsByKey:new Map(),syncSegmentsByKey:{},dayTripsByKey:new Map(),syncTodayBundleByLineId:{},pendingTodayBundleByLineId:new Set(),failedTodayBundleByLineId:new Set()
};function decodeDayTrips(dayJson,segJson){if(!dayJson||!Array.isArray(dayJson.trips)||!segJson||!Array.isArray(segJson.paths)){return[];}
return dayJson.trips.map(([dir,pathIdx,startMin,deltas,endArrival,dest])=>{const path=segJson.paths[pathIdx];let t=startMin*60;const stops=[[path[0],t]];for(let i=0;i<path.length-1;i++){const stepMin=typeof deltas==='string'?Number(deltas[i]):deltas[i];t+=stepMin*60;stops.push([path[i+1],t]);}
return{dir,dest,stops,endArrival};});}
// 對齊資料中同一班車被切成兩段時接回：前段停在離終點兩站以上，後段從下一站出發且終點相同
function joinBrokenTrips(lineId,trips){const line=LINES_DB[lineId];if(!line||line.isYBranched||line.isCircular)return trips;const ids=line.stations.map(s=>normAlignedStationId(s.id));const at=id=>ids.indexOf(normAlignedStationId(id));const used=new Set();const out=[];for(const trip of[...trips].sort((a,b)=>a.stops[0][1]-b.stops[0][1])){if(used.has(trip))continue;let cur=trip;for(;;){const[lastId,lastSec]=cur.stops[cur.stops.length-1];const i=at(lastId),d=at(cur.dest);if(i<0||d<0||Math.abs(d-i)<=1)break;const nextIdx=i+Math.sign(d-i);let best=null;for(const t of trips){if(used.has(t)||t===trip||t.dest!==cur.dest||at(t.stops[0][0])!==nextIdx)continue;const gap=t.stops[0][1]-lastSec;if(gap>=30&&gap<=420&&(!best||t.stops[0][1]<best.stops[0][1]))best=t;}if(!best)break;used.add(best);cur={...cur,stops:[...cur.stops,...best.stops],endArrival:best.endArrival};}out.push(cur);}return out;}
function isTymetroAlignedExpTrip(trip){if(!trip||!Array.isArray(trip.stops)||!trip.stops.length)return false;const allStopsExp=trip.stops.every(([stId])=>TYMETRO_EXP_STATIONS_NORM.has(normAlignedStationId(stId)));if(!allStopsExp)return false;if(trip.dest&&!TYMETRO_EXP_STATIONS_NORM.has(normAlignedStationId(trip.dest)))return false;return true;}
function patchTymetroAlignedTrips(trips){if(!Array.isArray(trips)||!trips.length)return trips||[];const lineA=LINES_DB.A;return trips.map(trip=>{if(!trip||!Array.isArray(trip.stops)||!trip.stops.length)return trip;if(isTymetroAlignedExpTrip(trip))return trip;const dir=resolveAlignedTripDirection(lineA,trip);let stops=trip.stops;let dest=trip.dest;let endArrival=trip.endArrival;let estimatedStops=trip.estimatedStops?new Set(trip.estimatedStops):null;const firstNorm=normAlignedStationId(stops[0][0]);if(dir==='UP'&&firstNorm==='A21'){const a22DepSec=Math.max(0,stops[0][1]-TYMETRO_A21_A22_SEC);stops=[['A22',a22DepSec],...stops];if(!estimatedStops)estimatedStops=new Set();estimatedStops.add('A22');}
const lastNorm=normAlignedStationId(dest||stops[stops.length-1][0]);if(dir==='DOWN'&&lastNorm==='A21'){dest='A22';if(Number.isFinite(endArrival)){endArrival=endArrival+TYMETRO_A21_A22_SEC;}else if(normAlignedStationId(stops[stops.length-1][0])==='A21'){endArrival=stops[stops.length-1][1]+TYMETRO_A21_A22_SEC;}
}
return{...trip,stops,dest,endArrival,estimatedStops};});}
const TW_HOLIDAY_FALLBACK=new Set(['20260101','20260215','20260216','20260217','20260218','20260219','20260220','20260227','20260228','20260403','20260404','20260405','20260406','20260501','20260619','20260925','20260928','20261009','20261010','20261025','20261026','20261225','20270101','20270204','20270205','20270206','20270207','20270208','20270209','20270210','20270228','20270301','20270404','20270405','20270406','20270430','20270501','20270609','20270915','20270928','20271010','20271011','20271025','20271224','20271225','20271231']);const TW_FIXED_SOLAR_HOLIDAYS=new Set(['0101','0228','0404','0501','0928','1010','1025','1225']);const twHolidayCache={byYear:new Map(),promises:new Map()};async function loadTaiwanHolidayCalendar(year){const y=Number(year);if(!Number.isFinite(y))return null;if(twHolidayCache.byYear.has(y))return twHolidayCache.byYear.get(y);if(!twHolidayCache.promises.has(y)){const lsKey=`tw-cal-v1-${y}`;const p=(async()=>{try{const raw=localStorage.getItem(lsKey);if(raw){const parsed=JSON.parse(raw);if(parsed&&parsed.ts&&(Date.now()-parsed.ts)<7*86400*1000&&parsed.map){twHolidayCache.byYear.set(y,parsed.map);return parsed.map;}}}catch(e){}const controller=new AbortController();const timer=setTimeout(()=>controller.abort(),2500);try{const res=await fetch(`https://cdn.jsdelivr.net/gh/ruyut/TaiwanCalendar/data/${y}.json`,{signal:controller.signal,cache:"force-cache"});if(!res.ok)return null;const arr=await res.json();if(!Array.isArray(arr))return null;const map={};arr.forEach(item=>{if(item&&item.date){map[String(item.date)]={isHoliday:Boolean(item.isHoliday),desc:String(item.description||"").trim()};}});twHolidayCache.byYear.set(y,map);try{localStorage.setItem(lsKey,JSON.stringify({ts:Date.now(),map}));}catch(e){}return map;}catch(e){return null;}finally{clearTimeout(timer);}})();twHolidayCache.promises.set(y,p);}return twHolidayCache.promises.get(y);}function isTaiwanOffDay(dateObj,calMap){const y=dateObj.getFullYear();const m=String(dateObj.getMonth()+1).padStart(2,"0");const d=String(dateObj.getDate()).padStart(2,"0");const ds=`${y}${m}${d}`;const jsD=dateObj.getDay();const isoD=jsD===0?7:jsD;const rec=calMap&&calMap[ds];if(rec)return Boolean(rec.isHoliday);if(isoD===6||isoD===7)return true;const mmdd=ds.slice(4);return TW_HOLIDAY_FALLBACK.has(ds)||(y>=2025&&TW_FIXED_SOLAR_HOLIDAYS.has(mmdd));}function holidayConnectsToSaturday(year,dateStr,isoDay,calMap){if(isoDay<1||isoDay>5)return false;const y=Number(dateStr.slice(0,4)),m=Number(dateStr.slice(4,6))-1,d=Number(dateStr.slice(6,8));const cur=new Date(y,m,d);for(let step=1;step<=6-isoDay;step++){cur.setDate(cur.getDate()+1);if(!isTaiwanOffDay(cur,calMap))return false;}return true;}function resolveTaiwanDayInfo(year,dateStr,isoDay,calMap){const rec=calMap&&calMap[dateStr];let isOff=false,desc="";if(rec){isOff=Boolean(rec.isHoliday);desc=rec.desc;}else{const mmdd=dateStr.slice(4);isOff=(isoDay===6||isoDay===7)||TW_HOLIDAY_FALLBACK.has(dateStr)||(year>=2025&&TW_FIXED_SOLAR_HOLIDAYS.has(mmdd));if(isOff&&isoDay<=5)desc="國定假日";}if(!isOff){const isMakeupWorkday=(isoDay===6||isoDay===7);return{isNationalHoliday:false,isMakeupWorkday,effectiveIsoDay:isMakeupWorkday?1:isoDay,desc};}if(isoDay===6){return{isNationalHoliday:false,isMakeupWorkday:false,effectiveIsoDay:6,desc};}if(isoDay===7){return{isNationalHoliday:false,isMakeupWorkday:false,effectiveIsoDay:7,desc};}const beforeSat=holidayConnectsToSaturday(year,dateStr,isoDay,calMap);return{isNationalHoliday:true,isMakeupWorkday:false,effectiveIsoDay:beforeSat?6:7,desc};}
function getServiceClockNow(){const now=new Date();let h=now.getHours();const svc=new Date(now);if(h<4){h+=24;svc.setDate(svc.getDate()-1);}const jsDay=svc.getDay();const isoDay=jsDay===0?7:jsDay;const year=svc.getFullYear();const month=String(svc.getMonth()+1).padStart(2,"0");const day=String(svc.getDate()).padStart(2,"0");const dateStr=`${year}${month}${day}`;const secOfServiceDay=h*3600+now.getMinutes()*60+now.getSeconds();return{isoDay,secOfServiceDay,year,dateStr};}
function fmtServiceSecHHMM(sec){const safe=Math.max(0,Math.floor(sec));const h=Math.floor(safe/3600)%24;const m=Math.floor((safe%3600)/60);return`${String(h).padStart(2,'0')}:${String(m).padStart(2,'0')}`;}
async function loadAlignedManifest(){if(alignedCache.manifest)return alignedCache.manifest;if(!alignedCache.manifestPromise){alignedCache.manifestPromise=fetch(`https://raw.githubusercontent.com/maichouyu/metro-live-status/main/aligned/manifest.json`,{cache:'no-cache'})
.then(res=>(res.ok?res.json():null))
.then(json=>{alignedCache.manifest=json;return json;})
.catch(()=>null);}
return alignedCache.manifestPromise;}
const TMRT_STATION_ALIAS={"103A":"G0","103":"G3","104":"G4","105":"G5","106":"G6","107":"G7","108":"G8","109":"G8A","110":"G9","111":"G10","112":"G10A","113":"G11","114":"G12","115":"G13","116":"G14","117":"G15","118":"G16","119":"G17"};
const TMRT_BUILTIN_S2S={"segments":{"G17->G16":{"cycle":109,"runTime":109,"stopTime":0},"G16->G15":{"cycle":115,"runTime":90,"stopTime":25},"G15->G14":{"cycle":96,"runTime":71,"stopTime":25},"G14->G13":{"cycle":105,"runTime":85,"stopTime":20},"G13->G12":{"cycle":185,"runTime":155,"stopTime":30},"G12->G11":{"cycle":112,"runTime":82,"stopTime":30},"G11->G10a":{"cycle":88,"runTime":63,"stopTime":25},"G10a->G10":{"cycle":110,"runTime":80,"stopTime":30},"G10->G9":{"cycle":138,"runTime":108,"stopTime":30},"G9->G8a":{"cycle":118,"runTime":78,"stopTime":40},"G8a->G8":{"cycle":103,"runTime":78,"stopTime":25},"G8->G7":{"cycle":117,"runTime":92,"stopTime":25},"G7->G6":{"cycle":141,"runTime":111,"stopTime":30},"G6->G5":{"cycle":111,"runTime":81,"stopTime":30},"G5->G4":{"cycle":178,"runTime":153,"stopTime":25},"G4->G3":{"cycle":110,"runTime":80,"stopTime":30},"G3->G0":{"cycle":157,"runTime":132,"stopTime":25},"G0->G3":{"cycle":124,"runTime":124,"stopTime":0},"G3->G4":{"cycle":105,"runTime":80,"stopTime":25},"G4->G5":{"cycle":190,"runTime":160,"stopTime":30},"G5->G6":{"cycle":107,"runTime":82,"stopTime":25},"G6->G7":{"cycle":144,"runTime":114,"stopTime":30},"G7->G8":{"cycle":122,"runTime":92,"stopTime":30},"G8->G8a":{"cycle":104,"runTime":79,"stopTime":25},"G8a->G9":{"cycle":103,"runTime":78,"stopTime":25},"G9->G10":{"cycle":152,"runTime":112,"stopTime":40},"G10->G10a":{"cycle":111,"runTime":81,"stopTime":30},"G10a->G11":{"cycle":94,"runTime":64,"stopTime":30},"G11->G12":{"cycle":108,"runTime":83,"stopTime":25},"G12->G13":{"cycle":187,"runTime":157,"stopTime":30},"G13->G14":{"cycle":116,"runTime":86,"stopTime":30},"G14->G15":{"cycle":92,"runTime":72,"stopTime":20},"G15->G16":{"cycle":116,"runTime":91,"stopTime":25},"G16->G17":{"cycle":153,"runTime":128,"stopTime":25}},"stationNames":{"G17":{"zh":"高鐵臺中站"},"G16":{"zh":"烏日"},"G15":{"zh":"九德"},"G14":{"zh":"九張犁"},"G13":{"zh":"大慶"},"G12":{"zh":"豐樂公園"},"G11":{"zh":"南屯"},"G10a":{"zh":"文心森林公園"},"G10":{"zh":"水安宮"},"G9":{"zh":"市政府"},"G8a":{"zh":"文心櫻花"},"G8":{"zh":"文華高中"},"G7":{"zh":"文心中清"},"G6":{"zh":"文心崇德"},"G5":{"zh":"四維國小"},"G4":{"zh":"松竹"},"G3":{"zh":"舊社"},"G0":{"zh":"北屯總站"}}};
function normLineStationId(lineId,raw){const norm=normAlignedStationId(raw);if(lineId==='TMRT_G'&&TMRT_STATION_ALIAS[norm])return TMRT_STATION_ALIAS[norm];return norm;}
function convertTdxS2SToSegments(tdxArray){const segments={};const _normSegments={};const stationNames={};tdxArray.forEach(route=>{(route?.TravelTimes||[]).forEach(t=>{const from=t.FromStationID;const to=t.ToStationID;const runTime=Number(t.RunTime)||0;const stopTime=Number(t.StopTime)||0;const cycle=runTime+stopTime;if(!from||!to||cycle<=0)return;const entry={cycle,runTime,stopTime};segments[`${from}->${to}`]=entry;_normSegments[`${normAlignedStationId(from)}->${normAlignedStationId(to)}`]=entry;if(t.FromStationName?.Zh_tw)stationNames[from]={zh:t.FromStationName.Zh_tw};if(t.ToStationName?.Zh_tw)stationNames[to]={zh:t.ToStationName.Zh_tw};});});return{segments,_normSegments,stationNames};}
const TYMC_STATIC_S2S_URL='./s2s_raw/aTYMC.json';
function normalizeSegmentPayload(json){if(!json)return null;if(Array.isArray(json))return convertTdxS2SToSegments(json);const buildNormMap=(mapObj)=>{const normMap={};Object.entries(mapObj).forEach(([segKey,val])=>{const parts=segKey.split('->');if(parts.length===2){normMap[`${normAlignedStationId(parts[0])}->${normAlignedStationId(parts[1])}`]=val;}});return normMap;};if(json.segments&&typeof json.segments==='object'){json._normSegments=buildNormMap(json.segments);}if(json.expressSegments&&typeof json.expressSegments==='object'){json._normExpressSegments=buildNormMap(json.expressSegments);}return json;}
const TMRT_BUILTIN_SEG_DATA=normalizeSegmentPayload(TMRT_BUILTIN_S2S);
alignedCache.syncSegmentsByKey.TMRT_G=TMRT_BUILTIN_SEG_DATA;
async function loadAlignedSegments(lineId){const key=LINE_ID_TO_ALIGNED_KEY[lineId]||(lineId==='TMRT_G'?'TMRT_G':lineId==='A'?'TYMC_A':null);if(!key)return null;if(!alignedCache.segmentsByKey.has(key)){const p=(async()=>{if(lineId==='A'){const localTymc=await fetch(TYMC_STATIC_S2S_URL,{cache:'no-cache'}).then(res=>(res.ok?res.json():null)).catch(()=>null);const parsedLocal=normalizeSegmentPayload(localTymc);if(parsedLocal){alignedCache.syncSegmentsByKey[key]=parsedLocal;return parsedLocal;}}if(LINE_ID_TO_ALIGNED_KEY[lineId]){const manifest=await loadAlignedManifest();const meta=manifest?.lines?.[key];if(meta){const remote=await fetch(`https://raw.githubusercontent.com/maichouyu/metro-live-status/main/aligned/${key}/segments.json`,{cache:'no-cache'}).then(res=>(res.ok?res.json():null)).catch(()=>null);const parsed=normalizeSegmentPayload(remote);if(parsed){alignedCache.syncSegmentsByKey[key]=parsed;return parsed;}}}if(lineId==='TMRT_G'){const localTmrt=await fetch('./TMRT.json',{cache:'no-cache'}).then(res=>(res.ok?res.json():null)).catch(()=>null);const parsedLocal=normalizeSegmentPayload(localTmrt);const resolved=parsedLocal||TMRT_BUILTIN_SEG_DATA;alignedCache.syncSegmentsByKey[key]=resolved;alignedCache.syncSegmentsByKey.TMRT_G=resolved;return resolved;}return null;})();alignedCache.segmentsByKey.set(key,p);}return alignedCache.segmentsByKey.get(key);}
function warmAlignedSegmentsForLine(lineId){loadAlignedSegments(lineId).catch(()=>{});}
function normAlignedStationId(raw){return String(raw||'')
.toUpperCase()
.trim()
.replace(/^([A-Z]+)0+(\d+[A-Z]*)$/,'$1$2');}
function pickTodayDayEntry(days,isoDay,dayInfo=null){if(!Array.isArray(days)||!days.length)return null;const isNatHoliday=Boolean(dayInfo?.isNationalHoliday);const effDay=dayInfo?.effectiveIsoDay||isoDay;if(isNatHoliday&&effDay===7){const holidayBit8=days.find(d=>{const code=String(d.code||'').trim();return /^[01]{8}$/.test(code)&&code[7]==='1';});if(holidayBit8)return holidayBit8;const holidayLabel=days.find(d=>{const text=`${d.label||''} ${d.name||''} ${d.code||''}`.toLowerCase();return /例假|國定|假日|\bholiday(s)?\b/.test(text);});if(holidayLabel)return holidayLabel;}const digit=String(effDay);const bitmaskHit=days.find(d=>{const code=String(d.code||'').trim();return /^[01]{7,8}$/.test(code)&&code[effDay-1]==='1';});if(bitmaskHit)return bitmaskHit;const labelHit=days.find(d=>{const text=`${d.label||''} ${d.name||''} ${d.code||''}`.toLowerCase();if(effDay===6){return /週六|星期六|周六|禮拜六|\bsat(urday)?\b/.test(text);}if(effDay===7){return /週日|星期日|周日|週天|禮拜日|\bsun(day)?\b|例假|假日/.test(text);}return /平日|工作日|一至五|一~五|\bweekday(s)?\b|\bmon(-fri)?\b/.test(text);});if(labelHit)return labelHit;if(effDay===6){const satFallbackHol=days.find(d=>{const text=`${d.label||''} ${d.name||''} ${d.code||''}`.toLowerCase();return /例假|國定|假日|\bholiday(s)?\b/.test(text);});if(satFallbackHol)return satFallbackHol;}const digitHit=days.find(d=>{const code=String(d.code||'').trim();if(/^[01]{7,8}$/.test(code))return false;return code.includes(digit);});if(digitHit)return digitHit;return days[0];}
async function loadAlignedDayTrips(lineId,dayCode=null){const key=LINE_ID_TO_ALIGNED_KEY[lineId];if(!key)return null;const manifest=await loadAlignedManifest();const meta=manifest?.lines?.[key];if(!meta||!Array.isArray(meta.days)||!meta.days.length)return null;const{isoDay,year,dateStr}=getServiceClockNow();const calMap=await loadTaiwanHolidayCalendar(year);const dayInfo=resolveTaiwanDayInfo(year,dateStr,isoDay,calMap);const selectedDay=dayCode
?meta.days.find(d=>d.code===dayCode)||pickTodayDayEntry(meta.days,isoDay,dayInfo)
:pickTodayDayEntry(meta.days,isoDay,dayInfo);if(!selectedDay)return null;const segJson=await loadAlignedSegments(lineId);if(!segJson)return null;const cacheKey=`${key}:${selectedDay.code}`;if(!alignedCache.dayTripsByKey.has(cacheKey)){const p=fetch(`https://raw.githubusercontent.com/maichouyu/metro-live-status/main/aligned/${key}/${selectedDay.code}.json`,{cache:'no-cache'})
.then(res=>(res.ok?res.json():null))
.then(dayJson=>{if(!dayJson)return null;const decoded=decodeDayTrips(dayJson,segJson);return lineId==='A'?patchTymetroAlignedTrips(decoded):joinBrokenTrips(lineId,decoded);})
.catch(()=>null);alignedCache.dayTripsByKey.set(cacheKey,p);}
const trips=await alignedCache.dayTripsByKey.get(cacheKey);const bundle={key,meta,segJson,serviceDate:dateStr,selectedDay,trips:trips||[]};if(!dayCode&&bundle.trips.length>0){alignedCache.syncTodayBundleByLineId[lineId]=bundle;}else if(!dayCode){alignedCache.failedTodayBundleByLineId.add(lineId);}
return bundle;}
function getCalibratedSegmentSecSync(lineId,fromStationId,toStationId,fallbackSec=115,isExpress=false){if(!fromStationId||!toStationId)return fallbackSec;const key=LINE_ID_TO_ALIGNED_KEY[lineId]||(lineId==='TMRT_G'?'TMRT_G':lineId==='A'?'TYMC_A':null);if(!key)return fallbackSec;const nFrom=normLineStationId(lineId,fromStationId);const nTo=normLineStationId(lineId,toStationId);const segData=alignedCache.syncSegmentsByKey[key]||(lineId==='TMRT_G'?TMRT_BUILTIN_SEG_DATA:null);let seg=null;if(lineId==='A'&&isExpress&&(segData?.expressSegments||segData?._normExpressSegments)){seg=segData.expressSegments?.[`${fromStationId}->${toStationId}`]
||segData.expressSegments?.[`${toStationId}->${fromStationId}`]
||segData._normExpressSegments?.[`${nFrom}->${nTo}`]
||segData._normExpressSegments?.[`${nTo}->${nFrom}`];}
if(!seg){seg=segData?.segments?.[`${fromStationId}->${toStationId}`]
||segData?.segments?.[`${toStationId}->${fromStationId}`];if(!seg&&segData?._normSegments){seg=segData._normSegments[`${nFrom}->${nTo}`]
||segData._normSegments[`${nTo}->${nFrom}`];}}
const cycle=Number(seg?.cycle);if(Number.isFinite(cycle)&&cycle>0)return Math.round(cycle);if(lineId==='A'&&((nFrom==='A21'&&nTo==='A22')||(nFrom==='A22'&&nTo==='A21'))){return TYMETRO_A21_A22_SEC;}
return fallbackSec;}
function sumCalibratedTravelSec(lineId,stationList,startIdx,endIdx,fallbackSec=115,isExpress=false){if(!Array.isArray(stationList)||startIdx===endIdx||startIdx<0||endIdx<0)return 0;const step=endIdx>startIdx?1:-1;let total=0;for(let i=startIdx;i!==endIdx;i+=step){const a=stationList[i];const b=stationList[i+step];if(a&&b){total+=getCalibratedSegmentSecSync(lineId,a.id,b.id,fallbackSec,isExpress);}else{total+=fallbackSec;}
}
return total;}
function resolveAlignedTripDirection(line,trip){if(!line||!trip||!Array.isArray(trip.stops)||!trip.stops.length)return'UP';const firstNorm=normAlignedStationId(trip.stops[0][0]);const lastStopNorm=normAlignedStationId(trip.stops[trip.stops.length-1][0]);const destNorm=normAlignedStationId(trip.dest);const fromIdx=line.stations.findIndex(s=>normAlignedStationId(s.id)===firstNorm);const destIdx=destNorm?line.stations.findIndex(s=>normAlignedStationId(s.id)===destNorm):-1;const lastStopIdx=line.stations.findIndex(s=>normAlignedStationId(s.id)===lastStopNorm);const toIdx=destIdx>=0?destIdx:lastStopIdx;if(fromIdx>=0&&toIdx>=0&&fromIdx!==toIdx){return toIdx<fromIdx?'UP':'DOWN';}
if(trip.dest){const cleanDest=normName(trip.dest);if(normName(line.upLabel).includes(cleanDest))return'UP';if(normName(line.downLabel).includes(cleanDest))return'DOWN';}
const rawDir=String(trip.dir??'').toUpperCase().trim();if(rawDir==='0'||rawDir==='UP'||rawDir==='N'||rawDir==='NORTH')return'UP';if(rawDir==='1'||rawDir==='DOWN'||rawDir==='S'||rawDir==='SOUTH')return'DOWN';return'DOWN';}
function getAlignedStationName(line,segJson,stationId){const fromSeg=segJson?.stationNames?.[stationId]?.zh;if(fromSeg)return fromSeg;const fromDb=line?.stations?.find(s=>s.id===stationId)?.name;return fromDb||stationId;}
function normName(str){return String(str||'').replace(/臺/g,'台').replace(/\s+/g,'').trim();}
function buildTrainStableKey(train){if(!train)return null;const no=String(train.trainNo||'').trim();const cs=String(train.consist||'').trim();if((!no||no==='--')&&(!cs||cs==='--')){return`${train.lineId}-uid-${train.uid}`;}
return`${train.lineId}-${no}-${cs}`;}
function normalizeDirection(rawDir,lineId,fromIdx,toIdx,destName){const d=String(rawDir||'').toUpperCase().trim();if(
d==='UP'||
d==='N'||
d==='NORTH'||
d==='0'||
d==='CLOCKWISE'||
d.includes('上行')||
d.includes('北上')||
d.includes('順行')
){return'UP';}
if(
d==='DOWN'||
d==='S'||
d==='SOUTH'||
d==='1'||
d==='COUNTERCLOCKWISE'||
d.includes('下行')||
d.includes('南下')||
d.includes('逆行')
){return'DOWN';}
if(typeof fromIdx==='number'&&typeof toIdx==='number'&&fromIdx>=0&&toIdx>=0&&fromIdx!==toIdx){return toIdx<fromIdx?'UP':'DOWN';}
const line=LINES_DB[lineId];if(line&&destName){const cleanDest=normName(destName);if(normName(line.upLabel).includes(cleanDest))return'UP';if(normName(line.downLabel).includes(cleanDest))return'DOWN';}
return'UP';}
function formatClock(dateObj=new Date()){return dateObj.toTimeString().slice(0,8);}
function formatEtaMinutesLabel(sec){if(sec==null||isNaN(sec))return'--';const safe=Math.max(0,Math.round(Number(sec)));if(safe<=30)return'預計即將到站';const mins=Math.ceil(safe/60);return`預計 ${mins} 分鐘後到站`;}
function parseEtaTextSec(txt){if(!txt)return null;const s=String(txt).trim();if(/進站中|即將進站|列車進站中|即將到站/.test(s))return 0;const ms=s.match(/(\d+)\s*分\s*(\d+)\s*秒/);if(ms)return parseInt(ms[1],10)*60+parseInt(ms[2],10);const mOnly=s.match(/(\d+)\s*分/);if(mOnly)return parseInt(mOnly[1],10)*60;const sOnly=s.match(/(\d+)\s*秒/);if(sOnly)return parseInt(sOnly[1],10);const colon=s.match(/^(\d{1,2}):(\d{2})$/);if(colon)return parseInt(colon[1],10)*60+parseInt(colon[2],10);return null;}
function formatCountdown(sec){if(sec==null||isNaN(sec))return'--';const safe=Math.max(0,Math.floor(Number(sec)));if(safe<=15)return'進站中';const m=Math.floor(safe/60);const s=safe%60;return m>0?`${m}分${String(s).padStart(2,'0')}秒`:`${s}秒`;}
function formatMmSs(sec){if(sec==null||isNaN(sec))return'--:--';const safe=Math.max(0,Math.floor(Number(sec)));const m=Math.floor(safe/60);const s=safe%60;return`${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}`;}
function parseCountdownSec(countdownSec,countdownTime){if(countdownSec!=null&&countdownSec!==''&&!isNaN(Number(countdownSec))){return Math.max(0,Math.round(Number(countdownSec)));}
if(typeof countdownTime==='string'&&/^\d{1,2}:\d{2}$/.test(countdownTime.trim())){const[mm,ss]=countdownTime.trim().split(':').map(Number);return mm*60+ss;}
return null;}
function parseScheduleTimeToTodayMs(hhmmss,delaySec=0){if(!hhmmss||typeof hhmmss!=='string')return null;const m=hhmmss.trim().match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);if(!m)return null;const now=new Date();const target=new Date(
now.getFullYear(),now.getMonth(),now.getDate(),Number(m[1]),Number(m[2]),Number(m[3]||0)
);if(target.getTime()-now.getTime()<-12*3600*1000){target.setDate(target.getDate()+1);}
return target.getTime()+(Number(delaySec)||0)*1000;}
const countdownAnchorCache=new Map();function resolveSmoothCountdownTargetTs(cacheKey,rawApiSec,nowMs=Date.now()){if(rawApiSec==null||isNaN(rawApiSec))return null;const sec=Math.max(0,Math.round(Number(rawApiSec)));if(!cacheKey)return nowMs+sec*1000;const prev=countdownAnchorCache.get(cacheKey);if(!prev||(nowMs-prev.lastSeenMs)>90000){const targetTs=nowMs+sec*1000;countdownAnchorCache.set(cacheKey,{lastRawApiSec:sec,targetTs,lastChangeMs:nowMs,lastSeenMs:nowMs
});if(countdownAnchorCache.size>600){for(const[k,v]of countdownAnchorCache.entries()){if(nowMs-v.lastSeenMs>120000)countdownAnchorCache.delete(k);}
}
return targetTs;}
prev.lastSeenMs=nowMs;if(sec===prev.lastRawApiSec){if(nowMs-prev.lastChangeMs>55000){prev.targetTs=nowMs+sec*1000;prev.lastChangeMs=nowMs;}
return prev.targetTs;}
prev.lastRawApiSec=sec;prev.lastChangeMs=nowMs;prev.targetTs=nowMs+sec*1000;return prev.targetTs;}
function getLiveCountdownSec(train){if(!train||train.countdownTargetTs==null)return null;return Math.max(0,Math.round((train.countdownTargetTs-Date.now())/1000));}
function tickLiveCountdownDom(){const now=Date.now();document.querySelectorAll('[data-eta-ts]').forEach(el=>{const ts=Number(el.dataset.etaTs);if(!ts||isNaN(ts))return;const remSec=Math.max(0,Math.round((ts-now)/1000));const mode=el.dataset.etaMode||'countdown';if(mode==='mmss'){el.textContent=formatMmSs(remSec);}else if(mode==='btc-pill'){if(remSec<=0){el.textContent=formatStoppedAtStation(el.dataset.etaStation||'');}else{const stEl=el.querySelector('strong');if(stEl)stEl.textContent=formatMmSs(remSec);else el.innerHTML=`距 ${el.dataset.etaStation||''} <strong>${formatMmSs(remSec)}</strong>`;}}else if(mode==='tmrt-dwell'){if(remSec<=0){el.textContent='即將離站';}else{const stEl=el.querySelector('strong');if(stEl)stEl.textContent=formatMmSs(remSec);else el.innerHTML=`${formatStoppedAtStation(el.dataset.etaStation||'')} · <strong>${formatMmSs(remSec)}</strong> 後離站`;}}else if(mode==='eta-minutes'){el.textContent=formatEtaMinutesLabel(remSec);}else{el.textContent=formatCountdown(remSec);}
if(el.dataset.etaImminent==='1'){el.classList.toggle('imminent',remSec<=45);}
});}
function formatDelayBadge(delaySec){if(delaySec==null||isNaN(delaySec))return'';const d=Math.round(Number(delaySec));if(Math.abs(d)<=10)return'<span class="delay-tag ontime">準點</span>';if(d>10)return`<span class="delay-tag late">晚 ${d}秒</span>`;return`<span class="delay-tag early">早 ${Math.abs(d)}秒</span>`;}
function isOutOfServiceTrain(item){if(!item)return true;if(item.isOos===true||item.isOOS===true||item.isOutOfService===true)return true;const status=String(item.TrainStatus||item.trainStatus||item.status||'').toUpperCase().trim();if(
status==='OOS'||
status.includes('OUT_OF_SERVICE')||
status.includes('回送')||
status.includes('不載客')||
status.includes('清客')
){return true;}
const dest=String(item.destination||'').trim();if(!dest||dest==='--'||/回送|不載客|清客|OOS/i.test(dest)){return true;}
return false;}
function isTymetroTrainStoppingAt(item,stationId){if(!item||!stationId)return false;const targetId=String(stationId).toUpperCase().trim();const rawType=String(
item.rawCarType||(String(item.serviceType||'').includes('直達')?'EXP':'COM')
).toUpperCase().trim();if(rawType!=='EXP')return true;if(Array.isArray(item.stopStationIds)&&item.stopStationIds.length>0){return item.stopStationIds.some(id=>String(id).toUpperCase().trim()===targetId);}
return TYMETRO_EXP_STATIONS.has(targetId);}
async function fetchWithTimeout(url){const controller=new AbortController();const timer=setTimeout(()=>controller.abort(),FETCH_TIMEOUT_MS);const t0=performance.now();try{const res=await fetch(url,{signal:controller.signal,cache:'no-store'});if(!res.ok)throw new Error(`HTTP ${res.status}`);const json=await res.json();return{ok:true,data:json,latency:Math.round(performance.now()-t0)};}finally{clearTimeout(timer);}
}
function normalizeTrtcTrains(payload){const list=Array.isArray(payload)?payload:(payload?.trains||[]);const fetchedAtMs=Date.now();return list.map((t,idx)=>{const lineId=String(t.line||'').toUpperCase();const line=LINES_DB[lineId];if(!line)return null;const preferredName=t.targetStation||t.stationName;let stIdx=preferredName
?line.stations.findIndex(s=>normName(s.name)===normName(preferredName))
:-1;if(stIdx<0&&t.stationId){stIdx=line.stations.findIndex(s=>s.id===t.stationId);}
const matchedStation=stIdx>=0?line.stations[stIdx]:null;const dir=normalizeDirection(t.direction,lineId,stIdx,null,t.destination);const rawStatus=String(t.status||'').trim();const statusLower=rawStatus.toLowerCase();const cdSec=parseCountdownSec(t.countdownSec,t.countdownTime);const isAtStation=
(cdSec!=null&&cdSec<=20)||
rawStatus.includes('進站')||
rawStatus.includes('停靠')||
rawStatus.includes('折返')||
rawStatus.includes('待發');const isMoving=
!isAtStation&&
(statusLower.includes('transit')||
statusLower.includes('approach')||
statusLower.includes('run')||
statusLower==='1'||
rawStatus.includes('行駛')||
(cdSec!=null&&cdSec>20));const stationId=matchedStation?matchedStation.id:(t.stationId||'');const stationName=matchedStation?matchedStation.name:(t.stationName||'');const targetStation=stationName;return{uid:t.uid||`trtc-${lineId}-${t.trainNo||t.consist||idx}`,source:'trtc',lineId,hasTrainNumber:t.hasTrainNumber!==false,trainNo:t.trainNo||'--',consist:t.consist||'--',carType:t.carType||'',serviceType:t.serviceType||'',exactSource:t.exactSource||'',direction:dir,directionLabel:t.directionLabel||'',destinationKnown:Boolean(t.destination),destination:t.destination||(dir==='UP'?line.upLabel.replace('往 ',''):line.downLabel.replace('往 ','')),stationId,stationName,targetStation,countdownSec:cdSec,countdownTime:t.countdownTime||(cdSec!=null?formatMmSs(cdSec):''),countdownTargetTs:resolveSmoothCountdownTargetTs(
`trtc:${lineId}:${t.uid||t.trainNo||t.consist||idx}:${stationId}`,cdSec,fetchedAtMs
),statusText:rawStatus||(isAtStation?'進站中':'行駛中'),isInSegment:isMoving,progressRatio:isMoving?0.5:0,loads:Array.isArray(t.loads)?t.loads:null,updatedAt:t.updatedAt||''
};}).filter(Boolean);}
function normalizeNtmetroTrains(payload){const list=Array.isArray(payload)?payload:(payload?.trains||[]);const fetchedAtMs=Date.now();return list.map((t,idx)=>{const lineId=String(t.line||'').toUpperCase();const line=LINES_DB[lineId];if(!line)return null;const stIdx=line.stations.findIndex(s=>s.id===t.stationId||normName(s.name)===normName(t.stationName));const dir=normalizeDirection(t.direction,lineId,stIdx,null,t.destination);const rawRatio=typeof t.progressRatio==='number'?Math.max(0,Math.min(1,t.progressRatio)):0;const rawStatus=String(t.status||'').trim();const isMoving=
rawRatio>0.08||
rawStatus.includes('行駛')||
rawStatus.toLowerCase().includes('transit');const clampedRatio=isMoving?Math.max(0.45,Math.min(0.55,rawRatio>0.08?rawRatio:0.5)):0;const cdSec=typeof t.etaSeconds==='number'&&!isNaN(t.etaSeconds)
?Math.max(0,Math.round(t.etaSeconds))
:parseCountdownSec(t.countdownSec,t.countdownTime);const resolvedStationId=t.stationId||(stIdx>=0?line.stations[stIdx].id:'');const resolvedStationName=t.stationName||(stIdx>=0?line.stations[stIdx].name:'');const targetStationId=t.targetStationId||resolvedStationId;const targetStationName=t.targetStation||resolvedStationName;return{uid:t.uid||`ntmetro-${lineId}-${t.trainNo||t.consist||idx}`,source:'ntmetro',lineId,branch:t.branch||'',trainNo:t.trainNo||'--',consist:t.consist||'--',direction:dir,destinationKnown:Boolean(t.destination),destination:t.destination||(dir==='UP'?line.upLabel.replace('往 ',''):line.downLabel.replace('往 ','')),stationId:resolvedStationId,stationName:resolvedStationName,targetStationId,targetStation:targetStationName,countdownSec:cdSec,countdownTime:cdSec!=null?formatMmSs(cdSec):'',countdownTargetTs:resolveSmoothCountdownTargetTs(
`ntmetro:${lineId}:${t.uid||t.trainNo||t.consist||idx}:${targetStationId||resolvedStationId}`,cdSec,fetchedAtMs
),statusText:rawStatus||(isMoving?'站間行駛中':'進站 / 停靠中'),isInSegment:isMoving,progressRatio:clampedRatio,loads:Array.isArray(t.loads)?t.loads:null
};}).filter(Boolean);}
function normalizeTymetroTrains(payload){const list=Array.isArray(payload)?payload:(payload?.trains||[]);const line=LINES_DB.A;return list.map((t,idx)=>{const rawType=String(t.rawCarType||(String(t.serviceType||'').includes('直達')?'EXP':'COM')).toUpperCase();const stIdx=line.stations.findIndex(s=>s.id===t.stationId||normName(s.name)===normName(t.stationName));const dir=normalizeDirection(t.direction,'A',stIdx,null,t.destination);const statusStr=String(t.status||'').toLowerCase();const isAtStation=
statusStr.includes('停靠')||
statusStr.includes('待發')||
statusStr.includes('進站');const isMoving=
!isAtStation&&
(statusStr.includes('transit')||
statusStr.includes('approach')||
statusStr.includes('moving')||
statusStr.includes('行駛')||
String(t.stationName||'').includes('→'));return{uid:t.uid||`tymetro-A-${t.trainNo||t.consist||idx}`,source:'tymetro',lineId:'A',trainNo:t.trainNo||'--',consist:t.consist||'--',rawCarType:rawType,carType:t.carType||'',serviceType:t.serviceType||(rawType==='EXP'?'直達車':'普通車'),isOos:Boolean(t.isOos||t.isOOS),TrainStatus:t.TrainStatus||t.trainStatus||t.status||'',stopStationIds:Array.isArray(t.stopStationIds)?t.stopStationIds:null,direction:dir,destinationKnown:Boolean(t.destination),destination:t.destination||'',stationId:t.stationId||(stIdx>=0?line.stations[stIdx].id:''),stationName:t.stationName||(stIdx>=0?line.stations[stIdx].name:''),statusText:t.status||(isMoving?'站間行駛中':'停靠／待發中'),isInSegment:isMoving,progressRatio:isMoving?0.5:0,loads:Array.isArray(t.loads)?t.loads:null
};}).filter(Boolean);}
const TMRT_DWELL_TTL_MS=5*60*1000;
const tmrtDwellStateMap=new Map();
function getTmrtDwellKey(trainNo,uid,dir){const hasNo=trainNo&&trainNo!=='--';return`TMRT_G|${dir}|${hasNo?'no:'+trainNo:'uid:'+uid}`;}
function getTmrtSegmentInfoSync(fromStationId,toStationId){if(!fromStationId||!toStationId)return null;const segData=alignedCache.syncSegmentsByKey.TMRT_G||TMRT_BUILTIN_SEG_DATA;if(!segData)return null;const nFrom=normLineStationId('TMRT_G',fromStationId);const nTo=normLineStationId('TMRT_G',toStationId);return segData.segments?.[`${fromStationId}->${toStationId}`]||segData._normSegments?.[`${nFrom}->${nTo}`]||null;}
function getTmrtNextStationIdx(line,idx,dir){if(!line||idx<0)return-1;const nextIdx=dir==='UP'?idx-1:idx+1;return(nextIdx>=0&&nextIdx<line.stations.length)?nextIdx:-1;}
function getTmrtStationDwellInfo(line,stationIdx,dir){if(!line||stationIdx<0||stationIdx>=line.stations.length)return{stopTime:0,nextSt:null,nextRunTime:90};const nextIdx=getTmrtNextStationIdx(line,stationIdx,dir);if(nextIdx<0)return{stopTime:0,nextSt:null,nextRunTime:0};const st=line.stations[stationIdx];const nextSt=line.stations[nextIdx];const seg=getTmrtSegmentInfoSync(st.id,nextSt.id);return{stopTime:seg&&Number.isFinite(Number(seg.stopTime))?Math.max(0,Math.round(Number(seg.stopTime))):25,nextSt,nextRunTime:seg&&Number.isFinite(Number(seg.runTime))&&Number(seg.runTime)>0?Math.round(Number(seg.runTime)):90};}
function syncTmrtGuardSnapshot(train){const line=LINES_DB.TMRT_G;const keyInfo=getMonotonicTrainKey(train);const posInfo=getTrainMonotonicPos(train,line);if(!keyInfo||!posInfo)return;trainPosGuardMap.set(keyInfo.key,{sourceKey:'tmrt',pos:posInfo.pos,snapshot:pickGuardSnapshot(train),lastSeenMs:Date.now()});}
function tickTmrtDwellTransitions(){const list=state.trainsBySource.tmrt;if(!Array.isArray(list)||!list.length)return;const line=LINES_DB.TMRT_G;const nowMs=Date.now();let changed=false;for(const t of list){if(!t||t.source!=='tmrt')continue;const dKey=getTmrtDwellKey(t.trainNo,t.uid,t.direction);let dState=tmrtDwellStateMap.get(dKey);if(t.isDwelling&&t.dwellUntilTs&&nowMs>=t.dwellUntilTs){const dwelledId=t.stationId;const nextId=dState?.dwellNextId||t.toStationId||'';const nextName=dState?.dwellNextName||t.toStationName||'';const nextRunTime=dState?.dwellNextRunTime||90;const nextEtaTs=(dState?.pendingEtaTargetTs&&dState.pendingEtaTargetTs>nowMs)?dState.pendingEtaTargetTs:(nowMs+nextRunTime*1000);const remSec=Math.max(0,Math.round((nextEtaTs-nowMs)/1000));t.isDwelling=false;t.dwellUntilTs=null;t.isInSegment=Boolean(nextId);t.progressRatio=t.isInSegment?0.5:0;t.toStationId=nextId;t.toStationName=nextName;t.etaTargetTs=t.isInSegment?nextEtaTs:null;t.statusText=nextName?`距 ${nextName} ${formatMmSs(remSec)}`:'行駛中';if(dState){dState.lastDwelledStationId=dwelledId;dState.lastDwelledAtMs=nowMs;dState.dwellingStationId=null;dState.dwellUntilTs=0;dState.pendingEtaTargetTs=null;dState.lastSeenMs=nowMs;}syncTmrtGuardSnapshot(t);changed=true;}else if(!t.isDwelling&&t.isInSegment&&t.etaTargetTs!=null&&nowMs>=t.etaTargetTs){const toIdx=line.stations.findIndex(s=>s.id===t.toStationId||normName(s.name)===normName(t.toStationName));if(toIdx>=0){const arrivedSt=line.stations[toIdx];const info=getTmrtStationDwellInfo(line,toIdx,t.direction);t.stationId=arrivedSt.id;t.stationName=arrivedSt.name;t.isInSegment=false;t.progressRatio=0;t.isDwelling=true;t.etaTargetTs=null;t.statusText=formatStoppedAtStation(arrivedSt.name);if(!dState){dState={lastSeenMs:nowMs,lastFromId:t.stationId,lastToId:arrivedSt.id,dwellingStationId:null,dwellUntilTs:0,dwellNextId:'',dwellNextName:'',dwellNextRunTime:90,pendingEtaTargetTs:null,lastDwelledStationId:null,lastDwelledAtMs:0};tmrtDwellStateMap.set(dKey,dState);}dState.lastSeenMs=nowMs;if(info.stopTime>0&&info.nextSt){t.dwellUntilTs=nowMs+info.stopTime*1000;t.toStationId=info.nextSt.id;t.toStationName=info.nextSt.name;dState.dwellingStationId=arrivedSt.id;dState.dwellUntilTs=t.dwellUntilTs;dState.dwellNextId=info.nextSt.id;dState.dwellNextName=info.nextSt.name;dState.dwellNextRunTime=info.nextRunTime;dState.pendingEtaTargetTs=null;}else{t.dwellUntilTs=null;t.toStationId='';t.toStationName='';dState.dwellingStationId=null;dState.dwellUntilTs=0;dState.lastDwelledStationId=arrivedSt.id;dState.lastDwelledAtMs=nowMs;}syncTmrtGuardSnapshot(t);changed=true;}}}if(changed&&state.activeLineId==='TMRT_G'){renderTrack();syncOpenOverlays();}}
function normalizeTmrtTrains(payload){const list=Array.isArray(payload)?payload:(payload?.trains||[]);const line=LINES_DB.TMRT_G;const fetchedAtMs=Date.now();for(const[k,v]of tmrtDwellStateMap){if(fetchedAtMs-v.lastSeenMs>TMRT_DWELL_TTL_MS)tmrtDwellStateMap.delete(k);}return list.map((t,idx)=>{const fromIdx=line.stations.findIndex(s=>s.id===t.fromStationCode||s.num===t.fromStationCode);const toIdx=line.stations.findIndex(s=>s.id===t.toStationCode||s.num===t.toStationCode||normName(s.name)===normName(t.toStationName));const dir=normalizeDirection(t.direction,'TMRT_G',fromIdx,toIdx,t.destination);const anchorIdx=fromIdx>=0?fromIdx:toIdx;const isApproaching=String(t.status||'').toLowerCase().includes('approach')||(fromIdx>=0&&toIdx>=0&&fromIdx!==toIdx);const etaSec=parseEtaTextSec(t.etaText);const fromId=fromIdx>=0?line.stations[fromIdx].id:'';const toId=toIdx>=0?line.stations[toIdx].id:'';const uid=t.uid||`tmrt-G-${t.tripNumber||idx}`;const trainNo=t.tripNumber||'--';const etaTargetTs=etaSec!=null?resolveSmoothCountdownTargetTs(`tmrt:TMRT_G:${t.uid||t.tripNumber||idx}:${toId||t.toStationName||''}`,etaSec,fetchedAtMs):null;const dKey=getTmrtDwellKey(trainNo,uid,dir);let dState=tmrtDwellStateMap.get(dKey);if(!dState){dState={lastSeenMs:fetchedAtMs,lastFromId:'',lastToId:'',dwellingStationId:null,dwellUntilTs:0,dwellNextId:'',dwellNextName:'',dwellNextRunTime:90,pendingEtaTargetTs:null,lastDwelledStationId:null,lastDwelledAtMs:0};tmrtDwellStateMap.set(dKey,dState);}dState.lastSeenMs=fetchedAtMs;const baseTrain={uid,source:'tmrt',lineId:'TMRT_G',trainNo,consist:t.platformNote||'中捷綠線編組',direction:dir,destinationKnown:Boolean(t.destination),destination:t.destination||(dir==='UP'?'北屯總站':'高鐵台中站'),stationId:anchorIdx>=0?line.stations[anchorIdx].id:'',stationName:anchorIdx>=0?line.stations[anchorIdx].name:(t.toStationName||''),toStationId:toId,toStationName:t.toStationName||'',etaText:t.etaText||'',etaTargetTs,platformNote:t.platformNote||'',statusText:t.etaText?`距 ${t.toStationName||'下一站'} ${t.etaText}`:'行駛中',isInSegment:isApproaching,progressRatio:isApproaching?0.5:0,isDwelling:false,dwellUntilTs:null,upcomingStops:Array.isArray(t.upcomingStops)?t.upcomingStops:[],loads:null};
if(dState.dwellingStationId&&fetchedAtMs<dState.dwellUntilTs){if(fromId===dState.dwellingStationId&&toId&&toId===dState.dwellNextId&&etaTargetTs){dState.pendingEtaTargetTs=etaTargetTs;}const dwellSt=line.stations.find(s=>s.id===dState.dwellingStationId);return{...baseTrain,stationId:dState.dwellingStationId,stationName:dwellSt?dwellSt.name:baseTrain.stationName,toStationId:dState.dwellNextId||'',toStationName:dState.dwellNextName||'',etaTargetTs:null,statusText:formatStoppedAtStation(dwellSt?dwellSt.name:baseTrain.stationName),isInSegment:false,progressRatio:0,isDwelling:true,dwellUntilTs:dState.dwellUntilTs};}
if(dState.dwellingStationId&&fetchedAtMs>=dState.dwellUntilTs){const finishedId=dState.dwellingStationId;const nextId=dState.dwellNextId;const nextName=dState.dwellNextName;const nextRunTime=dState.dwellNextRunTime||90;const pendingTs=dState.pendingEtaTargetTs;const finishedUntilTs=dState.dwellUntilTs;dState.lastDwelledStationId=finishedId;dState.lastDwelledAtMs=fetchedAtMs;dState.dwellingStationId=null;dState.dwellUntilTs=0;dState.pendingEtaTargetTs=null;if(toId===finishedId&&nextId){const fallbackEtaTs=(pendingTs&&pendingTs>fetchedAtMs)?pendingTs:(finishedUntilTs+nextRunTime*1000);const remSec=Math.max(0,Math.round((fallbackEtaTs-fetchedAtMs)/1000));const finishedSt=line.stations.find(s=>s.id===finishedId);dState.lastFromId=finishedId;dState.lastToId=nextId;return{...baseTrain,stationId:finishedId,stationName:finishedSt?finishedSt.name:baseTrain.stationName,toStationId:nextId,toStationName:nextName,etaTargetTs:fallbackEtaTs,statusText:nextName?`距 ${nextName} ${formatMmSs(remSec)}`:'行駛中',isInSegment:true,progressRatio:0.5,isDwelling:false,dwellUntilTs:null};}}
let triggerDwellIdx=-1;let triggerDwellSec=0;let triggerPendingTs=null;
if(toIdx>=0&&etaSec!=null&&etaSec<=0&&dState.lastDwelledStationId!==toId){const info=getTmrtStationDwellInfo(line,toIdx,dir);triggerDwellIdx=toIdx;triggerDwellSec=info.stopTime;}else if(fromIdx>=0&&toIdx>=0&&fromIdx!==toIdx&&dState.lastDwelledStationId!==fromId){const seg=getTmrtSegmentInfoSync(fromId,toId);const info=getTmrtStationDwellInfo(line,fromIdx,dir);const jumpedFromPrev=Boolean(dState.lastToId&&dState.lastToId===fromId);if(info.stopTime>0){if(seg&&seg.runTime>0&&etaSec!=null&&etaSec>seg.runTime+2){triggerDwellIdx=fromIdx;triggerDwellSec=Math.min(info.stopTime,Math.max(3,Math.round(etaSec-seg.runTime)));triggerPendingTs=etaTargetTs;}else if(jumpedFromPrev&&(etaSec==null||!seg||!seg.runTime||etaSec>=seg.runTime-5)){triggerDwellIdx=fromIdx;triggerDwellSec=info.stopTime;triggerPendingTs=etaTargetTs;}}}
dState.lastFromId=fromId;dState.lastToId=toId;
if(triggerDwellIdx>=0){const dwellSt=line.stations[triggerDwellIdx];const info=getTmrtStationDwellInfo(line,triggerDwellIdx,dir);if(triggerDwellSec>0&&info.nextSt){const dwellUntilTs=fetchedAtMs+triggerDwellSec*1000;dState.dwellingStationId=dwellSt.id;dState.dwellUntilTs=dwellUntilTs;dState.dwellNextId=info.nextSt.id;dState.dwellNextName=info.nextSt.name;dState.dwellNextRunTime=info.nextRunTime;dState.pendingEtaTargetTs=triggerPendingTs;return{...baseTrain,stationId:dwellSt.id,stationName:dwellSt.name,toStationId:info.nextSt.id,toStationName:info.nextSt.name,etaTargetTs:null,statusText:formatStoppedAtStation(dwellSt.name),isInSegment:false,progressRatio:0,isDwelling:true,dwellUntilTs};}else{dState.lastDwelledStationId=dwellSt.id;dState.lastDwelledAtMs=fetchedAtMs;return{...baseTrain,stationId:dwellSt.id,stationName:dwellSt.name,toStationId:'',toStationName:'',etaTargetTs:null,statusText:formatStoppedAtStation(dwellSt.name),isInSegment:false,progressRatio:0,isDwelling:true,dwellUntilTs:null};}}
return baseTrain;}).filter(Boolean);}
function normalizeKmrtStationCode(raw){return String(raw||'')
.toUpperCase()
.trim()
.replace(/^([A-Z]+)0+(\d+[A-Z]*)$/,'$1$2');}
function cleanKmrtLiveryName(raw){const s=String(raw||'').trim();if(!s)return'';return s.includes('|')?s.split('|').pop().trim():s;}
function normalizeKmrtTrains(payload){const list=Array.isArray(payload)?payload:(payload?.trains||[]);const liveryMap=new Map();const specialList=payload?.summary?.specialLiveries;if(Array.isArray(specialList)){specialList.forEach(item=>{const lCode=String(item?.line||'').toUpperCase().trim();const tId=String(item?.trainId||'').trim();const cleanName=cleanKmrtLiveryName(item?.name);if(lCode&&tId&&cleanName){liveryMap.set(`${lCode}:${tId}`,cleanName);liveryMap.set(`${lCode}:${tId.replace(/^0+/,'')}`,cleanName);}
});}
return list.map((t,idx)=>{if(!t||t.isOutOfService===true)return null;const rawLine=String(t.line||'').toUpperCase().trim();const sys=String(t.system||'').toUpperCase().trim();const lineId=rawLine==='R'
?'KMRT_R'
:rawLine==='O'
?'KMRT_O'
:(rawLine==='C'||rawLine==='KLRT'||sys==='KLRT')
?'KMRT_C'
:null;const line=LINES_DB[lineId];if(!line)return null;const trainId=String(t.trainId??t.trainNo??'').trim();const stCode=normalizeKmrtStationCode(t.station||t.stationId||t.fromStation);const fromCode=normalizeKmrtStationCode(t.fromStation);const toCode=normalizeKmrtStationCode(t.toStation);const stIdx=line.stations.findIndex(
s=>normalizeKmrtStationCode(s.id)===stCode||(t.stationName&&normName(s.name)===normName(t.stationName))
);const fromIdx=fromCode?line.stations.findIndex(s=>normalizeKmrtStationCode(s.id)===fromCode):-1;const toIdx=toCode?line.stations.findIndex(s=>normalizeKmrtStationCode(s.id)===toCode):-1;const rawLabel=String(t.directionLabel||'').trim();const cleanedDestFromLabel=rawLabel
.replace(/^往\s*/,'')
.replace(/\s*\([A-Z0-9]+\)\s*$/i,'')
.trim();const dir=normalizeDirection(
t.direction||rawLabel,lineId,fromIdx>=0?fromIdx:stIdx,toIdx>=0?toIdx:null,cleanedDestFromLabel||t.destination
);const statusStr=String(t.status||'').toLowerCase().trim();const hasDistinctSegment=fromIdx>=0&&toIdx>=0&&fromIdx!==toIdx;const isAtStation=statusStr==='at_station'||String(t.rawStatus||'')==='2';const isMoving=
!isAtStation&&
(hasDistinctSegment||
statusStr.includes('transit')||
statusStr.includes('approach')||
statusStr.includes('run')||
statusStr.includes('moving')||
String(t.rawStatus||'')==='1');const anchorIdx=fromIdx>=0?fromIdx:stIdx;const anchorStation=anchorIdx>=0?line.stations[anchorIdx]:null;const toStationObj=toIdx>=0?line.stations[toIdx]:null;let destination=cleanedDestFromLabel||t.destination||'';if(!destination||destination==='順行'||destination==='逆行'){destination=dir==='UP'?line.upLabel.replace(/^往\s*/,''):line.downLabel.replace(/^往\s*/,'');}
const rawLivery=cleanKmrtLiveryName(t.livery||t.specialName)||
liveryMap.get(`${rawLine}:${trainId}`)||
liveryMap.get(`${rawLine}:${trainId.replace(/^0+/,'')}`)||
'';const gpsClock=typeof t.gpsTime==='string'&&t.gpsTime.includes('T')
?t.gpsTime.split('T')[1].slice(0,8)
:'';let statusText=isMoving?'行駛中':'停靠 / 進站中';if(isMoving&&hasDistinctSegment&&toStationObj){statusText=`行駛中 · 往 ${toStationObj.name}`;}
if(gpsClock){statusText+=` (${gpsClock})`;}
return{uid:t.uid||`kmrt-${lineId}-${trainId||idx}`,source:'kmrt',systemCode:String(t.system||(lineId==='KMRT_C'?'KLRT':'KMRT')).toUpperCase(),lineId,trainNo:trainId||'--',consist:t.consist||'--',isThemed:Boolean(t.isThemed||t.special||t.painted||rawLivery),liveryName:rawLivery,direction:dir,destination,stationId:anchorStation?anchorStation.id:stCode,stationName:anchorStation?anchorStation.name:(t.stationName||stCode),statusText,isInSegment:isMoving,progressRatio:isMoving?0.5:0,loads:Array.isArray(t.loads)?t.loads:null,updatedAt:gpsClock
};}).filter(Boolean);}
const trainPosGuardMap=new Map();const TRAIN_POS_GUARD_TTL_MS=5*60*1000;function getMonotonicTrainKey(train){if(!train)return null;const hasNo=train.trainNo&&train.trainNo!=='--';const hasConsist=
train.consist&&
train.consist!=='--'&&
train.source!=='tmrt'&&
!String(train.consist).includes('編組');const idToken=
(train.source==='kmrt'||train.source==='tmrt')
?(hasNo?`no:${train.trainNo}`:(hasConsist?`cs:${train.consist}`:null))
:(hasConsist?`cs:${train.consist}`:(hasNo?`no:${train.trainNo}`:null));if(!idToken)return null;return{key:`${train.lineId}|${train.direction}|${idToken}`,oppositeKey:`${train.lineId}|${train.direction==='UP'?'DOWN':'UP'}|${idToken}`
};}
function getTrainMonotonicPos(train,line){if(!line||!train)return null;const isTrtc=train.source==='trtc';const isSeg=Boolean(train.isInSegment)&&(train.progressRatio||0)>0.05;if(line.isYBranched){let inRight=findStationIndexInList(line.branchRight,train)>=0;if(!inRight){const dest=normName(train.destination||'');const branchStr=String(train.branch||'');inRight=dest.includes('蘆洲')||dest.includes('漁人碼頭')||branchStr.includes('藍海');}
const route=inRight
?[...line.branchRight,...line.trunkStations]
:[...line.branchLeft,...line.trunkStations];const idx=findStationIndexInList(route,train);if(idx<0)return null;const maxIdx=route.length-1;const distFromEnd=maxIdx-idx;if(train.direction==='UP'){const raw=isTrtc
?(isSeg?distFromEnd-0.5:distFromEnd)
:(isSeg?distFromEnd+0.5:distFromEnd);return{pos:Math.max(0,Math.min(maxIdx,raw)),size:route.length,isCircular:false};}
const negPos=-distFromEnd;const raw=isTrtc
?(isSeg?negPos-0.5:negPos)
:(isSeg?negPos+0.5:negPos);return{pos:Math.max(-maxIdx,Math.min(0,raw)),size:route.length,isCircular:false};}
const route=train.direction==='UP'?[...line.stations].reverse():line.stations;const idx=findStationIndexInList(route,train);if(idx<0)return null;const N=route.length;const raw=isTrtc?(isSeg?idx-0.5:idx):(isSeg?idx+0.5:idx);if(line.isCircular){return{pos:((raw%N)+N)%N,size:N,isCircular:true};}
return{pos:Math.max(0,Math.min(N-1,raw)),size:N,isCircular:false};}
function pickGuardSnapshot(t){return{stationId:t.stationId,stationName:t.stationName,targetStation:t.targetStation,targetStationId:t.targetStationId,toStationId:t.toStationId,toStationName:t.toStationName,branch:t.branch,isInSegment:t.isInSegment,progressRatio:t.progressRatio,statusText:t.statusText,countdownSec:t.countdownSec,countdownTime:t.countdownTime,countdownTargetTs:t.countdownTargetTs,etaText:t.etaText,etaTargetTs:t.etaTargetTs,isDwelling:t.isDwelling,dwellUntilTs:t.dwellUntilTs,upcomingStops:t.upcomingStops
};}
function applyMonotonicGuard(trains,sourceKey){const nowMs=Date.now();const result=trains.map(t=>{const line=LINES_DB[t.lineId];const keyInfo=getMonotonicTrainKey(t);const posInfo=getTrainMonotonicPos(t,line);if(!keyInfo||!posInfo)return t;trainPosGuardMap.delete(keyInfo.oppositeKey);const prev=trainPosGuardMap.get(keyInfo.key);if(!prev||(nowMs-prev.lastSeenMs)>TRAIN_POS_GUARD_TTL_MS){trainPosGuardMap.set(keyInfo.key,{sourceKey,pos:posInfo.pos,snapshot:pickGuardSnapshot(t),lastSeenMs:nowMs
});return t;}
prev.lastSeenMs=nowMs;let isBackward=false;let isSamePos=false;if(posInfo.isCircular){const N=posInfo.size;const forwardDelta=((posInfo.pos-prev.pos)%N+N)%N;isSamePos=forwardDelta===0;isBackward=forwardDelta>N/2;}else{isSamePos=posInfo.pos===prev.pos;isBackward=posInfo.pos<prev.pos;}
const isHoldCorrection=t.source==='trtc'&&String(t.statusText||'').includes('待發');if(isBackward&&!isHoldCorrection){return{...t,...prev.snapshot,_posClamped:true
};}
const nextSnap=pickGuardSnapshot(t);if(isSamePos&&t.isInSegment&&prev.snapshot.isInSegment){nextSnap.progressRatio=Math.max(prev.snapshot.progressRatio||0,t.progressRatio||0);}
prev.pos=posInfo.pos;prev.snapshot=nextSnap;return{...t,progressRatio:nextSnap.progressRatio};});for(const[k,v]of trainPosGuardMap){if(v.sourceKey===sourceKey&&(nowMs-v.lastSeenMs)>TRAIN_POS_GUARD_TTL_MS){trainPosGuardMap.delete(k);}
}
return result;}
const SHORT_TURN_HIDE_DELAY_MS=75*1000;
const SHORT_TURN_RECORD_TTL_MS=60*60*1000;
const SHORT_TURN_STORAGE_KEY='metro-short-turn-arrived-v1';
const shortTurnArrivedMap=new Map();
(function loadShortTurnStore(){try{const raw=sessionStorage.getItem(SHORT_TURN_STORAGE_KEY);if(!raw)return;const obj=JSON.parse(raw);const now=Date.now();Object.entries(obj||{}).forEach(([k,ts])=>{if(Number.isFinite(ts)&&now-ts<=SHORT_TURN_RECORD_TTL_MS)shortTurnArrivedMap.set(k,ts);});}catch(e){}})();
function saveShortTurnStore(nowMs){try{const obj={};for(const[k,ts]of shortTurnArrivedMap){if(nowMs-ts<=SHORT_TURN_RECORD_TTL_MS)obj[k]=ts;else shortTurnArrivedMap.delete(k);}
sessionStorage.setItem(SHORT_TURN_STORAGE_KEY,JSON.stringify(obj));}catch(e){}}
function isLineEndStation(line,st){if(!line||!st||line.isCircular)return false;if(typeof st.isTerminal==='boolean')return st.isTerminal;if(line.isYBranched){return st.id===line.branchLeft?.[0]?.id||st.id===line.branchRight?.[0]?.id||st.id===line.trunkStations?.[line.trunkStations.length-1]?.id;}
return st.id===line.stations?.[0]?.id||st.id===line.stations?.[line.stations.length-1]?.id;}
function getShortTurnDestStation(train,line){if(!train||!line||line.isCircular)return null;const cleanDest=normName(train.destination||'');if(!cleanDest||cleanDest==='上行'||cleanDest==='下行')return null;const destSt=line.stations.find(s=>normName(s.name)===cleanDest);if(!destSt||isLineEndStation(line,destSt))return null;return destSt;}
function getShortTurnArrivedDest(train,line){const destSt=getShortTurnDestStation(train,line);if(!destSt)return null;if(train.isInSegment)return null;const atDest=train.stationId===destSt.id||normName(train.stationName)===normName(destSt.name);if(!atDest)return null;const cd=getLiveCountdownSec(train)??train.countdownSec;if(cd!=null&&cd>20)return null;return destSt;}
function parseTrainUpdatedAtMs(updatedAt,nowMs){if(!updatedAt||typeof updatedAt!=='string')return null;const s=updatedAt.trim();if(!s)return null;let ts=NaN;if(/^\d{1,2}:\d{2}(:\d{2})?$/.test(s)){const[hh,mm,ss='0']=s.split(':');const d=new Date(nowMs);d.setHours(Number(hh),Number(mm),Number(ss),0);ts=d.getTime();if(ts>nowMs+60000)ts-=24*3600*1000;}else{ts=Date.parse(s);}
if(!Number.isFinite(ts)||ts>nowMs+5000||nowMs-ts>6*3600*1000)return null;return ts;}
function filterExpiredShortTurnTrains(trains,sourceKey){const nowMs=Date.now();let storeDirty=false;const expiredUids=new Set();const stackedGroups=new Map();trains.forEach(t=>{const line=LINES_DB[t.lineId];const destSt=getShortTurnArrivedDest(t,line);if(!destSt)return;const stKey=`${buildTrainStableKey(t)}|${t.direction}|${destSt.id}`;let firstArrivedMs=shortTurnArrivedMap.get(stKey);const updMs=parseTrainUpdatedAtMs(t.updatedAt,nowMs);if(firstArrivedMs==null){firstArrivedMs=(updMs!=null&&updMs<nowMs)?updMs:nowMs;shortTurnArrivedMap.set(stKey,firstArrivedMs);storeDirty=true;}
if(nowMs-firstArrivedMs>=SHORT_TURN_HIDE_DELAY_MS){expiredUids.add(t.uid);return;}
const grpKey=`${t.lineId}|${t.direction}|${destSt.id}`;if(!stackedGroups.has(grpKey))stackedGroups.set(grpKey,[]);stackedGroups.get(grpKey).push({train:t,stKey,firstArrivedMs,updMs:updMs||0,noNum:parseInt(String(t.trainNo||'').replace(/\D/g,''),10)||0});});for(const group of stackedGroups.values()){if(group.length<=1)continue;group.sort((a,b)=>{if(b.updMs!==a.updMs)return b.updMs-a.updMs;if(b.firstArrivedMs!==a.firstArrivedMs)return b.firstArrivedMs-a.firstArrivedMs;return b.noNum-a.noNum;});for(let i=1;i<group.length;i++){expiredUids.add(group[i].train.uid);shortTurnArrivedMap.set(group[i].stKey,nowMs-SHORT_TURN_HIDE_DELAY_MS);storeDirty=true;}}
if(storeDirty)saveShortTurnStore(nowMs);return expiredUids.size?trains.filter(t=>!expiredUids.has(t.uid)):trains;}
let isPolling=false;async function pollAllApis(forceFresh=false){if(isPolling&&!forceFresh)return;isPolling=true;const refreshBtn=document.getElementById('manualRefreshBtn');refreshBtn.classList.add('spinning');const suffix=forceFresh?`?fresh=1&_t=${Date.now()}`:`?_t=${Date.now()}`;const tasks=[
{key:'trtc',url:API_ENDPOINTS.trtc+suffix,parse:normalizeTrtcTrains},{key:'ntmetro',url:API_ENDPOINTS.ntmetro+suffix,parse:normalizeNtmetroTrains},{key:'tymetro',url:API_ENDPOINTS.tymetro+suffix,parse:normalizeTymetroTrains},{key:'tmrt',url:API_ENDPOINTS.tmrt+suffix,parse:normalizeTmrtTrains},{key:'kmrt',url:API_ENDPOINTS.kmrt+suffix,parse:normalizeKmrtTrains}
];try{await Promise.allSettled(
tasks.map(async({key,url,parse})=>{try{const res=await fetchWithTimeout(url);state.trainsBySource[key]=filterExpiredShortTurnTrains(applyMonotonicGuard(parse(res.data),key),key);const serverTs=res.data?.generatedAt?String(res.data.generatedAt).slice(11,19):'';state.apiStatus[key]={ok:true,latency:res.latency,updatedAt:new Date(),serverTs};}catch(err){state.apiStatus[key]={ok:false,latency:0,updatedAt:state.apiStatus[key].updatedAt,serverTs:state.apiStatus[key].serverTs||''
};}
})
);state.lastPollTime=new Date();state.countdownSec=Math.round(POLL_INTERVAL_MS/1000);updateHealthUi();invalidateTripSolveCache();pinTripsForActiveLine();renderTrack();syncOpenOverlays();}finally{isPolling=false;refreshBtn.classList.remove('spinning');}
}
function getActiveLine(){return LINES_DB[state.activeLineId];}
function getFilteredTrainsForActiveLine(){const line=getActiveLine();const rawTrains=state.trainsBySource[line.source]||[];return rawTrains.filter(t=>{if(t.lineId!==line.id)return false;if(line.id==='A'&&state.activeSubFilter!=='all'){return t.rawCarType===state.activeSubFilter;}
if(line.id==='V'&&state.activeSubFilter!=='all'){const st=line.stations.find(s=>s.id===t.stationId);if(state.activeSubFilter==='green'){return!t.branch.includes('藍海')&&(!st||st.branch!=='blue');}
if(state.activeSubFilter==='blue'){return t.branch.includes('藍海')||(st&&(st.branch==='blue'||st.branch==='both'));}
}
if(line.id==='O'&&state.activeSubFilter!=='all'){const isLuzhouTrain=['O50','O51','O52','O53','O54'].includes(t.stationId)||normName(t.destination).includes('蘆洲');const isHuilongTrain=['O13','O14','O15','O16','O17','O18','O19','O20','O21'].includes(t.stationId)||normName(t.destination).includes('迴龍');if(state.activeSubFilter==='luzhou')return!isHuilongTrain;if(state.activeSubFilter==='huilong')return!isLuzhouTrain;}
return true;});}
function applyLineTheme(line){const root=document.documentElement;root.style.setProperty('--line-color',line.color);root.style.setProperty('--line-contrast',line.contrast);root.style.setProperty('--line-soft',hexToRgba(line.color,0.16));root.style.setProperty('--line-glow',hexToRgba(line.color,0.38));root.style.setProperty('--accent-color',line.color);}
function hexToRgba(hex,alpha){const clean=hex.replace('#','');const num=parseInt(clean,16);const r=(num>>16)&255;const g=(num>>8)&255;const b=num&255;return`rgba(${r}, ${g}, ${b}, ${alpha})`;}
function renderNavigation(){document.querySelectorAll('.system-tab').forEach(btn=>{const isOn=btn.dataset.sys===state.activeSystem;btn.classList.toggle('active',isOn);btn.setAttribute('aria-selected',String(isOn));});if(systemScrubberApi)systemScrubberApi.sync(true);const scroller=document.getElementById('lineScroller');const lineIds=SYSTEM_LINES[state.activeSystem]||[];const lineSetKey=lineIds.join(',');if(scroller.dataset.renderedLines!==lineSetKey){scroller.dataset.renderedLines=lineSetKey;scroller.innerHTML=lineIds.map(id=>{const l=LINES_DB[id];const isActive=l.id===state.activeLineId;return`<button
type="button"
class="line-pill ${isActive?'active':''}"
data-line="${l.id}"
aria-selected="${isActive}"
style="--pill-color:${l.color}; --pill-contrast:${l.contrast}; --pill-soft:${hexToRgba(l.color,0.18)}; --pill-glow:${hexToRgba(l.color,0.36)};"
><span class="line-code-chip tabular">${l.code}</span><span>${l.name}</span></button>`;}).join('');scroller.querySelectorAll('.line-pill').forEach(pill=>{pill.addEventListener('click',()=>{selectLine(pill.dataset.line);});});}else{scroller.querySelectorAll('.line-pill').forEach(pill=>{const isActive=pill.dataset.line===state.activeLineId;pill.classList.toggle('active',isActive);pill.setAttribute('aria-selected',String(isActive));});}
const line=getActiveLine();const subBar=document.getElementById('subfilterBar');if(line.subFilters&&line.subFilters.length){const subKey=`${line.id}:${line.subFilters.map(sf=>sf.id).join(',')}`;if(subBar.dataset.renderedKey!==subKey){subBar.dataset.renderedKey=subKey;subBar.innerHTML=line.subFilters.map(sf=>{const isOn=state.activeSubFilter===sf.id;return`<button type="button" class="subfilter-chip ${isOn?'active':''}" data-sf="${sf.id}" aria-pressed="${isOn}"><span class="chip-indicator" aria-hidden="true">${CHIP_CHECK_SVG}</span><span>${sf.label}</span></button>`;}).join('');subBar.querySelectorAll('.subfilter-chip').forEach(chip=>{chip.addEventListener('click',()=>{state.activeSubFilter=chip.dataset.sf;renderNavigation();renderTrack();});});}else{subBar.querySelectorAll('.subfilter-chip').forEach(chip=>{const isOn=chip.dataset.sf===state.activeSubFilter;chip.classList.toggle('active',isOn);chip.setAttribute('aria-pressed',String(isOn));});}
}else{subBar.dataset.renderedKey='';subBar.innerHTML='';}
document.getElementById('upDirLabel').textContent=`▲ ${line.upLabel}`;document.getElementById('downDirLabel').textContent=`▼ ${line.downLabel}`;}
function selectSystem(sysId){state.activeSystem=sysId;const firstLine=SYSTEM_LINES[sysId][0];selectLine(firstLine);}
function selectLine(lineId){state.activeLineId=lineId;state.activeSubFilter='all';state.selectedTrainUid=null;state.selectedTrainKey=null;hideBottomTrainCard();const line=getActiveLine();applyLineTheme(line);renderNavigation();pinTripsForActiveLine();renderTrack();warmAlignedSegmentsForLine(lineId);}
function updateHealthUi(){const entries=Object.values(state.apiStatus);const okCount=entries.filter(e=>e.ok===true).length;const failCount=entries.filter(e=>e.ok===false).length;const pill=document.getElementById('apiHealthBtn');const text=document.getElementById('apiHealthText');pill.classList.remove('is-loading','is-ok','is-stale');if(failCount>0){pill.classList.add('is-stale');text.textContent=`${okCount}/5 連線 · ${failCount} 逾時`;}else if(okCount>0){pill.classList.add('is-ok');text.textContent=`${okCount}/5 正常`;}else{pill.classList.add('is-loading');text.textContent='連線中';}
const sysMap={taipei:[state.apiStatus.trtc.ok,state.apiStatus.ntmetro.ok],taoyuan:[state.apiStatus.tymetro.ok],taichung:[state.apiStatus.tmrt.ok],kaohsiung:[state.apiStatus.kmrt.ok]
};Object.entries(sysMap).forEach(([sys,arr])=>{const dot=document.getElementById(`dot-${sys}`);if(!dot)return;dot.className='sys-dot';if(arr.every(v=>v===false))dot.classList.add('err');else if(arr.some(v=>v===false))dot.classList.add('warn');});if(state.lastPollTime){document.getElementById('lastUpdateText').textContent=
`更新 ${formatClock(state.lastPollTime)} · ${state.countdownSec}s 後輪詢`;}
renderHealthPopover();}
function renderHealthPopover(){const pop=document.getElementById('healthPopover');if(!pop)return;pop.innerHTML=`<div class="health-pop-title">五大軌道遙測節點即時狀態</div>`+Object.keys(API_ENDPOINTS).map(key=>{const st=state.apiStatus[key];const count=(state.trainsBySource[key]||[]).length;const tsTag=st.serverTs?` · ${st.serverTs}`:'';const badge=st.ok===true
?`<span class="health-badge-ok">正常 · ${st.latency}ms (${count}列${tsTag})</span>`
:st.ok===false
?`<span class="health-badge-err">連線逾時</span>`
:`<span class="health-badge-pending">連線中...</span>`;return`<div class="health-row"><span>${API_LABELS[key]}</span>${badge}</div>`;}).join('');}
const TRAIN_ICON_SVG=`<svg class="train-svg" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2c-4.42 0-8 .5-8 4v9.5C4 17.43 5.57 19 7.5 19L6 20.5v.5h2l2-2h4l2 2h2v-.5L16.5 19c1.93 0 3.5-1.57 3.5-3.5V6c0-3.5-3.58-4-8-4zM7.5 17c-.83 0-1.5-.67-1.5-1.5S6.67 14 7.5 14s1.5.67 1.5 1.5S8.33 17 7.5 17zm3.5-6H6V6h5v5zm5.5 6c-.83 0-1.5-.67-1.5-1.5s.67-1.5 1.5-1.5 1.5.67 1.5 1.5-.67 1.5-1.5 1.5zm1.5-6h-5V6h5v5z"/></svg>`;function renderXferBadges(xferList){if(!xferList||!xferList.length)return'';return`<div class="transfer-badges">${xferList.map(code=>{const st=XFER_BADGE_STYLES[code]||{bg:'rgba(255,255,255,0.1)',fg:'#CBD5E1'};const label=code==='A'?'':code;return`<span class="xfer-badge tabular" style="background:${st.bg};color:${st.fg};"${code==='A'?' title="桃園機場捷運" aria-label="桃園機場捷運"':''}>${label}</span>`;}).join('')}</div>`;}
function isStationTerminal(st,idx,total,line){if(line.isCircular)return false;if(typeof st.isTerminal==='boolean')return st.isTerminal;return idx===0||idx===total-1;}
function formatStationNodeCode(st,line,isTerminal){const rawId=String(st?.id||'').trim();const rawNum=String(st?.num||'').trim();const lineId=line?.id||'';if(lineId==='A'){const src=rawId||rawNum;const m=src.match(/^[Aa]?0*(\d+[A-Za-z]*)$/);if(m){const numPart=m[1];if(numPart==='1'||numPart==='22')return'A'+numPart;return numPart;}return isTerminal?rawId:(rawNum||rawId);}if(lineId==='TMRT_G'){let src=(rawNum&&/^1\d{2}[A-Za-z]*$/.test(rawNum))?rawNum:rawId;if(!/^1\d{2}[A-Za-z]*$/.test(src)&&typeof TMRT_STATION_ALIAS==='object'&&TMRT_STATION_ALIAS){const norm=src.toUpperCase();const matched=Object.entries(TMRT_STATION_ALIAS).find(([,gCode])=>String(gCode).toUpperCase()===norm);if(matched)src=matched[0];}if(isTerminal)return src;const m=src.match(/^1(\d{2}[A-Za-z]*)$/);if(m)return m[1];return rawNum||rawId;}if(lineId==='KMRT_R'){const src=(rawId||rawNum).toUpperCase();if(/^R0*3$/.test(src))return'R3';if(/^RK0*1$/.test(src))return'RK1';const m=src.match(/^R0*(\d+[A-Za-z]*)$/);if(m)return m[1];const mNum=rawNum.toUpperCase().match(/^0*(\d+[A-Za-z]*)$/);if(mNum)return mNum[1];return isTerminal?rawId:(rawNum||rawId);}return isTerminal?rawId:(rawNum||rawId);}
function formatStationFullCode(st,line){const rawId=String(st?.id||'').trim();const rawNum=String(st?.num||'').trim();const lineId=line?.id||'';if(lineId==='A'){const src=rawId||rawNum;const m=src.match(/^[Aa]?0*(\d+[A-Za-z]*)$/);if(m)return'A'+m[1];return rawId||rawNum;}if(lineId==='TMRT_G'){return formatStationNodeCode(st,line,false);}if(lineId==='KMRT_R'){const src=(rawId||rawNum).toUpperCase();if(/^RK0*1$/.test(src))return'RK1';const m=src.match(/^R0*(\d+[A-Za-z]*)$/);if(m)return'R'+m[1];return rawId||rawNum;}return rawId||rawNum;}
function getStationNodeDisplayCode(st,isTerminal,line){return formatStationNodeCode(st,line,isTerminal);}
function buildStationRowHtml(st,idx,total,line){const isTerminal=isStationTerminal(st,idx,total,line);const isTransfer=st.xfer&&st.xfer.length>0;const nodeLabel=getStationNodeDisplayCode(st,isTerminal,line);const longNameClass=st.name.length>=6?'long-name':'';const expTag=line.id==='A'&&st.isExp?'<span class="station-sub-tag">直達停靠</span>':'';return`<div class="station-row ${isTerminal?'is-terminal':''} ${isTransfer?'is-transfer':''}" data-station-id="${st.id}"><div class="station-left-info"><div class="station-name ${longNameClass}">${st.name}</div>${renderXferBadges(st.xfer)}</div><div class="station-node-wrap"><div class="station-node tabular">${nodeLabel}</div></div><div class="station-right-info">${expTag}<span class="station-board-hint">月台看板 ›</span></div></div>`;}
function buildTrainMarkerHtml(train,xOffsetPx,yPx){const isSelected=train.uid===state.selectedTrainUid;const arrow=train.direction==='UP'?'▲':'▼';let pipHtml='';if(train.rawCarType==='EXP'){pipHtml='<span class="train-type-pip">直</span>';}else if(train.isThemed){pipHtml='<span class="train-type-pip themed">彩</span>';}
const destLabel=resolveDisplayDestination(train,LINES_DB[train.lineId]);const liveSec=getLiveCountdownSec(train);const etaHint=liveSec!=null
?` · 距${train.targetStation||train.stationName} ${formatCountdown(liveSec)}`
:` (${train.stationName})`;return`<button
class="train-marker ${train.isInSegment?'in-segment':''} ${isSelected?'selected':''}"
data-train-uid="${train.uid}"
style="transform: translate(${xOffsetPx}px, ${yPx}px);"
title="${train.direction==='UP'?'上行':'下行'} · 往${destLabel}${etaHint}"
>${pipHtml}<span class="train-dir-arrow">${arrow}</span>${TRAIN_ICON_SVG}</button>`;}
function computeTrainTrackY(train,stations,idx,rowH,topOffsetRows=0,allowOpenEnd=false){const dir=train.direction;const baseCenterY=(topOffsetRows+idx+0.5)*rowH;if(!train.isInSegment||(train.progressRatio||0)<=0.05){return baseCenterY;}
const p=0.5;if(train.source==='trtc'){if(dir==='UP'&&(idx<stations.length-1||allowOpenEnd)){return(topOffsetRows+idx+0.5+p)*rowH;}
if(dir==='DOWN'&&(idx>0||allowOpenEnd)){return(topOffsetRows+idx+0.5-p)*rowH;}
return baseCenterY;}
if(dir==='UP'&&(idx>0||allowOpenEnd)){return(topOffsetRows+idx+0.5-p)*rowH;}
if(dir==='DOWN'&&(idx<stations.length-1||allowOpenEnd)){return(topOffsetRows+idx+0.5+p)*rowH;}
return baseCenterY;}
function findStationIndexInList(stations,train){if(!train)return-1;if(train.stationId){const byId=stations.findIndex(s=>s.id===train.stationId);if(byId>=0)return byId;}
const lookupName=train.source==='trtc'
?(train.stationName||train.targetStation)
:train.stationName;if(lookupName){return stations.findIndex(s=>normName(s.name)===normName(lookupName));}
return-1;}
function renderTrack(){const line=getActiveLine();const canvas=document.getElementById('trackCanvas');const trains=getFilteredTrainsForActiveLine();const upTrains=trains.filter(t=>t.direction==='UP');const downTrains=trains.filter(t=>t.direction==='DOWN');document.getElementById('upCountBadge').textContent=upTrains.length;document.getElementById('downCountBadge').textContent=downTrains.length;if(line.isCircular){renderCircularTrack(canvas,line,trains);return;}
if(line.isYBranched&&state.activeSubFilter==='all'){renderYBranchedTrack(canvas,line,trains);return;}
let stations=line.stations;if(line.id==='O'&&state.activeSubFilter==='huilong'){stations=[...line.branchLeft,...line.trunkStations];}else if(line.id==='O'&&state.activeSubFilter==='luzhou'){stations=[...line.branchRight,...line.trunkStations];}else if(line.id==='V'&&state.activeSubFilter==='green'){stations=[...line.branchLeft,...line.trunkStations];}else if(line.id==='V'&&state.activeSubFilter==='blue'){stations=[...line.branchRight,...line.trunkStations];}
const rowH=parseInt(getComputedStyle(document.documentElement).getPropertyValue('--row-height'))||114;const railTop=rowH/2;const railHeight=Math.max(0,(stations.length-1)*rowH);const stationsHtml=stations.map((st,idx)=>buildStationRowHtml(st,idx,stations.length,line)).join('');const slotCounter={};const markersHtml=trains.map(train=>{const idx=findStationIndexInList(stations,train);if(idx<0)return'';const dir=train.direction;const yPx=computeTrainTrackY(train,stations,idx,rowH,0,false);const bucketKey=`${dir}-${Math.round(yPx/24)}`;const stackIdx=slotCounter[bucketKey]||0;slotCounter[bucketKey]=stackIdx+1;const baseOffset=dir==='UP'?-54:20;const stackShift=dir==='UP'?-(stackIdx*36):(stackIdx*36);return buildTrainMarkerHtml(train,baseOffset+stackShift,yPx);}).join('');canvas.innerHTML=`<div class="central-rail-line" style="top:${railTop}px; height:${railHeight}px;"></div>${stationsHtml}<div class="trains-overlay">${markersHtml}</div>`;bindTrackInteractions(canvas,trains);}

const KLRT_RING_LAYOUT={
  top:['C22','C23'],
  right:['C24','C25','C26','C27','C28','C29','C30','C31','C32','C33','C34','C35','C36','C37','C1','C2','C3'],
  bottom:['C4','C5'],
  left:['C6','C7','C8','C9','C10','C11','C12','C13','C14','C15','C16','C17','C18','C19','C20','C21A','C21']
};
function renderCircularTrack(canvas,line,trains){
  const W=700,H=1240,X_L=205,X_R=495,Y_T=76,Y_B=1164,R=44;
  const byNormId=new Map();
  line.stations.forEach(s=>{byNormId.set(normalizeKmrtStationCode(s.id),s);});
  const pickSide=(ids)=>ids.map(id=>byNormId.get(id)).filter(Boolean);
  let topSt,rightSt,bottomSt,leftSt;
  if(line.id==='KMRT_C'){
    topSt=pickSide(KLRT_RING_LAYOUT.top);
    rightSt=pickSide(KLRT_RING_LAYOUT.right);
    bottomSt=pickSide(KLRT_RING_LAYOUT.bottom);
    leftSt=pickSide(KLRT_RING_LAYOUT.left);
  }else{
    const all=[...line.stations];
    const q=Math.ceil(all.length/4);
    topSt=all.slice(0,q);
    rightSt=all.slice(q,q*2);
    bottomSt=all.slice(q*2,q*3);
    leftSt=all.slice(q*3);
  }
  const nodes=[];
  const placeEdge=(list,side,x0,y0,x1,y1,nx,ny,tx,ty,arrowCW,arrowCCW)=>{
    const n=list.length;
    list.forEach((st,i)=>{
      const t=n>1?i/(n-1):0.5;
      nodes.push({
        st,side,
        x:x0+(x1-x0)*t,
        y:y0+(y1-y0)*t,
        nx,ny,tx,ty,arrowCW,arrowCCW
      });
    });
  };
  placeEdge(topSt,'top',X_L+R,Y_T,X_R-R,Y_T,0,-1,1,0,'▶','◀');
  placeEdge(rightSt,'right',X_R,Y_T+R,X_R,Y_B-R,1,0,0,1,'▼','▲');
  placeEdge(bottomSt,'bottom',X_R-R,Y_B,X_L+R,Y_B,0,1,-1,0,'◀','▶');
  placeEdge(leftSt,'left',X_L,Y_B-R,X_L,Y_T+R,-1,0,0,-1,'▲','▼');
  const N=nodes.length;
  const normIdxMap=new Map();
  nodes.forEach((nd,idx)=>{normIdxMap.set(normalizeKmrtStationCode(nd.st.id),idx);});
  const stationsHtml=nodes.map(nd=>{
    const st=nd.st;
    const isTransfer=st.xfer&&st.xfer.length>0;
    const leftPct=(nd.x/W*100).toFixed(3);
    const topPct=(nd.y/H*100).toFixed(3);
    const codeLabel=line.id==='KMRT_C'?String(st.num||st.id||'').replace(/^C0*/i,''):(st.num||st.id);
    return`<div class="circular-station side-${nd.side} ${isTransfer?'is-transfer':''}" data-station-id="${st.id}" style="left:${leftPct}%;top:${topPct}%;" title="${st.id} ${st.name} · 查看月台看板"><div class="circular-node tabular">${codeLabel}</div><div class="circular-label"><span class="circular-name">${st.name}</span>${renderXferBadges(st.xfer)}</div></div>`;
  }).join('');
  const cornerArc=(sideA,sideB)=>{
    const pair=`${sideA}-${sideB}`;
    const s=Math.SQRT1_2;
    if(pair==='top-right'||pair==='right-top'){
      return{x:(X_R-R)+R*s,y:(Y_T+R)-R*s,nx:s,ny:-s,tx:s,ty:s,arrowCW:'↘',arrowCCW:'↖'};
    }
    if(pair==='right-bottom'||pair==='bottom-right'){
      return{x:(X_R-R)+R*s,y:(Y_B-R)+R*s,nx:s,ny:s,tx:-s,ty:s,arrowCW:'↙',arrowCCW:'↗'};
    }
    if(pair==='bottom-left'||pair==='left-bottom'){
      return{x:(X_L+R)-R*s,y:(Y_B-R)+R*s,nx:-s,ny:s,tx:-s,ty:-s,arrowCW:'↖',arrowCCW:'↘'};
    }
    return{x:(X_L+R)-R*s,y:(Y_T+R)-R*s,nx:-s,ny:-s,tx:s,ty:-s,arrowCW:'↗',arrowCCW:'↙'};
  };
  const slotCounter={};
  const markersHtml=trains.map(train=>{
    let idx=-1;
    if(train.stationId){
      const k=normalizeKmrtStationCode(train.stationId);
      if(normIdxMap.has(k))idx=normIdxMap.get(k);
    }
    if(idx<0&&train.stationName){
      idx=nodes.findIndex(nd=>normName(nd.st.name)===normName(train.stationName));
    }
    if(idx<0||N===0)return'';
    const cur=nodes[idx];
    const isMoving=Boolean(train.isInSegment)&&(train.progressRatio||0)>0.05;
    let pos={x:cur.x,y:cur.y,nx:cur.nx,ny:cur.ny,tx:cur.tx,ty:cur.ty,arrowCW:cur.arrowCW,arrowCCW:cur.arrowCCW};
    if(isMoving&&N>1){
      const nextIdx=train.direction==='UP'?(idx+1)%N:(idx-1+N)%N;
      const nxt=nodes[nextIdx];
      if(cur.side===nxt.side){
        pos={x:(cur.x+nxt.x)/2,y:(cur.y+nxt.y)/2,nx:cur.nx,ny:cur.ny,tx:cur.tx,ty:cur.ty,arrowCW:cur.arrowCW,arrowCCW:cur.arrowCCW};
      }else{
        pos=cornerArc(cur.side,nxt.side);
      }
    }
    const isCW=train.direction==='UP';
    const sideSign=isCW?1:-1;
    const arrow=isCW?pos.arrowCW:pos.arrowCCW;
    const bucketKey=`${train.direction}-${Math.round(pos.x/14)}-${Math.round(pos.y/14)}`;
    const stackIdx=slotCounter[bucketKey]||0;
    slotCounter[bucketKey]=stackIdx+1;
    const stackFactor=stackIdx===0?0:(stackIdx%2===1?Math.ceil(stackIdx/2):-Math.ceil(stackIdx/2));
    const isSelected=train.uid===state.selectedTrainUid;
    let pipHtml='';
    if(train.rawCarType==='EXP'){pipHtml='<span class="train-type-pip">直</span>';}
    else if(train.isThemed){pipHtml='<span class="train-type-pip themed">彩</span>';}
    const destLabel=train.destination||(isCW?'順行':'逆行');
    const dirTitle=isCW?'順行':'逆行';
    const leftPct=(pos.x/W*100).toFixed(3);
    const topPct=(pos.y/H*100).toFixed(3);
    return`<button class="train-marker circular-train-marker ${train.isInSegment?'in-segment':''} ${isSelected?'selected':''}" data-train-uid="${train.uid}" style="left:${leftPct}%;top:${topPct}%;--nx:${(pos.nx*sideSign).toFixed(3)};--ny:${(pos.ny*sideSign).toFixed(3)};--tx:${(pos.tx*stackFactor).toFixed(3)};--ty:${(pos.ty*stackFactor).toFixed(3)};" title="${dirTitle} · ${destLabel} (${train.stationName})">${pipHtml}<span class="train-dir-arrow">${arrow}</span>${TRAIN_ICON_SVG}</button>`;
  }).join('');
  canvas.innerHTML=`<div class="circular-track-wrap"><svg class="circular-rail-svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true"><rect class="circular-rail-path" x="${X_L}" y="${Y_T}" width="${X_R-X_L}" height="${Y_B-Y_T}" rx="${R}" ry="${R}" vector-effect="non-scaling-stroke"/></svg><div class="circular-center-info" aria-hidden="true"><div class="circular-center-title">${line.name}</div><div class="circular-center-legend">外圈 ↻ 順行 · 內圈 ↺ 逆行</div></div>${stationsHtml}<div class="trains-overlay">${markersHtml}</div></div>`;
  bindTrackInteractions(canvas,trains);
}

function renderYBranchedTrack(canvas,line,trains){const branchRowH=96;const mainRowH=parseInt(getComputedStyle(document.documentElement).getPropertyValue('--row-height'))||114;const leftSpacer=line.leftBranchTopOffset||0;const rightSpacer=line.rightBranchTopOffset||0;const seenUids=new Set();const leftTrains=[];const rightTrains=[];const trunkTrains=[];trains.forEach(t=>{if(!t||seenUids.has(t.uid))return;const leftIdx=findStationIndexInList(line.branchLeft,t);if(leftIdx>=0){seenUids.add(t.uid);leftTrains.push({train:t,idx:leftIdx});return;}
const rightIdx=findStationIndexInList(line.branchRight,t);if(rightIdx>=0){seenUids.add(t.uid);rightTrains.push({train:t,idx:rightIdx});return;}
const trunkIdx=findStationIndexInList(line.trunkStations,t);if(trunkIdx>=0){seenUids.add(t.uid);trunkTrains.push({train:t,idx:trunkIdx});}
});const renderBranchCol=(branchStations,bucketItems,topOffsetRows,sideKey)=>{const spacerHtml=Array.from({length:topOffsetRows})
.map(()=>'<div class="y-branch-spacer" aria-hidden="true"></div>')
.join('');const rTop=(topOffsetRows+0.5)*branchRowH;const rHeight=Math.max(0,(branchStations.length-0.5)*branchRowH);const rowsHtml=branchStations
.map((st,idx)=>buildStationRowHtml(st,idx,branchStations.length+1,line))
.join('');const slotCounter={};const markers=bucketItems.map(({train,idx})=>{const dir=train.direction;const isBottomBoundary=idx===branchStations.length-1;const yPx=computeTrainTrackY(train,branchStations,idx,branchRowH,topOffsetRows,isBottomBoundary);const bucketKey=`${sideKey}-${dir}-${Math.round(yPx/24)}`;const stackIdx=slotCounter[bucketKey]||0;slotCounter[bucketKey]=stackIdx+1;const baseOffset=dir==='UP'?-46:18;const stackShift=dir==='UP'?-(stackIdx*30):(stackIdx*24);return buildTrainMarkerHtml(train,baseOffset+stackShift,yPx);}).join('');return`<div class="y-branch-col" data-branch="${sideKey}"><div class="central-rail-line" style="top:${rTop}px; height:${rHeight}px;"></div>${spacerHtml}${rowsHtml}<div class="trains-overlay">${markers}</div></div>`;};const trunkStations=line.trunkStations;const trunkRailTop=0;const trunkRailHeight=Math.max(0,(trunkStations.length-0.5)*mainRowH);const trunkRowsHtml=trunkStations
.map((st,idx)=>buildStationRowHtml(st,idx+1,trunkStations.length+1,line))
.join('');const trunkSlotCounter={};const trunkMarkers=trunkTrains.map(({train,idx})=>{const dir=train.direction;const isTopBoundary=idx===0;const yPx=computeTrainTrackY(train,trunkStations,idx,mainRowH,0,isTopBoundary);const bucketKey=`trunk-${dir}-${Math.round(yPx/24)}`;const stackIdx=trunkSlotCounter[bucketKey]||0;trunkSlotCounter[bucketKey]=stackIdx+1;const baseOffset=dir==='UP'?-54:20;const stackShift=dir==='UP'?-(stackIdx*36):(stackIdx*36);return buildTrainMarkerHtml(train,baseOffset+stackShift,yPx);}).join('');canvas.innerHTML=`<div class="y-branch-grid">${renderBranchCol(line.branchLeft,leftTrains,leftSpacer,'left')}${renderBranchCol(line.branchRight,rightTrains,rightSpacer,'right')}</div><svg class="y-fork-connector" viewBox="0 0 1000 56" preserveAspectRatio="none" aria-hidden="true"><path d="M 330 0 C 330 30, 500 26, 500 56" fill="none" stroke="${line.color}" stroke-width="5" stroke-linecap="round" vector-effect="non-scaling-stroke"/><path d="M 670 0 C 670 30, 500 26, 500 56" fill="none" stroke="${line.color}" stroke-width="5" stroke-linecap="round" vector-effect="non-scaling-stroke"/></svg><div style="position:relative;"><div class="central-rail-line" style="top:${trunkRailTop}px; height:${trunkRailHeight}px;"></div>${trunkRowsHtml}<div class="trains-overlay">${trunkMarkers}</div></div>`;bindTrackInteractions(canvas,trains);}
function bindTrackInteractions(container,trains){container.querySelectorAll('.train-marker').forEach(btn=>{btn.addEventListener('click',(e)=>{e.stopPropagation();const uid=btn.dataset.trainUid;const found=trains.find(t=>t.uid===uid);if(found)openBottomTrainCard(found);});});container.querySelectorAll('.station-row, .circular-station').forEach(row=>{row.addEventListener('click',()=>{const stId=row.dataset.stationId;openStationBoardDrawer(stId);});});}
const PERSON_SVG=`<svg class="car-person-svg" width="13" height="13" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="12" cy="5.5" r="3.2"/><path d="M12 10.5c-3.1 0-5.5 1.8-5.5 4.2V19h2.2v4h6.6v-4h2.2v-4.3c0-2.4-2.4-4.2-5.5-4.2z"/></svg>`;function renderCrowdCarsHtml(loads,fallbackCount=6){const levels=Array.isArray(loads)&&loads.length?loads:null;if(!levels)return'';return levels.map((lvl,idx)=>{const safeLvl=Math.max(1,Math.min(4,Number(lvl)||1));const peopleHtml=PERSON_SVG.repeat(safeLvl);return`<div class="car-cell lvl-${safeLvl}" title="第 ${idx+1} 車廂：${['舒適','普通','略擠','擁擠'][safeLvl-1]}"><span class="car-people" aria-hidden="true">${peopleHtml}</span></div>`;}).join('');}
function resolveDisplayDestination(train,line,matchedTrip=null){const rawDest=String(train?.destination||'').trim();const isMissingOrGeneric=train?.destinationKnown===false||!rawDest||rawDest==='上行'||rawDest==='下行';const locked=alignedTripLockMap.get(buildTrainStableKey(train));const validLockedTrip=(locked&&locked.direction===train?.direction&&(Date.now()-locked.lastSeenMs)<=TRIP_LOCK_STALE_MS)?locked.trip:null;const trip=matchedTrip||validLockedTrip;const shouldPreferTripDest=isMissingOrGeneric||(train?.lineId==='A'&&Boolean(trip?.dest));if(trip?.dest&&shouldPreferTripDest){const destNorm=normAlignedStationId(trip.dest);const stObj=line?.stations?.find(s=>normAlignedStationId(s.id)===destNorm);const bundle=alignedCache.syncTodayBundleByLineId[train.lineId];const tripDestName=stObj?.name||(bundle?.segJson?getAlignedStationName(line,bundle.segJson,trip.dest):'');if(tripDestName&&tripDestName!=='--')return tripDestName;}
return rawDest||(train.direction==='UP'?line.upLabel.replace(/^往\s*/,''):line.downLabel.replace(/^往\s*/,''));}
function resolveDisplayServiceType(train,destText){let raw=String(train?.serviceType||'').trim();if(train?.lineId==='A'&&destText&&destText!=='上行'&&destText!=='下行'){const isExp=String(train.rawCarType||'').toUpperCase()==='EXP';const fullSet=isExp?new Set(['台北車站','機場第二航廈','環北']):new Set(['台北車站','老街溪']);raw=fullSet.has(destText)?(isExp?'直達車':'普通車'):'區間車';}
return raw==='全程車'?'全程':raw;}
function formatRouteHeading(destText){const clean=String(destText||'').replace(/^往\s*/,'').trim();if(!clean)return'';if(clean==='順行'||clean==='逆行')return clean;return`往 ${clean}`;}
function formatStoppedAtStation(stationName){const clean=String(stationName||'').trim();if(!clean)return'停靠中';return clean.endsWith('站')?`停靠於 ${clean}`:`停靠於 ${clean} 站`;}
function openBottomTrainCard(train){state.selectedTrainUid=train.uid;state.selectedTrainKey=buildTrainStableKey(train);renderTrack();const line=LINES_DB[train.lineId];const card=document.getElementById('bottomTrainCard');const badge=document.getElementById('btcLineBadge');badge.textContent=line.code;badge.style.background=line.color;badge.style.color=line.contrast;if(train.lineId==='A'&&!alignedCache.syncTodayBundleByLineId[train.lineId]&&!alignedCache.failedTodayBundleByLineId.has(train.lineId)){const expectedKey=buildTrainStableKey(train);loadAlignedDayTrips(train.lineId).then(bundle=>{if(bundle?.trips?.length&&state.selectedTrainKey===expectedKey){openBottomTrainCard(train);}}).catch(()=>{});}const matchedTrip=(train.lineId==='A')?matchAlignedTripForTrain(train,line):null;const destText=resolveDisplayDestination(train,line,matchedTrip);const displayServiceType=resolveDisplayServiceType(train,destText);const servicePillHtml=displayServiceType?`<span class="service-pill ${train.rawCarType==='EXP'?'exp':''}">${displayServiceType}</span>`:'';document.getElementById('btcRouteTitle').innerHTML=`<span class="btc-route-text">${formatRouteHeading(destText)}</span>${servicePillHtml}`;const liveSec=getLiveCountdownSec(train);const tmrtLiveSec=(train.source==='tmrt'&&train.etaTargetTs!=null)?Math.max(0,Math.round((train.etaTargetTs-Date.now())/1000)):null;const metaParts=[];if(train.trainNo&&train.trainNo!=='--'){const idLabel=train.source==='kmrt'?'列車編號':'車次';metaParts.push(`<span>${idLabel}: <strong>${train.trainNo}</strong></span>`);}
if(train.consist&&train.consist!=='--')metaParts.push(`<span>編組: <strong>${train.consist}</strong></span>`);if(train.carType)metaParts.push(`<span>車型: <strong>${train.carType}</strong></span>`);if(train.isThemed){metaParts.push(`<span class="service-pill themed">✦ ${train.liveryName||'彩繪列車'}</span>`);}
if(liveSec!=null){const stLabel=train.targetStation||train.stationName;if(liveSec<=0){metaParts.push(`<span class="countdown-pill tabular">${formatStoppedAtStation(stLabel)}</span>`);}else{metaParts.push(`<span class="countdown-pill tabular" data-eta-ts="${train.countdownTargetTs}" data-eta-mode="btc-pill" data-eta-station="${stLabel}">距 ${stLabel} <strong>${formatMmSs(liveSec)}</strong></span>`);}}else if(train.source==='tmrt'&&train.isDwelling){if(train.dwellUntilTs){const dwellRem=Math.max(0,Math.round((train.dwellUntilTs-Date.now())/1000));metaParts.push(`<span class="countdown-pill tabular" data-eta-ts="${train.dwellUntilTs}" data-eta-mode="tmrt-dwell" data-eta-station="${train.stationName}">${formatStoppedAtStation(train.stationName)} · <strong>${formatMmSs(dwellRem)}</strong> 後離站</span>`);}else{metaParts.push(`<span class="countdown-pill tabular">${formatStoppedAtStation(train.stationName)}</span>`);}}else if(tmrtLiveSec!=null){const stLabel=train.toStationName||train.stationName;if(tmrtLiveSec<=0){metaParts.push(`<span class="countdown-pill tabular">${formatStoppedAtStation(stLabel)}</span>`);}else{metaParts.push(`<span class="countdown-pill tabular" data-eta-ts="${train.etaTargetTs}" data-eta-mode="btc-pill" data-eta-station="${stLabel}">距 ${stLabel} <strong>${formatMmSs(tmrtLiveSec)}</strong></span>`);}}else if(train.source==='tymetro'||train.source==='kmrt'||train.source==='tmrt'){metaParts.push(`<span class="countdown-pill">${train.isInSegment?'站間行駛中':formatStoppedAtStation(train.stationName)}</span>`);}
document.getElementById('btcMetaRow').innerHTML=metaParts.join('');const crowdGrid=document.getElementById('btcCrowdGrid');const legendRow=card.querySelector('.legend-dots');if(Array.isArray(train.loads)&&train.loads.length){crowdGrid.style.display='grid';crowdGrid.style.setProperty('--car-count',train.loads.length);crowdGrid.innerHTML=renderCrowdCarsHtml(train.loads,train.loads.length);legendRow.style.display='flex';}else{crowdGrid.style.display='none';legendRow.style.display='none';}
const statusEl=document.getElementById('btcStatusText');if(liveSec!=null){statusEl.innerHTML=`距 <strong>${train.targetStation||train.stationName}</strong> <span data-eta-ts="${train.countdownTargetTs}" data-eta-mode="countdown">${formatCountdown(liveSec)}</span>（${train.statusText}）`;}else if(train.source==='tmrt'&&train.isDwelling){if(train.dwellUntilTs){const dwellRem=Math.max(0,Math.round((train.dwellUntilTs-Date.now())/1000));statusEl.innerHTML=`停靠於 <strong>${train.stationName}</strong>（預計 <span data-eta-ts="${train.dwellUntilTs}" data-eta-mode="mmss">${formatMmSs(dwellRem)}</span> 後開往 ${train.toStationName||destText}）`;}else{statusEl.innerHTML=`停靠於 <strong>${train.stationName}</strong>（終點站）`;}}else if(tmrtLiveSec!=null){statusEl.innerHTML=`距 <strong>${train.toStationName||train.stationName}</strong> <span data-eta-ts="${train.etaTargetTs}" data-eta-mode="countdown">${formatCountdown(tmrtLiveSec)}</span>（${train.isInSegment?'行駛中':'進站中'}）`;}else{statusEl.textContent=`目前位置：${train.stationName}（${train.statusText}）`;}
card.classList.add('visible');}
function hideBottomTrainCard(){state.selectedTrainUid=null;state.selectedTrainKey=null;document.getElementById('bottomTrainCard').classList.remove('visible');renderTrack();}
function getOrderedStopsForTrain(train){const line=LINES_DB[train.lineId];let stops=[...line.stations];if(line.id==='O'){const dest=normName(train.destination);const inHuilong=['O13','O14','O15','O16','O17','O18','O19','O20','O21'].includes(train.stationId);const inLuzhou=['O50','O51','O52','O53','O54'].includes(train.stationId);if(inLuzhou||(!inHuilong&&dest.includes('蘆洲'))){stops=[...line.branchRight,...line.trunkStations];}else{stops=[...line.branchLeft,...line.trunkStations];}}
if(line.id==='A'&&train.rawCarType==='EXP'){stops=stops.filter(s=>isTymetroTrainStoppingAt(train,s.id));}
if(line.id==='V'){const dest=normName(train.destination);const inGreenOnly=['V10','V11'].includes(train.stationId);const inBlueOnly=['V26','V27','V28'].includes(train.stationId);if(inBlueOnly||(!inGreenOnly&&(dest.includes('漁人碼頭')||String(train.branch||'').includes('藍海')))){stops=[...line.branchRight,...line.trunkStations];}else{stops=[...line.branchLeft,...line.trunkStations];}}
if(train.direction==='UP'){stops=stops.reverse();}
return stops;}
function toServiceSecFromMs(ms){const d=new Date(ms);let h=d.getHours();if(h<4)h+=24;return h*3600+d.getMinutes()*60+d.getSeconds();}
function formatServiceSecHHMMRounded(sec){const totalMin=Math.floor(Math.max(0,sec)/60);const h=Math.floor(totalMin/60)%24;const m=((totalMin%60)+60)%60;return`${String(h).padStart(2,'0')}:${String(m).padStart(2,'0')}`;}
const alignedTripLockMap=new Map();
const TRIP_INITIAL_MAX_DIFF_SEC=420;
const TRIP_MAX_EARLY_SEC=180;
const TRIP_LOCK_MAX_EARLY_SEC=240;
const TRIP_ORIGIN_MAX_PAST_SEC=60;
const TRIP_ORIGIN_MAX_FORWARD_SEC=900;
const TRIP_LOCK_KEEP_MAX_DIFF_SEC=540;
const TRIP_UNMATCHED_COST=780;
const TRIP_LOCK_BONUS_SEC=55;
const TRIP_ORIGIN_LOCK_BONUS_SEC=20;
const TRIP_SKIP_PENALTY_SEC=55;
const TRIP_SKIP_PENALTY_CAP_SEC=165;
const TRIP_DELAY_JUMP_GRACE_SEC=45;
const TRIP_DELAY_JUMP_WEIGHT=0.28;
const TRIP_LOCK_STALE_MS=30*60*1000;
const TRIP_PIN_STORAGE_KEY='metro-trip-pins-v3';
const TRIP_PIN_EXPIRE_SEC=1800;
const tripPins=new Map((()=>{try{return JSON.parse(localStorage.getItem(TRIP_PIN_STORAGE_KEY))||[];}catch(e){return[];}})());
const tripSolveCache=new Map();
let tripSolveEpoch=0;

function invalidateTripSolveCache(){tripSolveEpoch++;tripSolveCache.clear();}
function tripPinKey(train){return`${buildTrainStableKey(train)}|${train.direction}`;}
function saveTripPins(){try{localStorage.setItem(TRIP_PIN_STORAGE_KEY,JSON.stringify([...tripPins],(k,v)=>v instanceof Set?[...v]:v));}catch(e){}}
function prunePins(){const{dateStr,secOfServiceDay}=getServiceClockNow();let dirty=false;for(const[k,p]of tripPins){if(!p||p.serviceDate!==dateStr||secOfServiceDay>(p.endSec||0)+TRIP_PIN_EXPIRE_SEC){tripPins.delete(k);dirty=true;}}if(dirty)saveTripPins();}

function getTripTimeAtStation(trip,stationNorm,line=null){
  if(!trip||!stationNorm)return null;
  if(Array.isArray(trip.stops)){
    const hit=trip.stops.find(([stId])=>normAlignedStationId(stId)===stationNorm);
    if(hit)return hit[1];
  }
  const endArr=trip.endArrival??trip.endArrivalSec;
  if(trip.dest&&normAlignedStationId(trip.dest)===stationNorm){
    if(Number.isFinite(endArr))return endArr;
    if(line&&Array.isArray(trip.stops)&&trip.stops.length){
      const[lastId,lastSec]=trip.stops[trip.stops.length-1];
      return lastSec+getCalibratedSegmentSecSync(line.id,lastId,trip.dest,115,line.id==='A'&&isTymetroAlignedExpTrip(trip));
    }
  }
  return null;
}

function getYBranchTagForTrain(train,line){
  if(!line||!line.isYBranched)return'main';
  const leftIds=new Set((line.branchLeft||[]).map(s=>normAlignedStationId(s.id)));
  const rightIds=new Set((line.branchRight||[]).map(s=>normAlignedStationId(s.id)));
  const curNorm=normAlignedStationId(train.stationId);
  if(leftIds.has(curNorm))return'left';
  if(rightIds.has(curNorm))return'right';
  if(train.direction==='UP'){
    const dest=normName(train.destination||'');
    const br=String(train.branch||'');
    if(dest.includes('蘆洲')||dest.includes('漁人碼頭')||br.includes('藍海'))return'right';
    if(dest.includes('迴龍')||dest.includes('崁頂')||br.includes('綠山'))return'left';
  }
  return'trunk';
}

function getYBranchTagForTrip(trip,line){
  if(!line||!line.isYBranched||!trip)return'main';
  const leftIds=new Set((line.branchLeft||[]).map(s=>normAlignedStationId(s.id)));
  const rightIds=new Set((line.branchRight||[]).map(s=>normAlignedStationId(s.id)));
  const checkIds=[];
  if(trip.dest)checkIds.push(normAlignedStationId(trip.dest));
  if(Array.isArray(trip.stops)){
    for(const[stId]of trip.stops)checkIds.push(normAlignedStationId(stId));
  }
  if(checkIds.some(id=>rightIds.has(id)))return'right';
  if(checkIds.some(id=>leftIds.has(id)))return'left';
  return'trunk';
}

function computeTrainPhysicalPos(train,line,stops,currentIdx,liveSec){
  const L=stops.length;
  const isMoving=Boolean(train.isInSegment);
  if(!isMoving){
    if(train.source==='trtc'&&liveSec!=null&&liveSec>20&&currentIdx>0){
      const segSec=getCalibratedSegmentSecSync(line.id,stops[currentIdx-1]?.id,stops[currentIdx]?.id,115);
      const frac=Math.max(0.05,Math.min(0.95,1-liveSec/Math.max(30,segSec)));
      return(currentIdx-1)+frac;
    }
    return currentIdx;
  }
  if(train.source==='trtc'){
    if(currentIdx<=0)return 0;
    const segSec=getCalibratedSegmentSecSync(line.id,stops[currentIdx-1]?.id,stops[currentIdx]?.id,115);
    const frac=liveSec!=null
      ?Math.max(0.05,Math.min(0.95,1-liveSec/Math.max(30,segSec)))
      :Math.max(0.1,Math.min(0.9,1-(train.progressRatio||0.5)));
    return(currentIdx-1)+frac;
  }
  if(currentIdx>=L-1)return L-1;
  const isExpTrain=line.id==='A'&&String(train.rawCarType||(String(train.serviceType||'').includes('直達')?'EXP':'COM')).toUpperCase()==='EXP';
  const segSec=getCalibratedSegmentSecSync(line.id,stops[currentIdx]?.id,stops[currentIdx+1]?.id,115,isExpTrain);
  const etaFromText=liveSec==null&&train.etaText?parseEtaTextSec(train.etaText):null;
  const effLiveSec=liveSec!=null?liveSec:etaFromText;
  const frac=effLiveSec!=null
    ?Math.max(0.05,Math.min(0.95,1-effLiveSec/Math.max(30,segSec)))
    :Math.max(0.1,Math.min(0.9,train.progressRatio||0.5));
  return currentIdx+frac;
}

function getTrainMatchContext(train,line,nowMs){
  const stops=getOrderedStopsForTrain(train);
  const lookupName=train.source==='trtc'?(train.targetStation||train.stationName):train.stationName;
  let currentIdx=stops.findIndex(s=>s.id===train.stationId||normName(s.name)===normName(lookupName));
  if(currentIdx<0&&train.lineId==='A'){
    const order=line.stations.map(s=>s.id);
    if(train.direction==='UP')order.reverse();
    const pos=order.indexOf(train.stationId);
    if(pos>=0)currentIdx=stops.filter(s=>order.indexOf(s.id)<pos).length-1;
  }
  if(currentIdx<0||!stops[currentIdx])return null;
  const isNtmetroMoving=train.source==='ntmetro'&&train.isInSegment;
  const anchorIdx=isNtmetroMoving?Math.min(stops.length-1,currentIdx+1):currentIdx;
  const liveSec=getLiveCountdownSec(train);
  let anchorMs=(liveSec!=null&&train.countdownTargetTs)?train.countdownTargetTs:nowMs;
  const isInSegmentAfterAnchor=liveSec==null&&train.isInSegment&&train.source!=='trtc';
  if(train.source==='trtc'&&train.isInSegment&&liveSec==null&&currentIdx>0){
    const segSec=getCalibratedSegmentSecSync(line.id,stops[currentIdx-1]?.id,stops[currentIdx]?.id,115);
    anchorMs=nowMs+Math.round(segSec*(1-Math.max(0.1,Math.min(0.9,train.progressRatio||0.5))))*1000;
  }
  const isAtOrigin=currentIdx===0&&!isNtmetroMoving&&!isInSegmentAfterAnchor&&!(train.source==='trtc'&&train.isInSegment);
  const isTymetroLine=train.lineId==='A';
  const isExp=isTymetroLine&&String(train.rawCarType||(String(train.serviceType||'').includes('直達')?'EXP':'COM')).toUpperCase()==='EXP';
  const destClean=normName(train.destination||'');
  const destStObj=(train.destinationKnown!==false&&destClean&&destClean!=='上行'&&destClean!=='下行')
    ?line.stations.find(s=>normName(s.name)===destClean)
    :null;
  const destStationNorm=destStObj?normAlignedStationId(destStObj.id):'';
  const anchorNorm=normAlignedStationId(stops[anchorIdx].id);
  const isAtDest=Boolean(!isInSegmentAfterAnchor&&!train.isInSegment&&destStationNorm&&anchorNorm===destStationNorm);
  const physPos=computeTrainPhysicalPos(train,line,stops,currentIdx,liveSec);
  const branchTag=getYBranchTagForTrain(train,line);
  const nowSec=toServiceSecFromMs(nowMs);
  const anchorSec=toServiceSecFromMs(anchorMs);
  let effectiveSec=anchorSec;
  if(isInSegmentAfterAnchor&&anchorIdx+1<stops.length){
    const segSec=getCalibratedSegmentSecSync(line.id,stops[anchorIdx]?.id,stops[anchorIdx+1]?.id,115,isExp);
    effectiveSec=anchorSec-Math.round(segSec*Math.max(0.1,Math.min(0.9,train.progressRatio||0.5)));
  }
  return{
    train,
    lockKey:buildTrainStableKey(train),
    pinKey:tripPinKey(train),
    stops,
    stopNormSet:new Set(stops.map(s=>normAlignedStationId(s.id))),
    currentIdx,
    anchorIdx,
    anchorNorm,
    destStationNorm,
    nextNorm:(isInSegmentAfterAnchor&&anchorIdx+1<stops.length)?normAlignedStationId(stops[anchorIdx+1].id):null,
    anchorSec,
    effectiveSec,
    nowSec,
    liveSec,
    physPos,
    branchTag,
    isInSegmentAfterAnchor,
    isAtOrigin,
    isAtDest,
    destClean,
    isTymetroLine,
    isExp
  };
}

function isDestCompatible(ctx,trip){
  if(!ctx.destStationNorm||!trip.dest)return true;
  return normAlignedStationId(trip.dest)===ctx.destStationNorm;
}

function tripHasFuturePassedStop(trip,ctx,isLockedTrip,line){
  if(!trip||ctx.currentIdx<=0)return false;
  const earlyLimit=isLockedTrip?120:90;
  for(let k=ctx.currentIdx-1;k>=0;k--){
    const stNorm=normAlignedStationId(ctx.stops[k].id);
    const sec=getTripTimeAtStation(trip,stNorm,line);
    if(sec!=null&&sec>ctx.nowSec+earlyLimit)return true;
  }
  return false;
}

function computeAsymmetricTimePenalty(delaySec,maxLate,maxEarly){
  if(delaySec>maxLate||delaySec<-maxEarly)return null;
  if(delaySec>=0)return delaySec;
  const earlyAbs=-delaySec;
  if(earlyAbs<=60)return earlyAbs;
  return 60+(earlyAbs-60)*1.65;
}

function scoreTripForContext(line,bundle,ctx,trip,isLockedTrip,lockBonusOverride=null){
  if(!isDestCompatible(ctx,trip)||tripHasFuturePassedStop(trip,ctx,isLockedTrip,line))return null;
  const tripStopSec=getTripTimeAtStation(trip,ctx.anchorNorm,line);
  if(tripStopSec==null)return null;
  const maxLate=isLockedTrip?TRIP_LOCK_KEEP_MAX_DIFF_SEC:TRIP_INITIAL_MAX_DIFF_SEC;
  const maxEarly=isLockedTrip?TRIP_LOCK_MAX_EARLY_SEC:TRIP_MAX_EARLY_SEC;
  let score=null;
  let delaySec=0;
  if(ctx.isAtOrigin){
    if(tripStopSec<ctx.nowSec-TRIP_ORIGIN_MAX_PAST_SEC)return null;
    const forwardDiff=tripStopSec-ctx.anchorSec;
    if(forwardDiff>TRIP_ORIGIN_MAX_FORWARD_SEC)return null;
    delaySec=-forwardDiff;
    score=forwardDiff>=0?forwardDiff:(Math.abs(forwardDiff)*2.5+90);
  }else if(ctx.isInSegmentAfterAnchor){
    const nextStopSec=ctx.nextNorm?getTripTimeAtStation(trip,ctx.nextNorm,line):null;
    if(tripStopSec>ctx.anchorSec+120)return null;
    if(nextStopSec!=null){
      if(ctx.anchorSec>nextStopSec+360)return null;
      const ratio=Math.max(0.1,Math.min(0.9,ctx.train.progressRatio||0.5));
      const expectedSec=tripStopSec+(nextStopSec-tripStopSec)*ratio;
      delaySec=ctx.anchorSec-expectedSec;
      score=computeAsymmetricTimePenalty(delaySec,maxLate,maxEarly);
    }else{
      delaySec=ctx.anchorSec-tripStopSec;
      score=computeAsymmetricTimePenalty(delaySec,maxLate,maxEarly);
    }
  }else if(ctx.isAtDest){
    if(tripStopSec>ctx.anchorSec+150)return null;
    const pastDiff=ctx.anchorSec-tripStopSec;
    if(pastDiff>720)return null;
    delaySec=pastDiff;
    score=pastDiff>=0?pastDiff:(Math.abs(pastDiff)*1.6);
  }else{
    delaySec=ctx.anchorSec-tripStopSec;
    score=computeAsymmetricTimePenalty(delaySec,maxLate,maxEarly);
  }
  if(score==null)return null;
  if(isLockedTrip){
    const bonus=lockBonusOverride!=null?lockBonusOverride:(ctx.isAtOrigin?TRIP_ORIGIN_LOCK_BONUS_SEC:TRIP_LOCK_BONUS_SEC);
    score=Math.max(0,score-bonus);
  }
  return{score,delaySec};
}

function medianNumber(arr){
  if(!arr||!arr.length)return 0;
  const s=[...arr].sort((a,b)=>a-b);
  const m=Math.floor(s.length/2);
  return s.length%2===1?s[m]:(s[m-1]+s[m])/2;
}

// 以全方向班次中位數建立各站相對時間軸（含終點站 dest 與區間表補齊）
function buildStationOffsets(line,allDirTrips,direction){
  const offsets=new Map();
  const edgeSamples=new Map();
  const addEdge=(a,b,dt)=>{
    if(!a||!b||a===b||!Number.isFinite(dt)||dt<=0||dt>1800)return;
    const k=`${a}->${b}`;
    if(!edgeSamples.has(k))edgeSamples.set(k,[]);
    edgeSamples.get(k).push(dt);
  };
  for(const item of allDirTrips){
    const tr=item.trip;
    if(!tr||!Array.isArray(tr.stops)||!tr.stops.length)continue;
    for(let i=0;i<tr.stops.length-1;i++){
      addEdge(normAlignedStationId(tr.stops[i][0]),normAlignedStationId(tr.stops[i+1][0]),tr.stops[i+1][1]-tr.stops[i][1]);
    }
    if(tr.dest){
      const lastId=normAlignedStationId(tr.stops[tr.stops.length-1][0]);
      const destNorm=normAlignedStationId(tr.dest);
      const endArr=tr.endArrival??tr.endArrivalSec;
      if(destNorm&&destNorm!==lastId){
        const dt=Number.isFinite(endArr)?(endArr-tr.stops[tr.stops.length-1][1]):getCalibratedSegmentSecSync(line.id,lastId,destNorm,115);
        addEdge(lastId,destNorm,dt);
      }
    }
  }
  const adj=new Map();
  for(const[k,arr]of edgeSamples){
    const[a,b]=k.split('->');
    const med=medianNumber(arr);
    if(!adj.has(a))adj.set(a,[]);
    if(!adj.has(b))adj.set(b,[]);
    adj.get(a).push([b,med]);
    adj.get(b).push([a,-med]);
  }
  const routeStations=direction==='UP'?[...line.stations].reverse():[...line.stations];
  for(let i=0;i<routeStations.length-1;i++){
    const a=normAlignedStationId(routeStations[i].id);
    const b=normAlignedStationId(routeStations[i+1].id);
    if(line.isYBranched){
      const inLeftA=(line.branchLeft||[]).some(s=>normAlignedStationId(s.id)===a);
      const inRightB=(line.branchRight||[]).some(s=>normAlignedStationId(s.id)===b);
      const inRightA=(line.branchRight||[]).some(s=>normAlignedStationId(s.id)===a);
      const inLeftB=(line.branchLeft||[]).some(s=>normAlignedStationId(s.id)===b);
      if((inLeftA&&inRightB)||(inRightA&&inLeftB))continue;
    }
    if(!edgeSamples.has(`${a}->${b}`)){
      const dt=getCalibratedSegmentSecSync(line.id,routeStations[i].id,routeStations[i+1].id,115);
      if(!adj.has(a))adj.set(a,[]);
      if(!adj.has(b))adj.set(b,[]);
      adj.get(a).push([b,dt]);
      adj.get(b).push([a,-dt]);
    }
  }
  const byLen=[...allDirTrips].sort((a,b)=>(b.trip.stops?.length||0)-(a.trip.stops?.length||0));
  const seedId=byLen[0]?.trip?.stops?.[0]?.[0]?normAlignedStationId(byLen[0].trip.stops[0][0]):normAlignedStationId(routeStations[0]?.id||'');
  if(seedId){
    offsets.set(seedId,0);
    const queue=[seedId];
    for(let qi=0;qi<queue.length;qi++){
      const u=queue[qi];
      const uOff=offsets.get(u);
      for(const[v,w]of(adj.get(u)||[])){
        if(!offsets.has(v)){
          offsets.set(v,uOff+w);
          queue.push(v);
        }
      }
    }
  }
  return offsets;
}

function buildTripStopMap(trip,line){
  const m=new Map();
  if(Array.isArray(trip.stops)){
    for(const[stId,sec]of trip.stops){
      m.set(normAlignedStationId(stId),sec);
    }
  }
  if(trip.dest){
    const dNorm=normAlignedStationId(trip.dest);
    if(dNorm&&!m.has(dNorm)){
      const t=getTripTimeAtStation(trip,dNorm,line);
      if(t!=null)m.set(dNorm,t);
    }
  }
  return m;
}

function computeTripCanonicalOrder(item,offsets){
  const vals=[];
  for(const[stNorm,sec]of item.stopMap){
    if(offsets.has(stNorm))vals.push(sec-offsets.get(stNorm));
  }
  if(vals.length)return medianNumber(vals);
  return item.trip.stops?.[0]?.[1]??0;
}

function compareCandidateTrips(a,b){
  if(Math.abs(a.order-b.order)<=240){
    const diffs=[];
    for(const[stNorm,secA]of a.stopMap){
      const secB=b.stopMap.get(stNorm);
      if(secB!=null)diffs.push(secA-secB);
    }
    if(diffs.length){
      const medDiff=medianNumber(diffs);
      if(Math.abs(medDiff)>0.5)return medDiff;
    }
  }
  if(a.order!==b.order)return a.order-b.order;
  const sa=a.trip.stops?.[0]?.[1]??0;
  const sb=b.trip.stops?.[0]?.[1]??0;
  if(sa!==sb)return sa-sb;
  return a.idx-b.idx;
}

function countRelevantSkippedTrips(candidateTrips,q,j,prevCtx,curCtx){
  if(j-q<=1)return 0;
  let skipped=0;
  for(let k=q+1;k<j;k++){
    const sm=candidateTrips[k].stopMap;
    if(sm.has(curCtx.anchorNorm)||sm.has(prevCtx.anchorNorm)){
      skipped++;
    }
  }
  return skipped;
}

// 嚴格保序 + 相鄰誤點一致 + 跳班懲罰的全域動態規劃配對
function solveOrderedMatching(contexts,candidateTrips,scoreMatrix){
  const n=contexts.length;
  const m=candidateTrips.length;
  if(n===0||m===0)return[];
  const validJsByTrain=contexts.map((_,i)=>{
    const js=[];
    for(let j=0;j<m;j++){if(scoreMatrix[i][j]!=null)js.push(j);}
    return js;
  });
  const dp=Array.from({length:n},()=>new Float64Array(m).fill(Infinity));
  const prevI=Array.from({length:n},()=>new Int32Array(m).fill(-1));
  const prevJ=Array.from({length:n},()=>new Int32Array(m).fill(-1));

  for(let i=0;i<n;i++){
    const js=validJsByTrain[i];
    for(const j of js){
      const cur=scoreMatrix[i][j];
      let bestCost=i*TRIP_UNMATCHED_COST+cur.score;
      let bestP=-1;
      let bestQ=-1;
      for(let p=0;p<i;p++){
        const skippedTrains=i-p-1;
        const skipTrainCost=skippedTrains*TRIP_UNMATCHED_COST;
        const pJs=validJsByTrain[p];
        for(const q of pJs){
          if(q>=j)break;
          const prevBase=dp[p][q];
          if(!Number.isFinite(prevBase))continue;
          const prev=scoreMatrix[p][q];
          const delayJump=Math.abs(cur.delaySec-prev.delaySec);
          const delayJumpCost=delayJump>TRIP_DELAY_JUMP_GRACE_SEC
            ?(delayJump-TRIP_DELAY_JUMP_GRACE_SEC)*TRIP_DELAY_JUMP_WEIGHT
            :0;
          const relevantSkipped=countRelevantSkippedTrips(candidateTrips,q,j,contexts[p],contexts[i]);
          const extraSkipped=Math.max(0,relevantSkipped-skippedTrains);
          const skipTripCost=Math.min(TRIP_SKIP_PENALTY_CAP_SEC,extraSkipped*TRIP_SKIP_PENALTY_SEC);
          const cand=prevBase+skipTrainCost+cur.score+delayJumpCost+skipTripCost;
          if(cand<bestCost){
            bestCost=cand;
            bestP=p;
            bestQ=q;
          }
        }
      }
      dp[i][j]=bestCost;
      prevI[i][j]=bestP;
      prevJ[i][j]=bestQ;
    }
  }

  let bestFinalCost=n*TRIP_UNMATCHED_COST;
  let endI=-1;
  let endJ=-1;
  for(let i=0;i<n;i++){
    const tailUnmatched=(n-1-i)*TRIP_UNMATCHED_COST;
    for(const j of validJsByTrain[i]){
      const total=dp[i][j]+tailUnmatched;
      if(total<bestFinalCost){
        bestFinalCost=total;
        endI=i;
        endJ=j;
      }
    }
  }
  const pairs=[];
  let ci=endI;
  let cj=endJ;
  while(ci>=0&&cj>=0){
    pairs.push([ci,cj]);
    const pi=prevI[ci][cj];
    const pj=prevJ[ci][cj];
    ci=pi;
    cj=pj;
  }
  pairs.reverse();
  return pairs;
}

function getValidatedPinKey(ctx,line,dayCode,serviceDate,targetDir,targetIsExp){
  const pin=tripPins.get(ctx.pinKey);
  if(pin&&pin.serviceDate===serviceDate&&pin.lineId===line.id&&pin.direction===targetDir&&(!pin.dayCode||pin.dayCode===dayCode)){
    const isTurnaround=ctx.currentIdx<=1&&Number.isFinite(pin.lastPhysPos)&&pin.lastPhysPos>ctx.physPos+2;
    if(!isTurnaround&&(!ctx.isTymetroLine||isTymetroAlignedExpTrip(pin.trip)===targetIsExp)){
      const bonus=ctx.isAtOrigin?TRIP_ORIGIN_LOCK_BONUS_SEC:(pin.hitCount>=2?TRIP_LOCK_BONUS_SEC+15:TRIP_LOCK_BONUS_SEC);
      return{tripKey:pin.tripKey,bonus,prevHitCount:pin.hitCount||1};
    }
  }
  const locked=alignedTripLockMap.get(ctx.lockKey);
  if(locked&&locked.lineId===line.id&&locked.dayCode===dayCode&&locked.direction===targetDir&&(Date.now()-locked.lastSeenMs)<=TRIP_LOCK_STALE_MS){
    const isTurnaround=ctx.currentIdx<=1&&Number.isFinite(locked.lastPhysPos)&&locked.lastPhysPos>ctx.physPos+2;
    if(!isTurnaround&&(!ctx.isTymetroLine||isTymetroAlignedExpTrip(locked.trip)===targetIsExp)){
      return{tripKey:locked.tripKey,bonus:ctx.isAtOrigin?TRIP_ORIGIN_LOCK_BONUS_SEC:TRIP_LOCK_BONUS_SEC,prevHitCount:1};
    }
  }
  return null;
}

function sortContextsByPhysicalOrder(contexts,offsets){
  return[...contexts].sort((a,b)=>{
    if(Math.abs(b.physPos-a.physPos)>1e-4)return b.physPos-a.physPos;
    if(a.liveSec!=null&&b.liveSec!=null&&a.liveSec!==b.liveSec)return a.liveSec-b.liveSec;
    const oa=a.effectiveSec-(offsets.get(a.anchorNorm)??0);
    const ob=b.effectiveSec-(offsets.get(b.anchorNorm)??0);
    if(oa!==ob)return oa-ob;
    return String(a.lockKey||'').localeCompare(String(b.lockKey||''));
  });
}

function runOrderedGroupMatching(line,bundle,groupContexts,groupTrips,offsets,dayCode,targetDir,targetIsExp){
  if(!groupContexts.length||!groupTrips.length)return[];
  const sortedContexts=sortContextsByPhysicalOrder(groupContexts,offsets);
  const scoreMatrix=sortedContexts.map(ctx=>{
    const prior=getValidatedPinKey(ctx,line,dayCode,bundle.serviceDate,targetDir,targetIsExp);
    return groupTrips.map(item=>{
      const isPrior=Boolean(prior&&prior.tripKey===item.tripKey);
      return scoreTripForContext(line,bundle,ctx,item.trip,isPrior,isPrior?prior.bonus:null);
    });
  });
  let minJ=groupTrips.length;
  let maxJ=-1;
  for(let i=0;i<scoreMatrix.length;i++){
    for(let j=0;j<groupTrips.length;j++){
      if(scoreMatrix[i][j]!=null){
        if(j<minJ)minJ=j;
        if(j>maxJ)maxJ=j;
      }
    }
  }
  if(maxJ<minJ)return[];
  const slicedTrips=groupTrips.slice(minJ,maxJ+1);
  const slicedScores=scoreMatrix.map(row=>row.slice(minJ,maxJ+1));
  const pairs=solveOrderedMatching(sortedContexts,slicedTrips,slicedScores);
  return pairs.map(([i,j])=>({ctx:sortedContexts[i],item:slicedTrips[j]}));
}

function assignAlignedTripsForLineDirection(line,targetTrain,bundle,nowMs){
  const dayCode=bundle.selectedDay?.code||'';
  const targetDir=targetTrain.direction;
  const targetIsExp=targetTrain.lineId==='A'&&String(targetTrain.rawCarType||(String(targetTrain.serviceType||'').includes('直達')?'EXP':'COM')).toUpperCase()==='EXP';
  const rawPool=(state.trainsBySource[line.source]||[]).filter(t=>{
    if(!t||t.lineId!==line.id||t.direction!==targetDir)return false;
    if(t!==targetTrain&&isOutOfServiceTrain(t))return false;
    if(line.id==='A'){
      const tExp=String(t.rawCarType||(String(t.serviceType||'').includes('直達')?'EXP':'COM')).toUpperCase()==='EXP';
      return tExp===targetIsExp;
    }
    return true;
  });
  const targetKey=buildTrainStableKey(targetTrain);
  if(!rawPool.some(t=>buildTrainStableKey(t)===targetKey)){rawPool.push(targetTrain);}

  const poolSig=rawPool.map(t=>`${buildTrainStableKey(t)}@${t.stationId}:${t.isInSegment?1:0}:${Math.round((t.progressRatio||0)*10)}:${t.destination||''}`).sort().join('|');
  const cacheKey=`${line.id}|${targetDir}|${targetIsExp?'EXP':'COM'}|${bundle.serviceDate}|${dayCode}`;
  const cached=tripSolveCache.get(cacheKey);
  if(cached&&cached.epoch===tripSolveEpoch&&cached.poolSig===poolSig&&(nowMs-cached.ts)<3500){
    return cached.resultMap;
  }

  if(alignedTripLockMap.size>160){
    for(const[k,v]of alignedTripLockMap){
      if(nowMs-v.lastSeenMs>TRIP_LOCK_STALE_MS)alignedTripLockMap.delete(k);
    }
  }

  const contexts=rawPool.map(t=>getTrainMatchContext(t,line,nowMs)).filter(Boolean);
  const candidateTrips=[];
  bundle.trips.forEach((trip,idx)=>{
    if(resolveAlignedTripDirection(line,trip)!==targetDir)return;
    if(line.id==='A'&&isTymetroAlignedExpTrip(trip)!==targetIsExp)return;
    candidateTrips.push({
      idx,
      trip,
      tripKey:`${dayCode}:${targetDir}:${idx}`,
      branchTag:getYBranchTagForTrip(trip,line),
      stopMap:buildTripStopMap(trip,line)
    });
  });

  const offsets=buildStationOffsets(line,candidateTrips,targetDir);
  candidateTrips.forEach(c=>{c.order=computeTripCanonicalOrder(c,offsets);});
  candidateTrips.sort(compareCandidateTrips);

  let matchedEntries=[];
  if(line.isYBranched&&targetDir==='UP'&&contexts.every(c=>c.branchTag==='left'||c.branchTag==='right')){
    const leftCtx=contexts.filter(c=>c.branchTag==='left');
    const rightCtx=contexts.filter(c=>c.branchTag==='right');
    const leftTrips=candidateTrips.filter(c=>c.branchTag==='left');
    const rightTrips=candidateTrips.filter(c=>c.branchTag==='right');
    matchedEntries=[
      ...runOrderedGroupMatching(line,bundle,leftCtx,leftTrips,offsets,dayCode,targetDir,targetIsExp),
      ...runOrderedGroupMatching(line,bundle,rightCtx,rightTrips,offsets,dayCode,targetDir,targetIsExp)
    ];
  }else if(line.isYBranched&&targetDir==='DOWN'){
    const trunkCtx=contexts.filter(c=>c.branchTag==='trunk');
    const leftCtx=contexts.filter(c=>c.branchTag==='left');
    const rightCtx=contexts.filter(c=>c.branchTag==='right');
    const trunkMatches=runOrderedGroupMatching(line,bundle,trunkCtx,candidateTrips,offsets,dayCode,targetDir,targetIsExp);
    const usedKeys=new Set(trunkMatches.map(m=>m.item.tripKey));
    let maxTrunkLeftOrder=-Infinity;
    let maxTrunkRightOrder=-Infinity;
    for(const m of trunkMatches){
      if(m.item.branchTag==='left'&&m.item.order>maxTrunkLeftOrder)maxTrunkLeftOrder=m.item.order;
      if(m.item.branchTag==='right'&&m.item.order>maxTrunkRightOrder)maxTrunkRightOrder=m.item.order;
    }
    const leftTrips=candidateTrips.filter(c=>c.branchTag==='left'&&!usedKeys.has(c.tripKey)&&c.order>maxTrunkLeftOrder);
    const rightTrips=candidateTrips.filter(c=>c.branchTag==='right'&&!usedKeys.has(c.tripKey)&&c.order>maxTrunkRightOrder);
    matchedEntries=[
      ...trunkMatches,
      ...runOrderedGroupMatching(line,bundle,leftCtx,leftTrips,offsets,dayCode,targetDir,targetIsExp),
      ...runOrderedGroupMatching(line,bundle,rightCtx,rightTrips,offsets,dayCode,targetDir,targetIsExp)
    ];
  }else{
    matchedEntries=runOrderedGroupMatching(line,bundle,contexts,candidateTrips,offsets,dayCode,targetDir,targetIsExp);
  }

  const resultMap=new Map();
  let pinsDirty=false;
  for(const{ctx,item}of matchedEntries){
    resultMap.set(ctx.lockKey,item.trip);
    const prevPin=tripPins.get(ctx.pinKey);
    const sameTrip=prevPin&&prevPin.tripKey===item.tripKey&&prevPin.serviceDate===bundle.serviceDate;
    const endArr=item.trip.endArrival??item.trip.endArrivalSec;
    const endSec=Number.isFinite(endArr)?endArr:item.trip.stops[item.trip.stops.length-1][1];
    tripPins.set(ctx.pinKey,{
      trip:{...item.trip,estimatedStops:undefined,...(item.trip.estimatedStops?{estimatedStops:[...item.trip.estimatedStops]}:{})},
      tripKey:item.tripKey,
      lineId:line.id,
      direction:targetDir,
      dayCode,
      serviceDate:bundle.serviceDate,
      endSec,
      lastPhysPos:ctx.physPos,
      hitCount:sameTrip?Math.min(10,(prevPin.hitCount||1)+1):1,
      updatedMs:nowMs
    });
    pinsDirty=true;
    alignedTripLockMap.set(ctx.lockKey,{
      trip:item.trip,
      tripKey:item.tripKey,
      lineId:line.id,
      dayCode,
      direction:targetDir,
      destNorm:item.trip.dest?normAlignedStationId(item.trip.dest):'',
      lastPhysPos:ctx.physPos,
      lastSeenMs:nowMs
    });
  }
  for(const ctx of contexts){
    if(!resultMap.has(ctx.lockKey)){
      alignedTripLockMap.delete(ctx.lockKey);
      if(tripPins.delete(ctx.pinKey))pinsDirty=true;
    }
  }
  if(pinsDirty)saveTripPins();
  tripSolveCache.set(cacheKey,{epoch:tripSolveEpoch,poolSig,ts:nowMs,resultMap});
  return resultMap;
}

function pinTripsForActiveLine(){
  const line=getActiveLine();
  if(!LINE_ID_TO_ALIGNED_KEY[line.id])return;
  if(!alignedCache.syncTodayBundleByLineId[line.id]){
    if(!alignedCache.failedTodayBundleByLineId.has(line.id)){
      loadAlignedDayTrips(line.id).then(b=>{
        if(b?.trips?.length&&state.activeLineId===line.id){
          invalidateTripSolveCache();
          pinTripsForActiveLine();
          renderTrack();
        }
      }).catch(()=>{});
    }
    return;
  }
  const activeTrains=(state.trainsBySource[line.source]||[]).filter(t=>t.lineId===line.id);
  const solvedGroups=new Set();
  for(const t of activeTrains){
    const isExp=line.id==='A'&&String(t.rawCarType||(String(t.serviceType||'').includes('直達')?'EXP':'COM')).toUpperCase()==='EXP';
    const gKey=`${t.direction}|${isExp?'EXP':'COM'}`;
    if(solvedGroups.has(gKey))continue;
    solvedGroups.add(gKey);
    matchAlignedTripForTrain(t,line);
  }
}

function matchAlignedTripForTrain(train,line){
  const bundle=alignedCache.syncTodayBundleByLineId[train.lineId];
  if(!bundle||!Array.isArray(bundle.trips)||!bundle.trips.length)return null;
  if(bundle.serviceDate!==getServiceClockNow().dateStr){
    delete alignedCache.syncTodayBundleByLineId[train.lineId];
    alignedTripLockMap.clear();
    invalidateTripSolveCache();
    loadAlignedDayTrips(train.lineId).catch(()=>{});
    return null;
  }
  prunePins();
  const nowMs=Date.now();
  const resultMap=assignAlignedTripsForLineDirection(line,train,bundle,nowMs);
  return resultMap.get(buildTrainStableKey(train))||null;
}
function openTrainTimelineDrawer(train,isAutoSync=false){const line=LINES_DB[train.lineId];const stops=getOrderedStopsForTrain(train);const lookupName=train.source==='trtc'?(train.targetStation||train.stationName):train.stationName;let currentIdx=stops.findIndex(
s=>s.id===train.stationId||normName(s.name)===normName(lookupName)
);if(currentIdx<0&&train.lineId==='A'){const order=line.stations.map(s=>s.id);if(train.direction==='UP')order.reverse();const pos=order.indexOf(train.stationId);if(pos>=0)currentIdx=stops.filter(s=>order.indexOf(s.id)<pos).length-1;}
const etaMap={};if(Array.isArray(train.upcomingStops)){train.upcomingStops.forEach(u=>{etaMap[u.siteCode]=u.etaText;etaMap[normName(u.siteName)]=u.etaText;});}
const nowMs=Date.now();const liveSec=getLiveCountdownSec(train);if(!alignedCache.syncTodayBundleByLineId[train.lineId]&&!alignedCache.failedTodayBundleByLineId.has(train.lineId)){const expectedKey=buildTrainStableKey(train);loadAlignedDayTrips(train.lineId).then(bundle=>{const drawerEl=document.getElementById('trainTimelineDrawer');if(bundle?.trips?.length&&state.selectedTrainKey===expectedKey){openBottomTrainCard(train);if(drawerEl?.classList.contains('open'))openTrainTimelineDrawer(train,true);}
}).catch(()=>{});}
let matchedTrip=matchAlignedTripForTrain(train,line);
const actualTimeMap=new Map();if(matchedTrip&&Array.isArray(matchedTrip.stops)){matchedTrip.stops.forEach(([stId,depSec])=>{const stNorm=normAlignedStationId(stId);if(matchedTrip.estimatedStops&&matchedTrip.estimatedStops.has(stNorm))return;actualTimeMap.set(stNorm,depSec);});}
let displayStops=stops;if(matchedTrip&&Array.isArray(matchedTrip.stops)&&matchedTrip.stops.length){const firstNorm=normAlignedStationId(matchedTrip.stops[0][0]);const destNorm=normAlignedStationId(matchedTrip.dest||matchedTrip.stops[matchedTrip.stops.length-1][0]);const sIdx=stops.findIndex(s=>normAlignedStationId(s.id)===firstNorm);const eIdx=stops.findIndex(s=>normAlignedStationId(s.id)===destNorm);if(sIdx>=0&&eIdx>=sIdx){displayStops=stops.slice(sIdx,eIdx+1);currentIdx=currentIdx>=0?(currentIdx-sIdx):-1;}
}else if(train.destination){const cleanDest=normName(train.destination);if(cleanDest&&cleanDest!=='上行'&&cleanDest!=='下行'){const eIdx=stops.findIndex(s=>normName(s.name)===cleanDest);if(eIdx>=0&&(currentIdx<0||eIdx>=currentIdx)){displayStops=stops.slice(0,eIdx+1);}}}
const crowdHeroHtml=Array.isArray(train.loads)&&train.loads.length?`<div class="crowd-section"><div class="crowd-cars-grid" style="--car-count: ${train.loads.length};">${renderCrowdCarsHtml(train.loads,train.loads.length)}</div><div class="crowd-legend-row"><span>即時車廂擁擠度 (${train.loads.length} 節編組)</span><div class="legend-dots"><span class="legend-item"><i class="legend-swatch" style="background:var(--load-1)"></i>舒適</span><span class="legend-item"><i class="legend-swatch" style="background:var(--load-2)"></i>普通</span><span class="legend-item"><i class="legend-swatch" style="background:var(--load-3)"></i>略擠</span><span class="legend-item"><i class="legend-swatch" style="background:var(--load-4)"></i>擁擠</span></div></div></div>`:'';const isExpTrain=line.id==='A'&&String(train.rawCarType||(String(train.serviceType||'').includes('直達')?'EXP':'COM')).toUpperCase()==='EXP';const liveEtaSecMap=new Map();let lastLiveEtaIdx=-1;displayStops.forEach((st,i)=>{const raw=etaMap[st.id]||etaMap[normName(st.name)];const parsed=parseEtaTextSec(raw);if(parsed!=null){liveEtaSecMap.set(i,parsed);lastLiveEtaIdx=i;}});const timelineRowsHtml=displayStops.map((st,idx)=>{const isPassed=currentIdx>=0&&idx<currentIdx;const isCurrent=idx===currentIdx;const deltaStops=currentIdx>=0?(idx-currentIdx):idx;const isNtmetroMoving=train.source==='ntmetro'&&train.isInSegment;const liveAnchorIdx=(isNtmetroMoving&&currentIdx>=0)?(currentIdx+1):currentIdx;let estTargetMs;if(liveEtaSecMap.has(idx)){estTargetMs=nowMs+liveEtaSecMap.get(idx)*1000;}else if(lastLiveEtaIdx>=0&&idx>lastLiveEtaIdx){let prevLiveIdx=-1;for(let j=idx-1;j>=0;j--){if(liveEtaSecMap.has(j)){prevLiveIdx=j;break;}}const anchorIdx=prevLiveIdx>=0?prevLiveIdx:lastLiveEtaIdx;const travelSec=sumCalibratedTravelSec(line.id,displayStops,anchorIdx,idx,120,isExpTrain);estTargetMs=nowMs+(liveEtaSecMap.get(anchorIdx)+travelSec)*1000;}else if(liveSec!=null&&liveAnchorIdx>=0&&idx>=liveAnchorIdx){const travelSec=sumCalibratedTravelSec(line.id,displayStops,liveAnchorIdx,idx,120,isExpTrain);estTargetMs=train.countdownTargetTs+travelSec*1000;}else if(currentIdx>=0){const travelSec=sumCalibratedTravelSec(line.id,displayStops,currentIdx,idx,120,isExpTrain);estTargetMs=nowMs+(idx>=currentIdx?travelSec:-travelSec)*1000;}else{estTargetMs=nowMs+deltaStops*120000;}
const estDate=new Date(estTargetMs);const hhmm=estDate.toTimeString().slice(0,5);const liveEta=etaMap[st.id]||etaMap[normName(st.name)];const stNorm=normAlignedStationId(st.id);const actualSec=actualTimeMap.has(stNorm)?actualTimeMap.get(stNorm):null;const isActual=actualSec!=null;const endArrSec=matchedTrip?(matchedTrip.endArrival??matchedTrip.endArrivalSec):null;const isMatchedDest=matchedTrip?.dest&&normAlignedStationId(matchedTrip.dest)===stNorm;let fallbackHHMM=hhmm;if(!isActual){let prevActualIdx=-1;for(let j=idx-1;j>=0;j--){if(actualTimeMap.has(normAlignedStationId(displayStops[j].id))){prevActualIdx=j;break;}
}
let nextActualIdx=-1;if(prevActualIdx<0){for(let j=idx+1;j<displayStops.length;j++){if(actualTimeMap.has(normAlignedStationId(displayStops[j].id))){nextActualIdx=j;break;}
}
}
if(prevActualIdx>=0){const prevSec=actualTimeMap.get(normAlignedStationId(displayStops[prevActualIdx].id));const remSec=sumCalibratedTravelSec(line.id,displayStops,prevActualIdx,idx,120,isExpTrain);fallbackHHMM=formatServiceSecHHMMRounded(prevSec+remSec);}else if(nextActualIdx>=0){const nextSec=actualTimeMap.get(normAlignedStationId(displayStops[nextActualIdx].id));const leadSec=sumCalibratedTravelSec(line.id,displayStops,idx,nextActualIdx,120,isExpTrain);fallbackHHMM=formatServiceSecHHMMRounded(Math.max(0,nextSec-leadSec));}else if(liveSec==null&&currentIdx>=0&&train.isInSegment&&train.source!=='trtc'){const stepDir=idx>currentIdx?1:-1;const firstSegSec=idx!==currentIdx
?getCalibratedSegmentSecSync(line.id,displayStops[currentIdx]?.id,displayStops[currentIdx+stepDir]?.id,120,isExpTrain)
:0;const rawTravelSec=sumCalibratedTravelSec(line.id,displayStops,currentIdx,idx,120,isExpTrain);const adjMs=nowMs+(idx>=currentIdx?Math.max(0,rawTravelSec-(train.progressRatio||0.5)*firstSegSec):-rawTravelSec)*1000;fallbackHHMM=new Date(adjMs).toTimeString().slice(0,5);}
}
const displayHHMM=isActual
?formatServiceSecHHMMRounded(actualSec)
:(isMatchedDest&&Number.isFinite(endArrSec)?formatServiceSecHHMMRounded(endArrSec):fallbackHHMM);const estSuffix=isActual?'':'<span class="tl-est-tag">(推算)</span>';let mainTimeHtml=isActual
?displayHHMM
:(liveEta?liveEta:`${displayHHMM}${estSuffix}`);let subTimeText=isPassed
?(isActual?'表定 · 已通過':'已通過')
:isCurrent
?train.statusText
:(isActual?'表定時刻':`預計 ${displayHHMM} (推算)`);if(liveSec!=null&&idx===liveAnchorIdx){mainTimeHtml=`<span data-eta-ts="${train.countdownTargetTs}" data-eta-mode="countdown" data-eta-imminent="1" class="${liveSec<=45?'imminent':''}">${formatCountdown(liveSec)}</span>`;const mmssSpan=`<span data-eta-ts="${train.countdownTargetTs}" data-eta-mode="mmss">${formatMmSs(liveSec)}</span>`;subTimeText=isActual
?`表定 ${displayHHMM} · 倒數 ${mmssSpan}`
:`預計 ${displayHHMM} (推算) · 倒數 ${mmssSpan}`;}else if(isNtmetroMoving&&isCurrent){mainTimeHtml='剛離站';subTimeText=train.statusText;}else if(liveSec!=null&&!isPassed&&liveAnchorIdx>=0&&idx>liveAnchorIdx){const totalWaitSec=Math.max(0,Math.round((estTargetMs-nowMs)/1000));mainTimeHtml=`${displayHHMM}${estSuffix}`;subTimeText=isActual
?`表定 · 約 ${formatCountdown(totalWaitSec)}`
:`約 ${formatCountdown(totalWaitSec)}`;}
const pinTop=isCurrent&&train.isInSegment?(train.source==='trtc'?'18%':'82%'):'50%';const trainPinHtml=isCurrent?`<div class="tl-train-pin" style="top:${pinTop};" title="列車目前位置"><svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2c-4.42 0-8 .5-8 4v9.5C4 17.43 5.57 19 7.5 19L6 20.5v.5h2l2-2h4l2 2h2v-.5L16.5 19c1.93 0 3.5-1.57 3.5-3.5V6c0-3.5-3.58-4-8-4z"/></svg></div>`:'';return`<div class="tl-row ${isPassed?'is-passed':''} ${isCurrent?'is-current':''}"><div class="tl-time-col tabular"><div class="tl-time-main">${mainTimeHtml}</div><div class="tl-time-sub">${subTimeText}</div>${typeof train.delaySec==='number'&&!isPassed?formatDelayBadge(train.delaySec):''}</div><div class="tl-axis-col"><div class="tl-seg-top"></div><div class="tl-seg-bottom"></div><div class="tl-dot"></div>${trainPinHtml}</div><div class="tl-station-col"><div><div class="tl-station-name">${st.name}</div>${renderXferBadges(st.xfer)}</div><span class="tl-station-code tabular">${formatStationFullCode(st,line)}</span></div></div>`;}).join('');const destText=resolveDisplayDestination(train,line,matchedTrip);const displayServiceType=resolveDisplayServiceType(train,destText);const idLabel=train.source==='kmrt'?'列車編號':'車次';const _tlSubEl=document.getElementById('tlDrawerSubtitle');if(_tlSubEl)_tlSubEl.textContent=
`${line.name} · ${idLabel} ${train.trainNo}${train.consist&&train.consist!=='--'?` · 編組 ${train.consist}`:''}${train.carType?` · ${train.carType}`:''}`;const _tlBodyEl=document.getElementById('trainTimelineBody');const _prevTlScroll=isAutoSync?(_tlBodyEl.querySelector('.stop-timeline')?.scrollTop??null):null;_tlBodyEl.innerHTML=`<div class="drawer-train-hero"><div class="btc-route-group"><div class="btc-line-badge tabular" style="background:${line.color};color:${line.contrast};">${line.code}</div><div class="btc-title-wrap"><div class="btc-title"><span class="btc-route-text">${formatRouteHeading(destText)}</span>${displayServiceType?`<span class="service-pill ${train.rawCarType==='EXP'?'exp':''}">${displayServiceType}</span>`:''}</div><div class="btc-meta tabular"><span>${idLabel}: <strong>${train.trainNo}</strong></span>${train.consist&&train.consist!=='--'?`<span>編組: <strong>${train.consist}</strong></span>`:''}${train.carType?`<span>車型: <strong>${train.carType}</strong></span>`:''}${train.isThemed?`<span class="service-pill themed">✦ ${train.liveryName||'彩繪列車'}</span>`:''}</div></div></div>${crowdHeroHtml}</div><div class="stop-timeline">${timelineRowsHtml}</div>`;openDrawer('trainTimelineDrawer');if(_prevTlScroll!=null){const _nextTl=_tlBodyEl.querySelector('.stop-timeline');if(_nextTl)_nextTl.scrollTop=_prevTlScroll;}if(!isAutoSync){requestAnimationFrame(()=>{const curRow=document.querySelector('#trainTimelineBody .tl-row.is-current');if(curRow)curRow.scrollIntoView({behavior:'smooth',block:'center'});});}
}
const expandedPlatformGroups=new Set();function getTransferEntries(line,station){const regionOf=l=>(l.system==='taoyuan'?'taipei':l.system);const keyOf=st=>normName(TRANSFER_NAME_ALIASES[st.name]||st.name);const others=Object.values(LINES_DB)
.filter(l=>l.id!==line.id&&regionOf(l)===regionOf(line))
.map(l=>({line:l,station:l.stations.find(st=>keyOf(st)===keyOf(station))}))
.filter(e=>e.station);return[{line,station},...others];}
async function renderLiveStationBoard(line,station,container){const entries=getTransferEntries(line,station);container.innerHTML=entries.map(e=>`<div data-board-line="${e.line.id}"></div>`).join('');await Promise.all(entries.map(async e=>{const el=container.querySelector(`[data-board-line="${e.line.id}"]`);if(e.line.id!=='A'){renderFallbackStationBoard(e.line,e.station,'',el);return;}
el.innerHTML=`<div class="empty-banner skeleton-pulse">正在查詢桃園機場捷運 ${formatStationFullCode(e.station,e.line)} ${e.station.name} 月台預排系統...</div>`;try{const res=await fetchWithTimeout(`${API_ENDPOINTS.tymetro}?station=${encodeURIComponent(e.station.id)}`);renderTymetroStationPlatforms(e.station,res.data,el);}catch(err){renderFallbackStationBoard(e.line,e.station,'桃捷月台預排端點暫時無回應，以下顯示全線雷達估算進站資訊：',el);}
}));}
function buildCollapsiblePlatformListHtml(rowsHtmlArray,groupId){const total=rowsHtmlArray.length;if(total===0){return'<div style="padding:14px;color:var(--text-muted);font-size:13px;">本時段無正常載客班次</div>';}
if(total<=PLATFORM_DEFAULT_VISIBLE_COUNT){return rowsHtmlArray.join('');}
const primaryHtml=rowsHtmlArray.slice(0,PLATFORM_DEFAULT_VISIBLE_COUNT).join('');const extraHtml=rowsHtmlArray.slice(PLATFORM_DEFAULT_VISIBLE_COUNT).join('');const isOpen=expandedPlatformGroups.has(`extra-${groupId}`);return`${primaryHtml}<div class="platform-extra-list ${isOpen?'expanded':''}" id="extra-${groupId}">${extraHtml}</div><button
type="button"
class="platform-expand-btn tabular"
data-expand-target="extra-${groupId}"
data-total-count="${total}"
aria-expanded="${isOpen}"
>${isOpen?`收合剩餘班次（僅顯示前 ${PLATFORM_DEFAULT_VISIBLE_COUNT} 筆） ▴`:`展開全部班次（共 ${total} 筆） ▾`}</button>`;}
function bindPlatformExpandButtons(container){container.querySelectorAll('.platform-expand-btn').forEach(btn=>{btn.addEventListener('click',()=>{const targetId=btn.dataset.expandTarget;const total=btn.dataset.totalCount;const extraEl=document.getElementById(targetId);if(!extraEl)return;const isExpanded=extraEl.classList.toggle('expanded');if(isExpanded)expandedPlatformGroups.add(targetId);else expandedPlatformGroups.delete(targetId);btn.setAttribute('aria-expanded',String(isExpanded));btn.textContent=isExpanded
?`收合剩餘班次（僅顯示前 ${PLATFORM_DEFAULT_VISIBLE_COUNT} 筆） ▴`
:`展開全部班次（共 ${total} 筆） ▾`;});});}
let boardModeScrubberApi=null;let boardModeStationId=null;function renderStationBoardShell(line,station){const body=document.getElementById('stationBoardBody');let modeTabsEl=document.getElementById('boardModeTabs');if(!modeTabsEl){body.innerHTML=`<div class="board-mode-tabs" id="boardModeTabs" style="--seg-count: 2;" role="tablist" aria-label="看板模式切換"><span class="seg-thumb" aria-hidden="true"></span><button type="button" class="board-mode-tab ${state.activeBoardMode==='live'?'active':''}" data-board-mode="live" aria-selected="${state.activeBoardMode==='live'}">即時動態</button><button type="button" class="board-mode-tab ${state.activeBoardMode==='timetable'?'active':''}" data-board-mode="timetable" aria-selected="${state.activeBoardMode==='timetable'}">班次時刻表</button></div><div id="stationBoardContent"></div>`;modeTabsEl=document.getElementById('boardModeTabs');boardModeScrubberApi=attachSegmentedScrubber(
modeTabsEl,['live','timetable'],()=>state.activeBoardMode,(nextMode)=>{if(state.activeBoardMode===nextMode)return;state.activeBoardMode=nextMode;openStationBoardDrawer(boardModeStationId);},'.board-mode-tab','boardMode'
);}else{modeTabsEl.querySelectorAll('.board-mode-tab').forEach(btn=>{const isOn=btn.dataset.boardMode===state.activeBoardMode;btn.classList.toggle('active',isOn);btn.setAttribute('aria-selected',String(isOn));});if(boardModeScrubberApi)boardModeScrubberApi.sync(false);}
boardModeStationId=station.id;return document.getElementById('stationBoardContent');}
async function renderAlignedStationTimetable(line,station){const container=document.getElementById('stationBoardContent')||document.getElementById('stationBoardBody');container.innerHTML=`<div class="empty-banner skeleton-pulse">正在載入 ${line.name} ${station.name} 對齊時刻表...</div>`;const bundle=await loadAlignedDayTrips(line.id,state.activeTimetableDayCode);if(!bundle||!bundle.trips.length){const keyHint=LINE_ID_TO_ALIGNED_KEY[line.id]||line.id;container.innerHTML=`<div class="empty-banner">目前尚無 ${line.name} 的對齊時刻表資料（<code>https://raw.githubusercontent.com/maichouyu/metro-live-status/main/aligned/${keyHint}/</code>）。</div>`;return;}
const{meta,segJson,selectedDay,trips}=bundle;state.activeTimetableDayCode=selectedDay.code;const{secOfServiceDay}=getServiceClockNow();const upcomingByDir={UP:[],DOWN:[]};trips.forEach(tr=>{const hit=tr.stops.find(([sid])=>normAlignedStationId(sid)===normAlignedStationId(station.id));if(!hit)return;const depSec=hit[1];if(depSec<secOfServiceDay-30)return;const dirKey=resolveAlignedTripDirection(line,tr);const destName=getAlignedStationName(line,segJson,tr.dest);const endArrText=tr.endArrival?fmtServiceSecHHMM(tr.endArrival):'--:--';upcomingByDir[dirKey].push({depSec,waitSec:Math.max(0,depSec-secOfServiceDay),destName,destId:tr.dest,endArrText,stopCount:tr.stops.length
});});upcomingByDir.UP.sort((a,b)=>a.depSec-b.depSec);upcomingByDir.DOWN.sort((a,b)=>a.depSec-b.depSec);const renderDirCard=(dirTitle,items,groupId)=>{const nowMs=Date.now();const rows=items.map(it=>{const targetTs=nowMs+it.waitSec*1000;const isImminent=it.waitSec<=180;return`<div class="arrival-item"><div><div class="arrival-dest"><span>往 ${it.destName}</span></div><div class="arrival-sub tabular"><span>終點預計抵達 ${it.endArrText}</span><span>沿途 ${it.stopCount} 站</span></div></div><div class="arrival-eta-box tabular"><div class="arrival-countdown ${isImminent?'imminent':''}" data-eta-ts="${targetTs}" data-eta-mode="countdown" data-eta-imminent="1">${formatCountdown(it.waitSec)}</div><div class="arrival-sched">表定發車 ${fmtServiceSecHHMM(it.depSec)}</div></div></div>`;});return`<div class="platform-group-card"><div class="platform-group-head"><div class="platform-dir-title"><span class="line-code-chip tabular" style="background:${line.color};color:${line.contrast};">${line.code}</span><span>${dirTitle}</span></div><span class="tabular" style="font-size:11.5px;color:var(--text-secondary);">剩餘 ${items.length} 班</span></div>${buildCollapsiblePlatformListHtml(rows,groupId)}</div>`;};const dayBarKey=`${line.id}:${meta.days.map(d=>d.code).join(',')}`;let dayBarEl=container.querySelector('#ttDayBar');let listAreaEl=container.querySelector('#ttListArea');if(!dayBarEl||dayBarEl.dataset.dayKey!==dayBarKey){container.innerHTML=`<div class="tt-day-bar" id="ttDayBar" data-day-key="${dayBarKey}">${meta.days.map(d=>`<button type="button" class="tt-day-chip ${d.code===selectedDay.code?'active':''}" data-tt-day="${d.code}">${d.label||d.code}${d.trips!=null?` (${d.trips}班)`:''}</button>`).join('')}</div><div id="ttListArea"></div>`;dayBarEl=container.querySelector('#ttDayBar');listAreaEl=container.querySelector('#ttListArea');dayBarEl.querySelectorAll('[data-tt-day]').forEach(btn=>{btn.addEventListener('click',()=>{if(state.activeTimetableDayCode===btn.dataset.ttDay)return;state.activeTimetableDayCode=btn.dataset.ttDay;renderAlignedStationTimetable(line,station);});});}else{dayBarEl.querySelectorAll('[data-tt-day]').forEach(btn=>{btn.classList.toggle('active',btn.dataset.ttDay===selectedDay.code);});}
listAreaEl.innerHTML=`${renderDirCard(line.upLabel,upcomingByDir.UP,'tt-up')}${renderDirCard(line.downLabel,upcomingByDir.DOWN,'tt-down')}`;bindPlatformExpandButtons(listAreaEl);}
async function openStationBoardDrawer(stationId){if(state.activeStationId!==stationId){state.activeTimetableDayCode=null;expandedPlatformGroups.clear();}
state.activeStationId=stationId;const line=getActiveLine();const station=line.stations.find(s=>s.id===stationId);if(!station)return;document.getElementById('stDrawerTitle').textContent=`${station.name}（${formatStationFullCode(station,line)}）`;const lineNames=state.activeBoardMode==='live'
?getTransferEntries(line,station).map(e=>e.line.name).join('、')
:line.name;document.getElementById('stDrawerSubtitle').textContent=`${lineNames} · 月台即時進站與對齊時刻表`;openDrawer('stationBoardDrawer');const container=renderStationBoardShell(line,station);if(state.activeBoardMode==='timetable'){await renderAlignedStationTimetable(line,station);return;}
await renderLiveStationBoard(line,station,container);}
function getTymetroDepartSec(item,nowMs){if(typeof item.departureCountdownSec==='number')return Math.round(item.departureCountdownSec);const depMs=parseScheduleTimeToTodayMs(item.estDepartureTime,0);return depMs!=null?Math.round((depMs-nowMs)/1000):null;}
function renderTymetroStationPlatforms(station,data,body){const platforms=data?.platforms||{};const fetchedAtMs=Date.now();const dirConfigs=[
{key:'UP',title:LINES_DB.A.upLabel},{key:'DOWN',title:LINES_DB.A.downLabel}
];const hasAnyData=dirConfigs.some(d=>Array.isArray(platforms[d.key])&&platforms[d.key].length>0);if(!hasAnyData){const entries=Object.entries(platforms);if(!entries.length){renderFallbackStationBoard(LINES_DB.A,station,'目前無未來預排班次資料，顯示即時線上列車：',body);return;}
}
body.innerHTML=dirConfigs.map((dirCfg,groupIdx)=>{const rawList=Array.isArray(platforms[dirCfg.key])?platforms[dirCfg.key]:[];const filteredList=rawList
.filter(item=>{if(isOutOfServiceTrain(item))return false;if(!isTymetroTrainStoppingAt(item,station.id))return false;const cdRaw=item.countdownSec;if(typeof cdRaw==='number'){if(cdRaw>0)return true;const depSec=getTymetroDepartSec(item,fetchedAtMs);return depSec!=null?depSec>-15:cdRaw>=-15;}
const schedMs=parseScheduleTimeToTodayMs(item.scheduleTime,item.delaySec);if(schedMs!=null&&schedMs<fetchedAtMs-15000)return false;return true;})
.map(item=>{let realCdSec=null;if(typeof item.countdownSec==='number'&&!isNaN(item.countdownSec)){realCdSec=Math.max(0,Math.round(item.countdownSec));}else{const schedMs=parseScheduleTimeToTodayMs(item.scheduleTime,item.delaySec);if(schedMs!=null)realCdSec=Math.max(0,Math.round((schedMs-fetchedAtMs)/1000));}
return{...item,_realCdSec:realCdSec};})
.sort((a,b)=>(a._realCdSec??999999)-(b._realCdSec??999999));const rowHtmlList=filteredList.map((item,idx)=>{const isExp=String(item.rawCarType||(String(item.serviceType||'').includes('直達')?'EXP':'COM')).toUpperCase()==='EXP';const cd=item._realCdSec;const tyCacheKey=`tymetro-st:${station.id}:${dirCfg.key}:${item.setTripNum||item.tripNum||item.trainSeq||item.consist||idx}:${item.eventType||'A'}`;const targetTs=resolveSmoothCountdownTargetTs(tyCacheKey,cd,fetchedAtMs);const platformTag=item.platform?`<span>第 <strong>${String(item.platform).replace(/^PL/i,'')}</strong> 月台</span>`:'';const miniCars=Array.isArray(item.loads)&&item.loads.length
?`<div class="crowd-cars-grid" style="--car-count:${item.loads.length}; margin-top:6px; max-width:180px;">${renderCrowdCarsHtml(item.loads,item.loads.length)}</div>`
:'';const isDeparture=item.eventType==='D';const depSec=getTymetroDepartSec(item,fetchedAtMs);const isDwelling=!isDeparture&&cd===0;const schedLabel=item.scheduleTime&&item.scheduleTime===item.estDepartureTime?'表定發車':'表定';const etaNote=isDwelling&&depSec!=null&&depSec>0
?`<div class="arrival-sched"><span data-eta-ts="${fetchedAtMs+depSec*1000}" data-eta-mode="mmss">${formatMmSs(depSec)}</span> 後離站</div>`
:isDeparture?'<div class="arrival-sched">發車倒數</div>':'';const etaHtml=isDwelling
?`<div class="arrival-countdown imminent">停靠中</div>`
:targetTs!=null
?`<div class="arrival-countdown ${cd<=45?'imminent':''}" data-eta-ts="${targetTs}" data-eta-mode="${isDeparture?'mmss':'countdown'}" data-eta-imminent="1">${isDeparture?formatMmSs(cd):formatCountdown(cd)}</div>`
:`<div class="arrival-countdown">--</div>`;return`<div class="arrival-item" data-ty-idx="${dirCfg.key}-${idx}"><div><div class="arrival-dest"><span class="service-pill ${isExp?'exp':''}">${isExp?'直達車 EXP':'普通車 COM'}</span><span>往 ${item.destination}</span></div><div class="arrival-sub tabular">${platformTag}<span>編組: <strong>${item.consist||'--'}</strong></span><span>車次: ${item.setTripNum||item.tripNum||item.trainSeq||'--'}</span>${formatDelayBadge(item.delaySec)}</div>${miniCars}</div><div class="arrival-eta-box tabular">${etaHtml}${etaNote}<div class="arrival-sched">${schedLabel} ${item.scheduleTime||'--:--'}</div></div></div>`;});const safeGroupId=`ty-${groupIdx}-${dirCfg.key}`;return`<div class="platform-group-card"><div class="platform-group-head"><div class="platform-dir-title"><span class="line-code-chip tabular" style="background:#8246AF;color:#FFF;" aria-hidden="true"></span><span>${dirCfg.title}</span></div><span class="tabular" style="font-size:11.5px;color:var(--text-secondary);">共 ${filteredList.length} 班預排</span></div>${buildCollapsiblePlatformListHtml(rowHtmlList,safeGroupId)}</div>`;}).join('');bindPlatformExpandButtons(body);}
function renderFallbackStationBoard(line,station,noticeText,body){const trains=line.id===state.activeLineId
?getFilteredTrainsForActiveLine()
:(state.trainsBySource[line.source]||[]).filter(t=>t.lineId===line.id);const nowMs=Date.now();let routeStations=line.stations;let excludedBranchIds=null;if(line.isYBranched){const inLeft=line.branchLeft.some(s=>s.id===station.id);const inRight=line.branchRight.some(s=>s.id===station.id);if(inLeft){routeStations=[...line.branchLeft,...line.trunkStations];excludedBranchIds=new Set(line.branchRight.map(s=>s.id));}else if(inRight){routeStations=[...line.branchRight,...line.trunkStations];excludedBranchIds=new Set(line.branchLeft.map(s=>s.id));}
}
const stIdx=routeStations.findIndex(s=>s.id===station.id);const calcIncoming=(dir)=>{return trains
.filter(t=>{if(t.direction!==dir)return false;if(isOutOfServiceTrain(t))return false;if(line.id==='A'&&!isTymetroTrainStoppingAt(t,station.id))return false;if(excludedBranchIds&&excludedBranchIds.has(t.stationId))return false;if(line.isYBranched){const inLeft=line.branchLeft.some(s=>s.id===station.id);const inRight=line.branchRight.some(s=>s.id===station.id);const dest=normName(t.destination);if(inLeft&&dir==='UP'&&(dest.includes('蘆洲')||dest.includes('漁人碼頭')))return false;if(inRight&&dir==='UP'&&(dest.includes('迴龍')||dest.includes('崁頂')))return false;}
return true;})
.map(t=>{if(Array.isArray(t.upcomingStops)){const hit=t.upcomingStops.find(u=>u.siteCode===station.id||normName(u.siteName)===normName(station.name));if(hit){return{train:t,etaLabel:hit.etaText,etaTargetTs:null,estSec:0,stopsAway:0,isExactLive:true};}
}
let tIdx=findStationIndexInList(routeStations,t);if(t.source==='ntmetro'&&t.isInSegment&&t.targetStationId){const targetIdx=routeStations.findIndex(
s=>s.id===t.targetStationId||(t.targetStation&&normName(s.name)===normName(t.targetStation))
);if(targetIdx>=0)tIdx=targetIdx;}
if(tIdx<0||stIdx<0)return null;const diff=dir==='UP'?(tIdx-stIdx):(stIdx-tIdx);if(diff<0)return null;if(line.id==='A'&&diff===0&&t.isInSegment)return null;const liveSec=getLiveCountdownSec(t);if(liveSec!=null){if(diff===0){return{train:t,etaLabel:formatCountdown(liveSec),etaTargetTs:t.countdownTargetTs,estSec:liveSec,stopsAway:0,isExactLive:true
};}
const travelSec=sumCalibratedTravelSec(line.id,routeStations,tIdx,stIdx,115);const estSec=liveSec+travelSec;return{train:t,etaLabel:formatCountdown(estSec),etaTargetTs:nowMs+estSec*1000,estSec,stopsAway:diff,isExactLive:false
};}
let estSec;let etaLabel;if(t.source==='trtc'&&diff===0&&t.isInSegment){const prevIdx=dir==='UP'?tIdx+1:tIdx-1;const segSec=(prevIdx>=0&&prevIdx<routeStations.length)
?getCalibratedSegmentSecSync(line.id,routeStations[prevIdx].id,routeStations[tIdx].id,115)
:115;estSec=Math.max(20,Math.round(segSec*(1-(t.progressRatio||0.5))));etaLabel=formatCountdown(estSec);}else{const rawTravelSec=sumCalibratedTravelSec(line.id,routeStations,tIdx,stIdx,115);const stepDir=stIdx>tIdx?1:-1;const firstSegSec=diff>0
?getCalibratedSegmentSecSync(line.id,routeStations[tIdx]?.id,routeStations[tIdx+stepDir]?.id,115)
:115;estSec=Math.max(0,Math.round(rawTravelSec-(t.progressRatio||0)*firstSegSec));etaLabel=diff===0&&(t.progressRatio||0)<0.2?'進站 / 停靠中':formatCountdown(estSec);}
const isWaitingTerminal=(()=>{if(t.isInSegment||line.isCircular)return false;const statusStr=String(t.statusText||'');if(statusStr.includes('待發')||statusStr.includes('折返'))return true;const curSt=routeStations[tIdx];if(!curSt)return false;const isTerm=isStationTerminal(curSt,tIdx,routeStations.length,line);return isTerm&&diff>0;})();return{train:t,etaLabel,etaTargetTs:null,estSec,stopsAway:diff,isExactLive:false,isWaitingTerminal
};})
.filter(Boolean)
.sort((a,b)=>a.estSec-b.estSec||a.stopsAway-b.stopsAway);};const upList=calcIncoming('UP');const downList=calcIncoming('DOWN');const todayBundle=alignedCache.syncTodayBundleByLineId[line.id]||null;const getTimetableFallbackItems=(dirKey)=>{if(!todayBundle||!Array.isArray(todayBundle.trips)||!todayBundle.trips.length)return[];const{secOfServiceDay}=getServiceClockNow();return todayBundle.trips
.map(tr=>{const hit=tr.stops.find(([sid])=>normAlignedStationId(sid)===normAlignedStationId(station.id));if(!hit)return null;const depSec=hit[1];if(depSec<secOfServiceDay-30)return null;if(resolveAlignedTripDirection(line,tr)!==dirKey)return null;return{depSec,waitSec:Math.max(0,depSec-secOfServiceDay),destName:getAlignedStationName(line,todayBundle.segJson,tr.dest)
};})
.filter(Boolean)
.sort((a,b)=>a.depSec-b.depSec)
.slice(0,PLATFORM_DEFAULT_VISIBLE_COUNT);};let needLoadTimetable=false;const renderDirBlock=(dirKey,dirTitle,items,groupId)=>{const ttItemsForDir=getTimetableFallbackItems(dirKey);const hasWaitingTerminal=items.some(it=>it.isWaitingTerminal);if(hasWaitingTerminal&&!todayBundle&&!alignedCache.failedTodayBundleByLineId.has(line.id)){needLoadTimetable=true;}
const hasLiveCountdown=items.some(it=>it.etaTargetTs!=null);const allWaitingTerminalWithTt=items.length>0&&items.every(it=>it.isWaitingTerminal)&&ttItemsForDir.length>0;let badgeLabel=allWaitingTerminalWithTt
?`時刻表預估 (${items.length})`
:hasLiveCountdown
?`即時倒數 (${items.length})`
:`即時雷達推算 (${items.length})`;let ttCursor=0;const rowHtmlList=items.map(({train,etaLabel,etaTargetTs,estSec,stopsAway,isExactLive,isWaitingTerminal})=>{let useTtItem=null;if(isWaitingTerminal&&ttCursor<ttItemsForDir.length){useTtItem=ttItemsForDir[ttCursor++];}
let etaHtml;let subEtaHtml;let statusPillExtra='';if(useTtItem){const targetTs=nowMs+useTtItem.waitSec*1000;const isImminent=useTtItem.waitSec<=180;const schedText=fmtServiceSecHHMM(useTtItem.depSec);statusPillExtra=`<span class="service-pill tt-est">時刻表預估</span>`;etaHtml=`<div class="arrival-countdown ${isImminent?'imminent':''}" data-eta-ts="${targetTs}" data-eta-mode="eta-minutes" data-eta-imminent="1">${formatEtaMinutesLabel(useTtItem.waitSec)}</div>`;subEtaHtml=`<div class="arrival-sched">表定 ${schedText} · 距 ${stopsAway} 站</div>`;}else{const isImminent=etaTargetTs!=null?estSec<=45:stopsAway<=1;etaHtml=etaTargetTs!=null
?`<div class="arrival-countdown ${isImminent?'imminent':''}" data-eta-ts="${etaTargetTs}" data-eta-mode="countdown" data-eta-imminent="1">${etaLabel}</div>`
:`<div class="arrival-countdown ${isImminent?'imminent':''}">${etaLabel}</div>`;subEtaHtml=isExactLive&&etaTargetTs!=null
?`<div class="arrival-sched">即時倒數 <span data-eta-ts="${etaTargetTs}" data-eta-mode="mmss">${formatMmSs(estSec)}</span></div>`
:`<div class="arrival-sched">${stopsAway===0?(train.isInSegment?'前區間駛近':'本站'):`距 ${stopsAway} 站`}</div>`;}
const miniCars=Array.isArray(train.loads)&&train.loads.length
?`<div class="crowd-cars-grid" style="--car-count:${train.loads.length}; margin-top:6px; max-width:210px;">${renderCrowdCarsHtml(train.loads,train.loads.length)}</div>`
:'';const idLabel=train.source==='kmrt'?'列車':'車次';const locLabel=isWaitingTerminal?'端點待發':(train.isInSegment?'正開往':'目前位於');const locStation=train.targetStation||train.stationName;return`<div class="arrival-item" data-board-train="${train.uid}"><div><div class="arrival-dest">${statusPillExtra}${line.id==='A'
?`<span class="service-pill ${train.rawCarType==='EXP'?'exp':''}">${train.rawCarType==='EXP'?'直達車 EXP':'普通車 COM'}</span>`
:(train.serviceType?`<span class="service-pill">${train.serviceType==='全程車'?'全程':train.serviceType}</span>`:'')}${train.isThemed?`<span class="service-pill themed">✦ ${train.liveryName||'彩繪列車'}</span>`:''}<span>→ ${resolveDisplayDestination(train,line)}</span></div><div class="arrival-sub tabular"><span>${idLabel}: ${train.trainNo}</span>${train.consist&&train.consist!=='--'?`<span>編組: ${train.consist}</span>`:''}${train.carType?`<span>${train.carType}</span>`:''}<span>${locLabel}: ${locStation}</span></div>${miniCars}</div><div class="arrival-eta-box tabular">${etaHtml}${subEtaHtml}</div></div>`;});let listContentHtml='';if(items.length===0){const ttItems=getTimetableFallbackItems(dirKey);if(ttItems.length>0){badgeLabel=`時刻表預估 (${ttItems.length})`;listContentHtml=ttItems.map(it=>{const targetTs=nowMs+it.waitSec*1000;const isImminent=it.waitSec<=180;const schedText=fmtServiceSecHHMM(it.depSec);return`<div class="arrival-item"><div><div class="arrival-dest"><span class="service-pill tt-est">時刻表預估</span><span>→ ${it.destName}</span></div><div class="arrival-sub tabular"><span>表定時刻：<strong>${schedText}</strong></span><span>尚未從端點站發車</span></div></div><div class="arrival-eta-box tabular"><div class="arrival-countdown ${isImminent?'imminent':''}" data-eta-ts="${targetTs}" data-eta-mode="eta-minutes" data-eta-imminent="1">${formatEtaMinutesLabel(it.waitSec)}</div><div class="arrival-sched">${schedText}</div></div></div>`;}).join('');}else if(!todayBundle&&!alignedCache.failedTodayBundleByLineId.has(line.id)){needLoadTimetable=true;badgeLabel='讀取時刻表中...';listContentHtml='<div style="padding:14px;color:var(--text-muted);font-size:13px;">正在讀取對齊時刻表預估下一班時間...</div>';}else{listContentHtml=buildCollapsiblePlatformListHtml([],groupId);}
}else{listContentHtml=buildCollapsiblePlatformListHtml(rowHtmlList,groupId);}
return`<div class="platform-group-card"><div class="platform-group-head"><div class="platform-dir-title"><span class="line-code-chip tabular" style="background:${line.color};color:${line.contrast};">${line.code}</span><span>${dirTitle}</span></div><span class="tabular" style="font-size:11.5px;color:var(--text-secondary);">${badgeLabel}</span></div>${listContentHtml}</div>`;};body.innerHTML=`${noticeText?`<div class="notice-banner">${noticeText}</div>`:''}${renderDirBlock('UP',line.upLabel,upList,`fb-${line.id}-up`)}${renderDirBlock('DOWN',line.downLabel,downList,`fb-${line.id}-down`)}`;if(needLoadTimetable&&!alignedCache.pendingTodayBundleByLineId.has(line.id)){alignedCache.pendingTodayBundleByLineId.add(line.id);loadAlignedDayTrips(line.id)
.then(bundle=>{if(!bundle?.trips?.length)alignedCache.failedTodayBundleByLineId.add(line.id);})
.catch(()=>{alignedCache.failedTodayBundleByLineId.add(line.id);})
.finally(()=>{alignedCache.pendingTodayBundleByLineId.delete(line.id);if(
body.isConnected&&
state.activeBoardMode==='live'&&
document.getElementById('stationBoardDrawer').classList.contains('open')
){renderFallbackStationBoard(line,station,noticeText,body);}
});}
bindPlatformExpandButtons(body);body.querySelectorAll('.arrival-item[data-board-train]').forEach(row=>{row.addEventListener('click',()=>{const uid=row.dataset.boardTrain;const found=trains.find(t=>t.uid===uid);if(found){closeAllDrawers();if(found.lineId!==state.activeLineId){state.activeSystem=LINES_DB[found.lineId].system;selectLine(found.lineId);}
openBottomTrainCard(found);openTrainTimelineDrawer(found);}
});});}
function openDrawer(drawerId){document.getElementById('drawerBackdrop').classList.add('open');document.getElementById(drawerId).classList.add('open');}
function closeAllDrawers(){document.getElementById('drawerBackdrop').classList.remove('open');document.querySelectorAll('.slide-drawer').forEach(d=>d.classList.remove('open'));}
function syncOpenOverlays(){if(state.selectedTrainUid||state.selectedTrainKey){const line=getActiveLine();const list=state.trainsBySource[line.source]||[];const fresh=list.find(t=>t.uid===state.selectedTrainUid)||
list.find(t=>
t.lineId===line.id&&
t.trainNo!=='--'&&
state.selectedTrainKey===buildTrainStableKey(t)
);if(fresh){state.selectedTrainUid=fresh.uid;state.selectedTrainKey=buildTrainStableKey(fresh);openBottomTrainCard(fresh);if(document.getElementById('trainTimelineDrawer').classList.contains('open')){openTrainTimelineDrawer(fresh,true);}
}
}
if(
state.activeStationId&&
state.activeBoardMode==='live'&&
document.getElementById('stationBoardDrawer').classList.contains('open')
){const line=getActiveLine();const station=line.stations.find(s=>s.id===state.activeStationId);if(station){getTransferEntries(line,station).forEach(e=>{const el=document.querySelector(`#stationBoardContent [data-board-line="${e.line.id}"]`);if(el&&e.line.id!=='A')renderFallbackStationBoard(e.line,e.station,'',el);});}
}
}
function initApp(){initTheme();updateBackToTop();systemScrubberApi=attachSegmentedScrubber(
document.getElementById('systemTabs'),['taipei','taoyuan','taichung','kaohsiung'],()=>state.activeSystem,(sysId)=>selectSystem(sysId),'.system-tab','sys'
);document.addEventListener('keydown',(e)=>{if(e.key==='Escape'){closeAllDrawers();const hp=document.getElementById('healthPopover');if(hp)hp.classList.remove('open');}
});document.getElementById('manualRefreshBtn').addEventListener('click',()=>{pollAllApis(true);});const healthBtn=document.getElementById('apiHealthBtn');const healthPopover=document.getElementById('healthPopover');healthBtn.addEventListener('click',(e)=>{e.stopPropagation();renderHealthPopover();healthPopover.classList.toggle('open');});document.addEventListener('click',(e)=>{if(!healthPopover.contains(e.target)&&!healthBtn.contains(e.target)){healthPopover.classList.remove('open');}
});document.getElementById('bottomTrainCard').addEventListener('click',(e)=>{if(e.target.closest('#btcCloseBtn'))return;const line=getActiveLine();const train=(state.trainsBySource[line.source]||[]).find(t=>t.uid===state.selectedTrainUid);if(train)openTrainTimelineDrawer(train);});document.getElementById('btcCloseBtn').addEventListener('click',(e)=>{e.stopPropagation();hideBottomTrainCard();});document.getElementById('drawerBackdrop').addEventListener('click',closeAllDrawers);document.getElementById('closeTimelineDrawerBtn').addEventListener('click',closeAllDrawers);document.getElementById('closeStationDrawerBtn').addEventListener('click',closeAllDrawers);document.getElementById('locateTrainOnTrackBtn').addEventListener('click',()=>{closeAllDrawers();const el=document.querySelector(`.train-marker[data-train-uid="${state.selectedTrainUid}"]`);if(el)el.scrollIntoView({behavior:'smooth',block:'center'});});document.getElementById('refreshStationBoardBtn').addEventListener('click',()=>{if(state.activeStationId)openStationBoardDrawer(state.activeStationId);});applyLineTheme(getActiveLine());renderNavigation();renderTrack();loadTaiwanHolidayCalendar(getServiceClockNow().year);warmAlignedSegmentsForLine(state.activeLineId);pollAllApis();const pollSec=Math.round(POLL_INTERVAL_MS/1000);setInterval(()=>{state.countdownSec=state.countdownSec>1?state.countdownSec-1:pollSec;if(state.lastPollTime){document.getElementById('lastUpdateText').textContent=
`更新 ${formatClock(state.lastPollTime)} · ${state.countdownSec}s 後輪詢`;}
tickTmrtDwellTransitions();tickLiveCountdownDom();},1000);setInterval(()=>{if(!document.hidden)pollAllApis(false);},POLL_INTERVAL_MS);document.addEventListener('visibilitychange',()=>{if(!document.hidden)pollAllApis(true);});window.addEventListener('focus',()=>{if(!document.hidden)pollAllApis(true);});}
document.addEventListener('DOMContentLoaded',initApp);

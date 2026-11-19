(function(root,factory){const core=factory();if(typeof module==='object'&&module.exports)module.exports=core;else root.AtlasCore=core;})(typeof globalThis!=='undefined'?globalThis:this,function(){
'use strict';
const PASTELS={unknown:'#e8e9e7'},LANGUAGE_NAMES={unknown:'Unknown'};
const normalize=v=>String(v??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim().replace(/\s+/g,' ');
function safeUrl(value){try{const url=new URL(value);return ['http:','https:'].includes(url.protocol)?url.href:null;}catch{return null;}}
function populationPasses(value,f){return value==null?!!f.showUnknown:Number.isFinite(value)&&value>f.minPopulation&&value<f.maxPopulation;}
function travelPasses(t,mode){return mode==='both'?!!(t?.air&&t?.rail):mode==='either'?!!(t?.air||t?.rail):true;}
function transportFact(p,access,types={international:true,domestic:true}){const r=access.places?.[p.id];if(!r)return {rail:false,air:false,station:null,airport:null,railKm:null,airKm:null};const choices=[];if(types.international&&r[2]>=0)choices.push([r[2],r[3]]);if(types.domestic&&r[4]>=0)choices.push([r[4],r[5]]);choices.sort((a,b)=>a[1]-b[1]);const a=choices[0];return {rail:r[0]>=0&&r[1]!=null&&r[1]<=access.railThresholdKm,air:!!a&&a[1]<=access.airThresholdKm,station:access.stations[r[0]]||null,railKm:r[1],airport:a?access.airports[a[0]]:null,airKm:a?a[1]:null};}
function prepare(p,db,access,index){const languageFact=p.language;return {...p,index,nameMn:'',canton:p.admin1,province:p.admin1,municipality:p.municipalityId,normalName:normalize(p.name),haystack:normalize([p.name,...(p.aliases||[]),p.admin1Name,p.municipalityName].join(' ')),languageFact,language:languageFact?.code||'unknown',population:p.population||{value:null,date:null,scope:'Unknown',source:null,note:'A separate population was not established.'},transport:transportFact(p,access)};}
function matches(p,f){if(f.canton&&p.canton!==f.canton)return false;if(f.language&&p.language!==f.language)return false;return populationPasses(p.population.value,f)&&travelPasses(p.transport,f.travel)&&normalize(f.query).split(' ').filter(Boolean).every(q=>p.haystack.includes(q));}
function score(p,q){q=normalize(q);return p.normalName===q?0:p.normalName.startsWith(q)?1:p.normalName.includes(q)?2:3;}
function boundaryMunicipalities(places){return new Set(places.filter(p=>p.population?.value>50000).map(p=>String(p.municipalityId||p.id)));}
function placeFeature(p,code){return {type:'Feature',id:code+':'+p.id,geometry:{type:'Point',coordinates:[p.lon,p.lat]},properties:{country:code,sourceRecordId:p.id,name:p.name,population:p.population.value,populationDate:p.population.date,populationScope:p.population.scope,provinceId:p.province,municipalityId:p.municipalityId,languageContext:p.language,railAccess:!!p.transport.rail,airAccess:!!p.transport.air}};}
function externalMapUrl(p){return `https://www.openstreetmap.org/?mlat=${p.lat}&mlon=${p.lon}#map=13/${p.lat}/${p.lon}`;}
return {PASTELS,LANGUAGE_NAMES,normalize,safeUrl,populationPasses,travelPasses,transportFact,prepare,matches,score,boundaryMunicipalities,placeFeature,externalMapUrl};
});

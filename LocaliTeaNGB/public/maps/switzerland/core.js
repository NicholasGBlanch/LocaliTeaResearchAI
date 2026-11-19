(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.AtlasCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const LANGUAGE_NAMES = {de:'German',fr:'French',it:'Italian',rm:'Romansh'};
  const COLORS = {de:'#bc4e4d',fr:'#427fa1',it:'#ca973e',rm:'#54846b',unknown:'#8b9291'};
  const PASTELS = {de:'#f1dccf',fr:'#d9e5f2',it:'#e9e1b9',rm:'#d7e8da',unknown:'#e8e9e7'};
  const BILINGUAL_SOURCE='https://www.biel-bienne.ch/fr/statut-district-bilingue-bienne.html/743';
  function normalize(value) {
    return String(value || '').replace(/ß/g,'ss').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim().replace(/\s+/g,' ');
  }
  function canonical(value) {
    return normalize(String(value || '').replace(/\s*\([A-Z]{2}\)\s*$/,'').replace(/\s+[A-Z]{2}\s*$/,'').replace(/\b(?:Saint|Sainte|Sankt|Santa|San|Sogn)\b/gi,'St').replace(/\b(?:S|Sta|Ste)\.\s*/g,'St '));
  }
  function safeUrl(value) {
    try { const u=new URL(value); return ['https:','http:'].includes(u.protocol)?u.href:null; } catch { return null; }
  }
  function unpack(row, db, index) {
    const p={id:row[0],name:row[1],lat:row[2],lon:row[3],canton:row[4],municipality:row[5],category:row[6],band:row[7],aliases:row[8]||'',gn:row[9]||[],osm:row[10]||[],q:row[11],osmType:row[12]||'',index};
    const m=db.municipalities[p.municipality];
    p.language=m?.language || 'unknown';
    p.languageCodes=m?.officialLanguages?.length?m.officialLanguages:(m?.language?[m.language]:[]);
    p.haystack=normalize([p.name,p.aliases,m?.name,p.canton,db.meta.cantons[p.canton]].join(' '));
    p.normalName=normalize(p.name);
    return p;
  }
  function matches(p, filter) {
    if (!filter.urban && p.category>=3) return false;
    if (filter.hideTiny && p.band===1) return false;
    if (filter.canton && p.canton!==filter.canton) return false;
    if (filter.language && (filter.language==='unknown'?p.languageCodes.length>0:!p.languageCodes.includes(filter.language))) return false;
    if ((filter.minPopulation!==undefined||filter.maxPopulation!==undefined) && !populationPasses(p.population?.value,filter)) return false;
    if (!travelPasses(p.transport,filter.travel)) return false;
    const tokens=normalize(filter.query).split(' ').filter(Boolean);
    return tokens.every(word=>p.haystack.includes(word));
  }
  function populationPasses(value, filter) {
    if (value===null||value===undefined) return !!filter.showUnknown;
    return value>(filter.minPopulation??-Infinity) && value<(filter.maxPopulation??Infinity);
  }
  function travelPasses(t,mode) {
    if (!mode||mode==='off')return true;
    if (mode==='both')return !!(t?.rail&&t?.air);
    if (mode==='either')return !!(t?.rail||t?.air);
    if (mode==='rail')return !!t?.rail;
    if (mode==='air')return !!t?.air;
    return false;
  }
  function transportFact(p,access) {
    const record=access?.places?.[p.id];
    if(!record)return {rail:false,air:false,station:null,airport:null,railKm:null,airKm:null};
    const [s,railKm,a,airKm]=record;
    return {rail:railKm<=access.railThresholdKm,air:airKm<=access.airThresholdKm,station:access.stations[s],airport:access.airports[a],railKm,airKm};
  }
  function prepare(p,db,access) {
    p.population=populationFact(p,db);p.transport=transportFact(p,access);return p;
  }
  function boundaryMunicipalities(places) {
    return new Set(places.filter(p=>p.population?.scope==='municipality'&&p.population.value>50000).map(p=>p.municipality));
  }
  function placeFeature(p) {
    return {type:'Feature',id:'CH:'+p.id,geometry:{type:'Point',coordinates:[p.lon,p.lat]},properties:{country:'CH',sourceRecordId:p.id,name:p.name,municipalityId:p.municipality,canton:p.canton,language:p.language,population:p.population?.value??null,populationScope:p.population?.scope??'unknown',populationDate:p.population?.date??null,railAccess:!!p.transport?.rail,airAccess:!!p.transport?.air}};
  }
  function score(p, query) {
    const q=normalize(query);
    if (p.normalName===q) return 0;
    if (p.normalName.startsWith(q)) return 1;
    if (p.normalName.includes(q)) return 2;
    return 3;
  }
  function languageFact(p, db) {
    const m=db.municipalities[p.municipality];
    if (!m?.language) return {value:null,codes:[],source:null,note:'Unknown for this location.'};
    if (m.officialLanguages?.length) return {value:m.officialLanguages.map(c=>LANGUAGE_NAMES[c]||c).join(' & '),codes:m.officialLanguages,source:BILINGUAL_SOURCE,note:'Official languages of the municipality.'};
    return {value:LANGUAGE_NAMES[m.language]||null,codes:[m.language],source:db.meta.sources.language,note:'Predominant municipal language area · FSO 2020 classification. Other languages may also be spoken.'};
  }
  function populationFact(p, db) {
    const m=db.municipalities[p.municipality];
    const names=[p.name,...p.aliases.split('; ')].map(canonical);
    const sameMunicipality=m && names.includes(canonical(m.name));
    if (sameMunicipality && m.population?.value>0) return {value:m.population.value,date:m.population.date,label:'Municipality population',scope:'municipality',source:db.meta.sources.population,note:'Permanent residents · 31 Dec 2025. Source municipal boundaries: 6 Apr 2025.'};
    const e=p.q?db.wikidata[p.q]:null;
    if (e && !e.bfs?.length && e.population?.value>0) return {value:e.population.value,date:e.population.date,label:'Reported place population',scope:'place entity',source:'https://www.wikidata.org/wiki/'+p.q+'#P1082',note:'Dated population of the matched Wikidata place entity. Reference: '+e.population.date+'.'};
    const options=p.gn.map(id=>[id,db.geonames[id]]).filter(([,g])=>g?.population>0);
    options.sort((a,b)=>{
      const ae=names.includes(canonical(a[1].name)),be=names.includes(canonical(b[1].name));
      return Number(be)-Number(ae) || Math.hypot(a[1].lat-p.lat,(a[1].lon-p.lon)*.69)-Math.hypot(b[1].lat-p.lat,(b[1].lon-p.lon)*.69);
    });
    if (options.length) return {value:options[0][1].population,date:null,label:'Reported place population',scope:'GeoNames place record',source:'https://www.geonames.org/'+options[0][0],note:'GeoNames place record. Population reference year: Unknown. This may be an older figure.'};
    return {value:null,date:null,label:'Place population',scope:'place',source:null,note:'A settlement-specific population was not found.'};
  }
  function facts(p, db) {
    return {language:languageFact(p,db),population:populationFact(p,db),foundation:db.foundations[p.id]||null,entity:p.q?db.wikidata[p.q]||null:null,municipality:db.municipalities[p.municipality]||null};
  }
  function toLV95(lat,lon) {
    const x=(lat*3600-169028.66)/10000,y=(lon*3600-26782.5)/10000;
    return [2600072.37+211455.93*y-10938.51*y*x-.36*y*x*x-44.54*y*y*y,1200147.07+308807.95*x+3745.25*y*y+76.63*x*x-194.56*y*y*x+119.79*x*x*x];
  }
  function swissMapUrl(p) { const [e,n]=toLV95(p.lat,p.lon);return `https://map.geo.admin.ch/?center=${Math.round(e)},${Math.round(n)}&z=11&crosshair=marker`; }
  return {LANGUAGE_NAMES,COLORS,PASTELS,normalize,canonical,safeUrl,unpack,matches,score,languageFact,populationFact,populationPasses,travelPasses,transportFact,prepare,boundaryMunicipalities,placeFeature,facts,toLV95,swissMapUrl};
});

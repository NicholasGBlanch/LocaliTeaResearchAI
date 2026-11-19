'use strict';
const atlasCountryCodes={brazil:'BR',mongolia:'MN',switzerland:'CH',argentina:'AR',belgium:'BE','south-africa':'ZA'};
// Keep the selected country with the name so identically named towns stay distinct.
// The link targets the top page to leave both the country and world-map frames.
window.atlasTripResearchUrl=function(place){
  const query=new URLSearchParams({destination:place.name,destinationCountry:atlasCountryCodes[document.body.dataset.atlas]||document.body.dataset.country});
  return '/research-agent?'+query.toString();
};
// The shared frame integration owns this action. It also works when a country
// map's older rendering code replaces the entire place panel after selection.
const tripPlacePanel=document.getElementById('placePanel');
if(tripPlacePanel){
  function syncTripResearchAction(){
    if(tripPlacePanel.hidden)return;
    const heading=tripPlacePanel.querySelector('.place-top h2');
    const name=heading?.textContent?.trim();
    if(!name)return;
    let action=tripPlacePanel.querySelector('.trip-research-button');
    if(!action){
      action=document.createElement('a');
      action.id='planTripHere';
      action.className='trip-research-button';
      const label=document.createElement('span');
      label.textContent='Plan a trip here';
      const arrow=document.createElement('span');
      arrow.textContent='↗';
      arrow.setAttribute('aria-hidden','true');
      action.append(label,arrow);
      heading.parentElement.append(action);
    }
    action.href=window.atlasTripResearchUrl({name});
    action.target='_top';
    action.setAttribute('aria-label','Plan a trip to '+name);
  }
  const tripPanelObserver=new MutationObserver(syncTripResearchAction);
  tripPanelObserver.observe(tripPlacePanel,{childList:true,subtree:true,attributes:true,attributeFilter:['hidden']});
  syncTripResearchAction();
}
window.atlasShareUrl=function(){if(parent===window)return location.href;try{if(top.location.origin!==location.origin)return location.href;const url=new URL(top.location.href);url.searchParams.delete('tab');url.searchParams.set('country',atlasCountryCodes[document.body.dataset.atlas]||document.body.dataset.country);const place=new URLSearchParams(location.hash.slice(1)).get('place');if(place)url.searchParams.set('place',place);else url.searchParams.delete('place');url.hash='';return url.href;}catch{return location.href;}};
if(parent!==window){const send=()=>parent.postMessage({type:'atlas:place',country:atlasCountryCodes[document.body.dataset.atlas]||document.body.dataset.country,place:new URLSearchParams(location.hash.slice(1)).get('place')},location.origin);addEventListener('hashchange',send);addEventListener('atlas:placechange',send);addEventListener('click',()=>requestAnimationFrame(send));addEventListener('keydown',event=>{if(event.key==='Escape'&&!document.querySelector('dialog[open]')){event.preventDefault();parent.postMessage({type:'atlas:close'},location.origin);}requestAnimationFrame(send);});}

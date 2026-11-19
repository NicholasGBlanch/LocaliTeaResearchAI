import type { Coordinate } from './journey-types';
export type Polygon = Coordinate[][];
const cross=(a:Coordinate,b:Coordinate)=>a[0]*b[1]-a[1]*b[0];
const subtract=(a:Coordinate,b:Coordinate):Coordinate=>[a[0]-b[0],a[1]-b[1]];
const at=(a:Coordinate,b:Coordinate,t:number):Coordinate=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
function inRing(point:Coordinate,ring:Coordinate[]):boolean {
  let inside=false;
  for(let i=0,j=ring.length-1;i<ring.length;j=i++){
    const a=ring[i],b=ring[j];
    if((a[1]>point[1])!==(b[1]>point[1])&&point[0]<(b[0]-a[0])*(point[1]-a[1])/(b[1]-a[1])+a[0])inside=!inside;
  }
  return inside;
}
export function pointInCountry(point:Coordinate,polygons:Polygon[]):boolean {
  return polygons.some(p=>p[0]&&inRing(point,p[0])&&!p.slice(1).some(h=>inRing(point,h)));
}
// Split every segment at country-border intersections. This clips holes and
// non-convex border crossings too, rather than using a Swiss bounding box.
export function clipToCountry(line:Coordinate[],polygons:Polygon[]):Coordinate[][] {
  const output:Coordinate[][]=[];let active:Coordinate[]=[];
  const flush=()=>{if(active.length>1)output.push(active);active=[];};
  for(let i=1;i<line.length;i++){
    const a=line[i-1],b=line[i],r=subtract(b,a),cuts=[0,1];
    for(const polygon of polygons)for(const ring of polygon)for(let j=1;j<ring.length;j++){
      const c=ring[j-1],d=ring[j];
      if(Math.max(a[0],b[0])<Math.min(c[0],d[0])||Math.min(a[0],b[0])>Math.max(c[0],d[0])||Math.max(a[1],b[1])<Math.min(c[1],d[1])||Math.min(a[1],b[1])>Math.max(c[1],d[1]))continue;
      const s=subtract(d,c),den=cross(r,s);if(Math.abs(den)<1e-12)continue;
      const delta=subtract(c,a),t=cross(delta,s)/den,u=cross(delta,r)/den;
      if(t>0&&t<1&&u>=0&&u<=1)cuts.push(t);
    }
    const sorted=[...new Set(cuts)].sort((x,y)=>x-y);
    for(let k=1;k<sorted.length;k++){
      const start=at(a,b,sorted[k-1]),end=at(a,b,sorted[k]);
      if(pointInCountry(at(a,b,(sorted[k-1]+sorted[k])/2),polygons)){
        const previous=active.at(-1);
        if(previous&&Math.hypot(previous[0]-start[0],previous[1]-start[1])>1e-7)flush();
        if(!active.length)active.push(start);active.push(end);
      }else flush();
    }
  }
  flush();return output;
}
export function flightEntry(from:Coordinate,airport:Coordinate):Coordinate[] {
  // Keep only the inbound end. An overseas origin never expands the Swiss view.
  const box=[5.7,45.6,10.7,48.05];
  let t0=0,t1=1;const dx=airport[0]-from[0],dy=airport[1]-from[1];
  for(const [p,q]of [[-dx,from[0]-box[0]],[dx,box[2]-from[0]],[-dy,from[1]-box[1]],[dy,box[3]-from[1]]]){
    if(Math.abs(p)<1e-12){if(q<0)return [airport,airport];continue;}
    const t=q/p;if(p<0)t0=Math.max(t0,t);else t1=Math.min(t1,t);
  }
  const start=t0<=t1?at(from,airport,Math.max(0,t0)):airport;
  return [start,airport];
}
export function thinLine(points:Coordinate[],limit=260):Coordinate[] {
  if(points.length<=limit)return points;
  return Array.from({length:limit},(_,i)=>points[Math.round(i*(points.length-1)/(limit-1))]);
}

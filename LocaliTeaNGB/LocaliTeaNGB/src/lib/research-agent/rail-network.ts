import {readFile} from 'node:fs/promises';
import path from 'node:path';
import type {Coordinate} from './journey-types';
type Graph={points:Coordinate[];edges:Map<number,number>[]} ;
let pending:Promise<Graph>|undefined;
function km(a:Coordinate,b:Coordinate){const x=(a[0]-b[0])*Math.cos((a[1]+b[1])/2*Math.PI/180),y=a[1]-b[1];return Math.hypot(x,y)*111.2;}
async function graph():Promise<Graph>{
  if(!pending)pending=(async()=>{
    const raw=JSON.parse(await readFile(path.join(process.cwd(),'public/maps/switzerland/data/railways.geojson'),'utf8'));
    const points:Coordinate[]=[],edges:Map<number,number>[]=[],index=new Map<string,number>();
    const node=(p:Coordinate)=>{const key=p.map(n=>n.toFixed(4)).join(',');let id=index.get(key);if(id===undefined){id=points.length;index.set(key,id);points.push(p);edges.push(new Map());}return id;};
    for(const feature of raw.features){
      const lines=feature.geometry.type==='LineString'?[feature.geometry.coordinates]:feature.geometry.type==='MultiLineString'?feature.geometry.coordinates:[];
      for(const line of lines)for(let i=1;i<line.length;i++){
        const a=node(line[i-1]),b=node(line[i]);if(a===b)continue;const weight=km(points[a],points[b]);
        edges[a].set(b,Math.min(edges[a].get(b)??Infinity,weight));edges[b].set(a,Math.min(edges[b].get(a)??Infinity,weight));
      }
    }
    return {points,edges};
  })().catch(error=>{pending=undefined;throw error;});
  return pending;
}
class Queue{
  private items:{id:number;score:number}[]=[];
  push(item:{id:number;score:number}){this.items.push(item);let i=this.items.length-1;while(i){const p=(i-1)>>1;if(this.items[p].score<=item.score)break;this.items[i]=this.items[p];i=p;}this.items[i]=item;}
  pop(){const head=this.items[0],last=this.items.pop();if(this.items.length&&last){let i=0;while(i*2+1<this.items.length){let c=i*2+1;if(c+1<this.items.length&&this.items[c+1].score<this.items[c].score)c++;if(this.items[c].score>=last.score)break;this.items[i]=this.items[c];i=c;}this.items[i]=last;}return head;}
  get length(){return this.items.length;}
}
export async function railPath(from:Coordinate,to:Coordinate):Promise<Coordinate[]|null>{
  try{
    const g=await graph();
    const closest=(p:Coordinate)=>{let id=-1,distance=1.2;g.points.forEach((q,i)=>{const d=km(p,q);if(d<distance){distance=d;id=i;}});return id;};
    const start=closest(from),end=closest(to);if(start<0||end<0||start===end)return null;
    const best=new Float64Array(g.points.length).fill(Infinity),previous=new Int32Array(g.points.length).fill(-1),closed=new Uint8Array(g.points.length),queue=new Queue();
    best[start]=0;queue.push({id:start,score:km(g.points[start],g.points[end])});
    while(queue.length){
      const current=queue.pop()!.id;if(closed[current])continue;closed[current]=1;if(current===end)break;
      for(const [next,cost]of g.edges[current])if(!closed[next]&&best[current]+cost<best[next]){best[next]=best[current]+cost;previous[next]=current;queue.push({id:next,score:best[next]+km(g.points[next],g.points[end])});}
    }
    if(!Number.isFinite(best[end])||best[end]>Math.max(15,km(from,to)*4))return null;
    const ids:number[]=[];let id=end;while(id>=0){ids.push(id);if(id===start)break;id=previous[id];}
    return ids.at(-1)===start?ids.reverse().map(i=>g.points[i]):null;
  }catch{return null;}
}

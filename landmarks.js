// Locations on the illustrated tongue only. The network determines the response.
export const exampleMarks=[
  {u:.22,v:.28,t:.23,side:-1,weight:.68,source:'示例'},
  {u:.79,v:.36,t:.32,side:1,weight:.82,source:'示例'},
  {u:.24,v:.62,t:.62,side:-1,weight:.52,source:'示例'},
  {u:.72,v:.73,t:.76,side:1,weight:.89,source:'示例'}
];

export function findMarks(maps,bounds,score){
  const [x0,y0,x1,y1]=bounds, n=56, area=n*n;
  const candidates=[];
  // Use the two lateral borders of each mask row, a short inward search for
  // coarse activation, and the concavity relative to an adjacent chord.
  for(const side of [-1,1]){
    const border=[];
    for(let y=y0;y<=y1;y++){
      let x=side<0?x0:x1;
      while(x>=x0&&x<=x1&&maps[2*area+y*n+x]<=0)x-=side;
      if(side*(x-(x1+x0)/2)>(x1-x0)*.18)border[y]=x;
    }
    const radius=Math.max(2,Math.round((y1-y0)*.08));
    for(let y=y0+radius;y<=y1-radius;y++){
      const x=border[y],a=border[y-radius],b=border[y+radius];
      if(x===undefined||a===undefined||b===undefined)continue;
      const t=(y-y0)/(y1-y0);
      if(t<.12||t>.9)continue;
      const depth=Math.max(0,side*((a+b)/2-x)/(x1-x0));
      let response=-Infinity;
      for(let k=-1;k<=Math.ceil((x1-x0)*.16);k++){
        const xx=x-k*side;
        if(xx>=0&&xx<n)response=Math.max(response,maps[area+y*n+xx]);
      }
      const peak=1/(1+Math.exp(-response));
      if(score<.32||peak<.55)continue;
      const weight=Math.min(1,.52*peak+.25*score+Math.min(.23,depth*4));
      candidates.push({u:(x+.5)/n,v:(y+.5)/n,t,side,weight,peak,depth,source:'候选'});
    }
  }
  const marks=[];
  for(const c of candidates.sort((a,b)=>b.weight-a.weight)){
    if(marks.every(m=>m.side!==c.side||Math.abs(c.t-m.t)>.17))marks.push(c);
    if(marks.length>=6)break;
  }
  return marks.sort((a,b)=>a.v-b.v);
}

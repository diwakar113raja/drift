// Use the same directed graph, travel speeds and fare rules as City.java.
export function router(city){
  const {data,start,edges,lat,lon}=city
  const n=data.getInt32(0)
  const head=new Int32Array(n).fill(-1), next=new Int32Array(edges*2)
  const end=new Int32Array(edges*2),seconds=new Float64Array(edges*2)
  const dist=(u,v)=>Math.hypot((lat(u)-lat(v))*111195,(lon(u)-lon(v))*85180)
  let edge=0
  function link(a,b,speed){
    end[edge]=b;seconds[edge]=dist(a,b)*3.6/speed
    next[edge]=head[a];head[a]=edge++
  }
  for(let k=0;k<edges;k++){
    const pos=start+9*k,a=data.getInt32(pos),b=data.getInt32(pos+4),speed=data.getInt8(pos+8)
    link(a,b,Math.abs(speed))
    if(speed<0)link(b,a,-speed)
  }
  const costs=new Float64Array(n),parent=new Int32Array(n),cache=new Map()
  const valid=i=>Number.isInteger(i)&&i>=0&&i<n&&city.street(i)
  function route(a,b){
    if(!valid(a)||!valid(b))throw Error('Choose a named Columbus street.')
    const key=a*n+b
    if(cache.has(key))return cache.get(key)
    costs.fill(Infinity);costs[a]=0
    const heap=[]
    function push(id,cost){
      const v={id,cost,f:cost+dist(id,b)*.036}
      let k=heap.length
      while(k>0){
        const p=(k-1)>>1
        if(heap[p].f<=v.f)break
        heap[k]=heap[p];k=p
      }
      heap[k]=v
    }
    function pop(){
      const first=heap[0],last=heap.pop()
      if(heap.length){
        let k=0
        while(k*2+1<heap.length){
          let j=k*2+1
          if(heap[j+1]?.f<heap[j].f)j++
          if(last.f<=heap[j].f)break
          heap[k]=heap[j];k=j
        }
        heap[k]=last
      }
      return first
    }
    push(a,0)
    while(heap.length){
      const {id,cost}=pop()
      if(id===b)break
      if(cost>costs[id])continue
      for(let i=head[id];i!==-1;i=next[i]){
        const v=end[i],c=cost+seconds[i]
        if(c>=costs[v])continue
        parent[v]=id;costs[v]=c;push(v,c)
      }
    }
    if(!Number.isFinite(costs[b]))throw Error('No route found.')
    const path=[b]
    let meters=0
    for(let i=b;i!==a;i=parent[i]){meters+=dist(i,parent[i]);path.push(parent[i])}
    const result={meters:Math.round(meters),minutes:Math.max(1,Math.ceil(costs[b]/48)),path:path.reverse()}
    if(cache.size>=120)cache.delete(cache.keys().next().value)
    cache.set(key,result)
    return result
  }
  return route
}

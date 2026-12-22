package drift;

import java.util.*;
import java.io.*;
import java.util.zip.GZIPInputStream;
import org.springframework.stereotype.Component;

/** The binary street graph and the map use the same node IDs. See tools/network.py. */
@Component
public class City {
    public record Route(List<Integer> path,int meters,int minutes) {}
    public record Option(String tier,int fare,int seats,int eta) {}
    public record Quote(Route route,List<Option> options) {}
    public static final List<String> TIERS=List.of("City","Comfort","XL");
    private final double[] x,y;
    private final boolean[] stops;
    private final int[] head;
    private final ArrayList<Edge> edges;
    private record Edge(int end,int next,double distance,double seconds){}
    private record Step(int id,double cost,double estimate){}
    private final Map<Long,Route> routes=new LinkedHashMap<>(256,.75f,true){
        protected boolean removeEldestEntry(Map.Entry<Long,Route> entry){return size()>512;}
    };
    public City() throws IOException {
        try(var input=new DataInputStream(new BufferedInputStream(new GZIPInputStream(
                City.class.getResourceAsStream("/static/columbus.bin.gz"))))){
            int n=input.readInt(),m=input.readInt();
            x=new double[n];y=new double[n];head=new int[n];stops=new boolean[n];
            Arrays.fill(head,-1);edges=new ArrayList<>(2*m);
            // Local tangent plane near Columbus (40 degrees north).
            for(int i=0;i<n;i++){
                y[i]=input.readInt()*.111195;
                x[i]=input.readInt()*.08518;
                stops[i]=input.readInt()>0;
            }
            for(int i=0;i<m;i++){
                int a=input.readInt(),b=input.readInt(),speed=input.readByte();
                link(a,b,Math.abs(speed));
                if(speed<0)link(b,a,-speed);
            }
        }
    }
    private void link(int a,int b,int speed){
        double meters=distance(a,b);
        edges.add(new Edge(b,head[a],meters,meters*3.6/speed));
        head[a]=edges.size()-1;
    }
    private double distance(int a,int b){return Math.hypot(x[a]-x[b],y[a]-y[b]);}
    public boolean valid(int id){return id>=0&&id<stops.length&&stops[id];}
    boolean connects(int a,int b){
        for(int k=head[a];k>=0;k=edges.get(k).next)if(edges.get(k).end==b)return true;
        return false;
    }
    public synchronized Route route(int a,int b){
        if(!valid(a)||!valid(b))throw new IllegalArgumentException("Choose a pickup and drop-off on named Columbus streets.");
        return routes.computeIfAbsent(((long)a<<32)|b,key->shortest(a,b));
    }
    // A* with a lower bound based on 100 km/h, above the highest modeled speed.
    private Route shortest(int a,int b){
        var cost=new double[x.length];
        Arrays.fill(cost,Double.POSITIVE_INFINITY);
        int[] parent=new int[x.length];
        var queue=new PriorityQueue<Step>(Comparator.comparingDouble(Step::estimate));
        queue.add(new Step(a,0,0));cost[a]=0;
        while(!queue.isEmpty()){
            var step=queue.poll();
            int u=step.id;
            if(u==b)break;
            if(step.cost>cost[u])continue;
            for(int k=head[u];k>=0;k=edges.get(k).next){
                Edge e=edges.get(k);
                int v=e.end;
                double next=step.cost+e.seconds;
                if(next<cost[v]){
                    cost[v]=next;parent[v]=u;
                    queue.add(new Step(v,next,next+distance(v,b)*.036));
                }
            }
        }
        if(!Double.isFinite(cost[b]))throw new IllegalArgumentException("No drivable route found.");
        double meters=0;
        var path=new LinkedList<Integer>();
        for(int u=b;u!=a;u=parent[u]){path.addFirst(u);meters+=distance(u,parent[u]);}
        path.addFirst(a);
        return new Route(List.copyOf(path),(int)Math.round(meters),Math.max(1,(int)Math.ceil(cost[b]/60*1.25)));
    }
    public Quote quote(int from,int to){
        if(from==to)throw new IllegalArgumentException("Choose a different destination.");
        var r=route(from,to);
        int cost=330+(int)Math.round(r.meters*.129)+r.minutes*14;
        return new Quote(r,List.of(new Option("City",cost,4,0),
            new Option("Comfort",cost*132/100,4,0),new Option("XL",cost*163/100,6,0)));
    }
}

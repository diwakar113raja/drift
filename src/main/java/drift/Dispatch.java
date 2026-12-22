package drift;

import static drift.Accounts.*;
import java.util.*;
import org.springframework.jdbc.core.*;
import org.springframework.stereotype.Service;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.transaction.annotation.Transactional;

@Service
public class Dispatch {
    private final Accounts accounts;
    private final City city;
    private final JdbcTemplate db;
    private static final String OPEN=" phase not in ('CANCELLED','COMPLETED') ";
    public Dispatch(Accounts accounts,City city,JdbcTemplate db){
        this.accounts=accounts;this.city=city;this.db=db;
    }

    record Trip(long id,long rider,Long driver,int origin,int destination,Integer approach,String tier,int fare,
                String payment,int distance,int minutes,String phase,boolean autoMatch,String pin,long created,long changed,
                Integer riderRating,Integer driverRating,String cancelReason,String pickupLabel,String dropoffLabel,String pickupNote){}
    private static final RowMapper<Trip> MAPPER=DataClassRowMapper.newInstance(Trip.class);
    record PublicProfile(long id,String name,String vehicle,String plate,double rating,boolean bot){}
    record Event(String phase,long time){}
    record Message(long sender,String body,long time){}
    record Entry(int amount,String memo,long time,Long trip){}
    record Car(int location,String tier,boolean bot){}
    record Saved(String slot,int location,String label){}
    private PublicProfile profile(long id){
        var u=accounts.user(id);
        return new PublicProfile(id,u.name(),u.vehicle(),u.plate(),u.rating(),u.bot());
    }
    // Every mutation obtains the same transactional row lock. It also covers scheduled matches.
    private void lock(){db.queryForObject("select id from dispatch_lock where id=1 for update",Integer.class);}
    private Trip get(long id){
        var rows=db.query("select * from trips where id=?",MAPPER,id);
        check(!rows.isEmpty(),"Ride not found.");
        return rows.getFirst();
    }
    private List<Trip> active(long id){
        return db.query("select * from trips where (rider=? or driver=?) and "+OPEN,MAPPER,id,id);
    }
    private boolean driver(Trip t,long id){return Objects.equals(t.driver,id);}
    private void event(long id,String phase,long now){
        db.update("insert into timeline(trip,phase,posted) values (?,?,?)",id,phase,now);
    }
    private void transition(Trip t,String phase,long now){
        db.update("update trips set phase=?,changed=? where id=?",phase,now,t.id);
        event(t.id,phase,now);
    }
    private List<Long> available(String tier,boolean bot){
        return db.queryForList("select id from accounts a where kind='DRIVER' and tier=? and online=true "+
            "and bot=? and not exists(select 1 from trips where driver=a.id and "+OPEN+")",Long.class,tier,bot);
    }
    public City.Quote quote(int from,int to,boolean auto){
        var q=city.quote(from,to);
        var options=q.options().stream().map(o->{
            int eta=available(o.tier(),auto&&accounts.demoEnabled()).stream().map(accounts::user)
                .mapToInt(u->city.route(u.location(),from).minutes()).min().orElse(0);
            return new City.Option(o.tier(),o.fare(),o.seats(),eta);
        }).toList();
        return new City.Quote(q.route(),options);
    }
    private void match(Trip t,User u,long now){
        check(t.phase.equals("SEARCHING")&&u.online()&&u.bot()==t.autoMatch&&u.tier().equals(t.tier)&&active(u.id()).isEmpty(),"This request is no longer available.");
        db.update("update trips set driver=?,approach=? where id=?",u.id(),u.location(),t.id);
        transition(t,"ACCEPTED",now);
    }
    private void money(long id,Long trip,int amount,String memo,long now){
        check(db.update("update accounts set balance=balance+? where id=? and balance+?>=0",amount,id,amount)==1,"Insufficient wallet balance.");
        db.update("insert into ledger(account,trip,amount,memo,posted) values (?,?,?,?,?)",id,trip,amount,memo,now);
    }
    private void complete(Trip t,long now){
        check(t.phase.equals("RIDING"),"Start the ride first.");
        if(t.payment.equals("Wallet")) {
            money(t.rider,t.id,-t.fare,"Ride #"+t.id,now);
            money(t.driver,t.id,t.fare,"Ride earnings #"+t.id,now);
        }
        db.update("update accounts set location=? where id in (?,?)",t.destination,t.driver,t.rider);
        transition(t,"COMPLETED",now);
    }
    private void request(User u,Map<String,String> data,long now){
        check(u.kind().equals("RIDER")&&active(u.id()).isEmpty(),"Finish the current ride before booking another.");
        int from=Integer.parseInt(field(data,"from",7)),to=Integer.parseInt(field(data,"to",7));
        var q=city.quote(from,to);
        var opt=q.options().stream().filter(o->o.tier().equals(data.get("tier"))).findFirst()
            .orElseThrow(()->new IllegalArgumentException("Choose a vehicle class."));
        var payment=field(data,"payment",10);
        check(payment.equals("Cash")||payment.equals("Wallet"),"Select cash or wallet.");
        check(payment.equals("Cash")||u.balance()>=opt.fare(),"Add funds or pay cash.");
        boolean auto=accounts.demoEnabled()&&"true".equals(data.get("auto"));
        String pin=String.valueOf(1000+random.nextInt(9000));
        db.update("insert into trips(rider,origin,destination,tier,fare,payment,distance,minutes,phase,auto_match,pin,created,changed) "+
            "values (?,?,?,?,?,?,?,?,'SEARCHING',?,?,?,?)",u.id(),from,to,opt.tier(),opt.fare(),payment,q.route().meters(),q.route().minutes(),auto,pin,now,now);
        long trip=active(u.id()).getFirst().id;
        db.update("update trips set pickup_label=?,dropoff_label=?,pickup_note=? where id=?",
            optional(data,"pickupLabel",180),optional(data,"dropoffLabel",180),optional(data,"pickupNote",240),trip);
        event(trip,"SEARCHING",now);
    }
    private String optional(Map<String,String> data,String key,int max){
        String value=Objects.toString(data.get(key),"").strip();
        check(value.length()<=max,"Please shorten "+key+".");
        return value.isEmpty()?null:value;
    }
    @Transactional
    public void action(long id,String action,Map<String,String> data){
        lock();
        var u=accounts.user(id);
        long now=System.currentTimeMillis();
        switch(action){
            case "request" -> request(u,data,now);
            case "savePlace","forgetPlace" -> {
                String slot=field(data,"slot",8);
                check(u.kind().equals("RIDER")&&Set.of("Home","Work").contains(slot),"Choose Home or Work.");
                if(action.equals("forgetPlace"))db.update("delete from saved_places where account=? and slot=?",id,slot);
                else{
                    int location=Integer.parseInt(field(data,"location",7));
                    check(city.valid(location),"Select a valid location.");
                    db.update("merge into saved_places(account,slot,location,label) key(account,slot) values(?,?,?,?)",
                        id,slot,location,field(data,"label",180));
                }
            }
            case "credit" -> {
                check(u.kind().equals("RIDER"),"Rider wallet only.");
                int amount=Integer.parseInt(field(data,"amount",5));
                check(Set.of(1000,2500,5000).contains(amount)&&u.balance()<=100000-amount,"Top up by $10, $25 or $50. Maximum balance is $1,000.");
                money(id,null,amount,"Demo top-up",now);
            }
            case "availability" -> {
                check(u.kind().equals("DRIVER")&&active(id).isEmpty(),"Finish your current trip before changing availability.");
                int pos=Integer.parseInt(field(data,"location",7));
                check(city.valid(pos),"Select a location.");
                db.update("update accounts set online=?,location=? where id=?","true".equals(data.get("online")),pos,id);
            }
            default -> {
                Trip t=get(Long.parseLong(field(data,"trip",18)));
                boolean assigned=driver(t,id);
                boolean rider=t.rider==id;
                if(action.equals("accept")){
                    check(u.kind().equals("DRIVER"),"Drivers only.");
                    match(t,u,now);
                    return;
                }
                check(assigned||rider,"This ride belongs to another account.");
                switch(action){
                    case "cancel" -> {
                        check(Set.of("SEARCHING","ACCEPTED","ARRIVED").contains(t.phase),"This ride can no longer be cancelled.");
                        db.update("update trips set cancel_reason=? where id=?",field(data,"reason",120),t.id);
                        transition(t,"CANCELLED",now);
                    }
                    case "arrive" -> {
                        check(assigned&&t.phase.equals("ACCEPTED"),"Accept the trip first.");
                        transition(t,"ARRIVED",now);
                    }
                    case "start" -> {
                        check(assigned&&t.phase.equals("ARRIVED")&&t.pin.equals(data.get("pin")),"Verify the rider’s four-digit pickup code.");
                        transition(t,"RIDING",now);
                    }
                    case "complete" -> {
                        check(assigned,"Only the driver may end the trip.");
                        complete(t,now);
                    }
                    case "rate" -> {
                        int stars=Integer.parseInt(field(data,"stars",1));
                        check(t.phase.equals("COMPLETED")&&stars>=1&&stars<=5&&(rider?t.riderRating:t.driverRating)==null,"Rating unavailable.");
                        db.update("update trips set "+(rider?"rider_rating":"driver_rating")+"=? where id=?",stars,t.id);
                        db.update("update accounts set stars=stars+?,votes=votes+1 where id=?",stars,rider?t.driver:t.rider);
                    }
                    case "message" -> {
                        check(Set.of("ACCEPTED","ARRIVED","RIDING").contains(t.phase),"Chat is available during an assigned ride.");
                        db.update("insert into chat(trip,sender,body,posted) values (?,?,?,?)",t.id,id,field(data,"body",400),now);
                    }
                    default -> throw new IllegalArgumentException("Unknown action.");
                }
            }
        }
    }
    @Scheduled(fixedDelayString="${drift.tick-ms}")
    @Transactional
    public void tick(){advance(System.currentTimeMillis());}

    void advance(long now){
        if(!accounts.demoEnabled())return;
        if(db.queryForObject("select count(*) from trips where auto_match and "+OPEN,Integer.class)==0)return;
        lock();
        for(Trip t:db.query("select * from trips where auto_match and "+OPEN+" order by id",MAPPER)){
            long elapsed=now-t.changed;
            if(t.phase.equals("SEARCHING")&&elapsed>=3000){
                available(t.tier,true).stream().map(accounts::user)
                    .min(Comparator.comparingInt(u->city.route(u.location(),t.origin).minutes()))
                    .ifPresent(u->match(t,u,now));
            }else if(t.driver!=null&&accounts.user(t.driver).bot()){
                switch(t.phase){
                    case "ACCEPTED" -> { if(elapsed>=12000)transition(t,"ARRIVED",now); }
                    case "ARRIVED" -> { if(elapsed>=9000)transition(t,"RIDING",now); }
                    case "RIDING" -> { if(elapsed>=30000)complete(t,now); }
                }
            }
        }
    }

    private Map<String,Object> view(Trip t,long viewer,boolean details){
        var m=new LinkedHashMap<String,Object>();
        m.put("id",t.id);m.put("origin",t.origin);m.put("destination",t.destination);
        if(t.pickupLabel!=null)m.put("pickupLabel",t.pickupLabel);
        if(t.dropoffLabel!=null)m.put("dropoffLabel",t.dropoffLabel);
        if(t.pickupNote!=null&&(t.rider==viewer||driver(t,viewer)))m.put("pickupNote",t.pickupNote);
        m.put("tier",t.tier);m.put("fare",t.fare);m.put("phase",t.phase);
        m.put("distance",t.distance);m.put("minutes",t.minutes);m.put("payment",t.payment);
        m.put("created",t.created);m.put("changed",t.changed);m.put("auto",t.autoMatch);
        if(t.cancelReason!=null)m.put("reason",t.cancelReason);
        if(t.rider==viewer&&Set.of("ACCEPTED","ARRIVED").contains(t.phase))m.put("pin",t.pin);
        if(viewer!=t.rider)m.put("other",profile(t.rider));
        else if(t.driver!=null)m.put("other",profile(t.driver));
        Integer score=viewer==t.rider?t.riderRating:t.driverRating;
        if(score!=null)m.put("rating",score);
        if(viewer!=t.rider&&t.phase.equals("SEARCHING")){
            m.put("approach",city.route(accounts.user(viewer).location(),t.origin));
            m.put("route",city.route(t.origin,t.destination));
        }
        if(details){
            m.put("route",city.route(t.origin,t.destination));
            if(t.approach!=null)m.put("approach",city.route(t.approach,t.origin));
            m.put("events",db.query("select * from timeline where trip=? order by id",(rs,i)->new Event(rs.getString("phase"),rs.getLong("posted")),t.id));
            m.put("messages",db.query("select * from chat where trip=? order by id",(rs,i)->new Message(rs.getLong("sender"),rs.getString("body"),rs.getLong("posted")),t.id));
        }
        return m;
    }
    @Transactional(readOnly=true)
    public Map<String,Object> detail(long id,long trip){
        Trip t=get(trip);
        check(t.rider==id||driver(t,id),"This ride belongs to another account.");
        return view(t,id,true);
    }
    @Transactional(readOnly=true,isolation=org.springframework.transaction.annotation.Isolation.REPEATABLE_READ)
    public Map<String,Object> state(long id){
        var u=accounts.user(id);
        Map<String,Object> m=new LinkedHashMap<>();
        m.put("me",u);m.put("demo",accounts.demoEnabled());m.put("now",System.currentTimeMillis());
        m.put("saved",db.query("select * from saved_places where account=? order by slot",
            (rs,i)->new Saved(rs.getString("slot"),rs.getInt("location"),rs.getString("label")),id));
        var current=active(id);
        if(!current.isEmpty())m.put("trip",view(current.getFirst(),id,true));
        if(u.kind().equals("DRIVER")&&u.online()&&current.isEmpty()){
            m.put("requests",db.query("select * from trips where phase='SEARCHING' and auto_match=false and tier=? order by id",MAPPER,u.tier())
                .stream().map(t->view(t,id,false)).toList());
        }
        m.put("history",db.query("select * from trips where (rider=? or driver=?) and phase in ('CANCELLED','COMPLETED') order by changed desc",MAPPER,id,id)
            .stream().map(t->view(t,id,false)).toList());
        m.put("ledger",db.query("select * from ledger where account=? order by id desc",(rs,i)->new Entry(rs.getInt("amount"),rs.getString("memo"),rs.getLong("posted"),rs.getObject("trip",Long.class)),id));
        m.put("cars",db.query("select location,tier,bot from accounts where kind='DRIVER' and online and not exists(select 1 from trips where driver=accounts.id and "+OPEN+")",
            (rs,i)->new Car(rs.getInt("location"),rs.getString("tier"),rs.getBoolean("bot"))));
        return m;
    }
}

package drift;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationRunner;
import org.springframework.boot.ApplicationArguments;
import java.util.*;
import java.security.SecureRandom;

@Service
public class Accounts implements ApplicationRunner {
    private final JdbcTemplate db;
    private final boolean demo;
    public boolean demoEnabled(){return demo;}
    final BCryptPasswordEncoder hash=new BCryptPasswordEncoder();
    static final SecureRandom random=new SecureRandom();
    public Accounts(JdbcTemplate db,@Value("${drift.demo}") boolean demo){this.db=db;this.demo=demo;}
    static void check(boolean condition,String message){
        if(!condition)throw new IllegalArgumentException(message);
    }
    static String field(Map<String,String> data,String name,int limit){
        String s=Objects.toString(data.get(name),"").strip();
        check(!s.isBlank()&&s.length()<=limit,"Check "+name+".");
        return s;
    }
    public record User(long id,String name,String kind,String vehicle,String plate,String tier,int location,
                       boolean online,boolean bot,int balance,double rating,int votes){}
    public User user(long id){
        return db.queryForObject("select * from accounts where id=?",(rs,i)->{
            int votes=rs.getInt("votes");
            return new User(id,rs.getString("display_name"),rs.getString("kind"),rs.getString("vehicle"),
                rs.getString("plate"),rs.getString("tier"),rs.getInt("location"),rs.getBoolean("online"),
                rs.getBoolean("bot"),rs.getInt("balance"),votes==0?5:Math.round(rs.getInt("stars")*100.0/votes)/100.0,votes);
        },id);
    }
    long id(String email){
        return db.queryForObject("select id from accounts where email=?",Long.class,email);
    }
    @Transactional
    public long register(Map<String,String> data){
        var email=field(data,"email",200).toLowerCase(Locale.ROOT);
        check(email.matches("[^@ ]+@[^@ ]+\\.[^@ ]+")&&!email.endsWith("@drift.local"),"Enter a valid email.");
        String password=field(data,"password",72);
        check(password.length()>=8&&password.getBytes(java.nio.charset.StandardCharsets.UTF_8).length<=72,"Use at least eight characters and at most 72 bytes.");
        String kind=field(data,"kind",10);
        boolean driver="DRIVER".equals(kind);
        check(driver||kind.equals("RIDER"),"Choose a role.");
        String tier=driver?field(data,"tier",10):null;
        check(!driver||City.TIERS.contains(tier),"Choose a vehicle class.");
        db.update("insert into accounts(email,secret,display_name,kind,tier,vehicle,plate,location) values (?,?,?,?,?,?,?,?)",
            email,hash.encode(password),field(data,"name",70),kind,tier,
            driver?field(data,"vehicle",80):null,driver?field(data,"plate",18):null,95);
        return id(email);
    }
    public long login(Map<String,String> data){
        var email=field(data,"email",200).toLowerCase(Locale.ROOT);
        var rows=db.queryForList("select secret from accounts where email=?",String.class,email);
        check(!rows.isEmpty()&&hash.matches(field(data,"password",72),rows.getFirst()),"Incorrect email or password.");
        return id(email);
    }
    public long demoAccount(String kind){
        check(demo,"Demo profiles are disabled.");
        return id(kind.equals("DRIVER")?"driver@drift.local":"rider@drift.local");
    }
    @Override @Transactional
    public void run(ApplicationArguments args){
        if(!demo||db.queryForObject("select count(*) from accounts where email='rider@drift.local'",Integer.class)>0)return;
        String secret=hash.encode(UUID.randomUUID().toString());
        db.update("insert into accounts(email,secret,display_name,kind,location,balance,stars,votes) values ('rider@drift.local',?,'Avery Chen','RIDER',?,7500,98,20)",secret,124);
        db.update("insert into ledger(account,amount,memo,posted) values (?,7500,'Welcome credit',?)",demoAccount("RIDER"),System.currentTimeMillis());
        String[][] drivers={{"Jamie Rivera","City","Toyota Corolla","DPT 264"},{"Kai Bennett","City","Toyota Prius","BLU 821"},
            {"Lena Ortiz","Comfort","Polestar 2","SKY 401"},{"Will Evans","XL","Kia Carnival","GEO 744"},
            {"Riley Green","City","Honda Civic","RIV 271"},{"Nora Moon","Comfort","Volvo S60","HOP 618"},{"Robin Hale","XL","Honda Odyssey","LUX 712"}};
        int[] positions={122,110,67,100,142,63,57};
        for(int i=0;i<drivers.length;i++){
            var d=drivers[i];
            db.update("insert into accounts(email,secret,display_name,kind,tier,vehicle,plate,location,online,bot,stars,votes) values (?,?,?,'DRIVER',?,?,?,?,true,?,?,100)",
                (i==0?"driver":"auto"+i)+"@drift.local",secret,d[0],d[1],d[2],d[3],positions[i],i!=0,499-i*2);
        }
    }
}

package drift;

import java.util.*;
import java.util.concurrent.*;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.transaction.annotation.Transactional;
import static org.junit.jupiter.api.Assertions.*;

@SpringBootTest(properties={"spring.datasource.url=jdbc:h2:mem:ride;DB_CLOSE_DELAY=-1","drift.tick-ms=999999"})
class RideTest {
    @Autowired Dispatch dispatch;
    @Autowired Accounts accounts;
    @Autowired City city;
    @Autowired TransactionTemplate tx;

    Map<String,String> request(boolean auto){
        return Map.of("from","124","to","71","tier","City","payment","Wallet","auto",""+auto,"fare","1");
    }
    @SuppressWarnings("unchecked")
    Map<String,Object> active(long id){return (Map<String,Object>)dispatch.state(id).get("trip");}
    long register(boolean driver){
        return accounts.register(Map.of("kind",driver?"DRIVER":"RIDER","name","Test","password","test12345",
            "email",UUID.randomUUID()+"@example.org","tier","City","vehicle","Car","plate","RIDE"));
    }
    @Test
    void twoDriversOneTrip() throws Exception{
        long rider=register(false),a=register(true),b=register(true);
        dispatch.action(rider,"credit",Map.of("amount","5000"));
        for(long d:new long[]{a,b})dispatch.action(d,"availability",Map.of("online","true","location","122"));
        dispatch.action(rider,"request",request(false));
        var data=Map.of("trip",active(rider).get("id").toString());
        assertThrows(IllegalArgumentException.class,()->dispatch.action(rider,"request",request(false)));
        try(var pool=Executors.newFixedThreadPool(2)){
            var go=new CountDownLatch(1);
            var tasks=List.of(a,b).stream().map(id->pool.submit(()->{
                go.await();
                try{dispatch.action(id,"accept",data);return id;}
                catch(IllegalArgumentException e){return 0L;}
            })).toList();
            go.countDown();
            long driver=tasks.get(0).get()+tasks.get(1).get();
            assertTrue(driver==a||driver==b);
            assertFalse(active(driver).containsKey("pin"));
            assertThrows(IllegalArgumentException.class,()->dispatch.action(driver==a?b:a,"message",data));
            dispatch.action(driver,"arrive",data);
            String pin=active(rider).get("pin").toString();
            assertThrows(IllegalArgumentException.class,()->dispatch.action(driver,"start",Map.of("trip",data.get("trip"),"pin","0000")));
            dispatch.action(driver,"start",Map.of("trip",data.get("trip"),"pin",pin));
            assertThrows(IllegalArgumentException.class,()->dispatch.action(rider,"cancel",data));
            dispatch.action(driver,"complete",data);
            assertThrows(IllegalArgumentException.class,()->dispatch.action(driver,"complete",data));
            int amount=city.quote(124,71).options().getFirst().fare();
            assertEquals(amount,accounts.user(driver).balance());
            assertEquals(5000-amount,accounts.user(rider).balance());
            var score=Map.of("trip",data.get("trip"),"stars","4");
            dispatch.action(rider,"rate",score);
            assertEquals(4,accounts.user(driver).rating());
            assertThrows(IllegalArgumentException.class,()->dispatch.action(rider,"rate",score));
        }
    }
    @Test @Transactional void automaticAndCancel(){
        long id=accounts.demoAccount("RIDER");
        dispatch.action(id,"request",request(true));
        long now=System.currentTimeMillis();
        dispatch.advance(now+4000);
        assertEquals("ACCEPTED",active(id).get("phase"));
        dispatch.action(id,"cancel",Map.of("trip",active(id).get("id").toString(),"reason","Change of plan"));
        assertEquals(7500,accounts.user(id).balance());
        dispatch.action(id,"request",request(true));
        dispatch.advance(now+5000);dispatch.advance(now+18000);dispatch.advance(now+28000);dispatch.advance(now+59000);
        assertNull(active(id));
        assertEquals(7500-city.quote(124,71).options().getFirst().fare(),accounts.user(id).balance());
    }
    @Test @Transactional void estimateAndPrivateInstructions(){
        long rider=register(false),driver=register(true);
        dispatch.action(driver,"availability",Map.of("online","true","location","124"));
        var quote=dispatch.quote(124,71,false);
        assertEquals(1,quote.options().getFirst().eta());
        assertEquals(0,quote.options().get(1).eta());
        dispatch.action(rider,"savePlace",Map.of("slot","Work","location","71","label","Park"));
        assertTrue(dispatch.state(rider).get("saved").toString().contains("Park"));
        assertFalse(dispatch.state(driver).get("saved").toString().contains("Park"));
        var params=new HashMap<>(request(false));
        params.put("payment","Cash");
        params.put("pickupNote","Meet by the blue door");
        dispatch.action(rider,"request",params);
        assertFalse(dispatch.state(driver).get("requests").toString().contains("blue door"));
        dispatch.action(driver,"accept",Map.of("trip",active(rider).get("id").toString()));
        assertEquals("Meet by the blue door",active(driver).get("pickupNote"));
    }
    @Test void graph(){
        for(int id:new int[]{124,71,97,50,76,38,146,153,156,102,32,42,127,93,80,115,163,21,19,20,23,24,25,26,27,28,29,30,31}){
            var path=city.route(id,124).path();
            assertEquals(id,path.getFirst());assertEquals(124,path.getLast());
            for(int i=1;i<path.size();i++)assertTrue(city.connects(path.get(i-1),path.get(i)));
            assertEquals(id,city.route(124,id).path().getLast());
        }
        assertTrue(city.route(124,146).meters()>9000);
        assertNotEquals(city.route(124,71).meters(),city.route(71,124).meters());
    }
}

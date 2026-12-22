package drift;

import java.util.*;
import jakarta.servlet.http.*;
import org.springframework.web.bind.annotation.*;
import org.springframework.http.*;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api")
public class Api {
    final Dispatch dispatch;
    final Accounts accounts;
    final City city;
    Api(Dispatch dispatch,Accounts accounts,City city){
        this.dispatch=dispatch;this.accounts=accounts;this.city=city;
    }
    private long actor(HttpSession s){
        if(s.getAttribute("actor") instanceof Long id)return id;
        throw new ResponseStatusException(HttpStatus.UNAUTHORIZED);
    }
    @GetMapping("/city")
    Object city(){return Map.of("graph","/columbus.bin.gz","demo",accounts.demoEnabled());}
    @GetMapping("/quote")
    City.Quote quote(@RequestParam int from,@RequestParam int to,@RequestParam(defaultValue="true") boolean auto){
        return dispatch.quote(from,to,auto);
    }
    @GetMapping("/state")
    Object state(HttpSession s){return s.getAttribute("actor")==null?Map.of("signedOut",true):dispatch.state(actor(s));}
    @GetMapping("/trips/{id}")
    Object trip(HttpSession s,@PathVariable long id){return dispatch.detail(actor(s),id);}
    @PostMapping(path="/{action}",consumes=MediaType.APPLICATION_JSON_VALUE,headers="X-Drift=local")
    Object command(@PathVariable String action,@RequestBody Map<String,String> data,HttpServletRequest req){
        HttpSession s=req.getSession();
        if(action.equals("logout")){s.invalidate();return Map.of();}
        long id;
        switch(action){
            case "login" -> id=accounts.login(data);
            case "register" -> id=accounts.register(data);
            case "demo" -> id=accounts.demoAccount(data.getOrDefault("kind","RIDER"));
            default -> {
                id=actor(s);dispatch.action(id,action,data);
                return dispatch.state(id);
            }
        }
        req.changeSessionId();
        s.setAttribute("actor",id);
        return dispatch.state(id);
    }
    @ExceptionHandler(IllegalArgumentException.class)
    @ResponseStatus(HttpStatus.BAD_REQUEST)
    Object invalid(IllegalArgumentException e){return Map.of("error",e instanceof NumberFormatException?"Check the entered number.":e.getMessage());}
    @ExceptionHandler(DuplicateKeyException.class)
    @ResponseStatus(HttpStatus.CONFLICT)
    Object duplicate(){return Map.of("error","That email is already registered.");}
}

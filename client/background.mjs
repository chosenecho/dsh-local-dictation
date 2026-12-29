// Drop everything kept for a session when DSH removes it. A retained reference
// may already be released once the round finished or turned into a copy, so
// this cleanup must not depend on holding one.
export function forgetSession(sid,{copies,waiting,getActive,finish,publish}){
 const copied=copies.delete(sid)
 const pending=waiting.get(sid)
 if(pending)waiting.delete(sid)
 const active=getActive()
 if(active?.sessionId===sid)finish(active)
 pending?.hold.release()
 if(copied||pending)publish()
 return copied||!!pending
}

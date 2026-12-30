// Drop everything kept for a session when DSH removes it. A retained reference
// may already be released once the round finished, so this cleanup must not
// depend on holding one.
export function forgetSession(sid,{waiting,getActive,finish,publish}){
 const pending=waiting.get(sid)
 if(pending)waiting.delete(sid)
 const active=getActive()
 if(active?.sessionId===sid)finish(active)
 pending?.hold.release()
 if(pending)publish()
 return !!pending
}

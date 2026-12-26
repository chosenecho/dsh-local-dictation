// Only plugin-defined errors can select a user-facing message.
export class DictationError extends Error {
 constructor(key){
  super(key)
  this.key=key
 }
}

export function handleFailure(session,error,fallback){
 const key=error instanceof DictationError?error.key:null
 if(session.stop&&(!key||key==='error.interrupted'))return session.interrupt()
 const device=new Map([
  ['NotAllowedError','error.micDenied'],
  ['NotReadableError','error.micUnavailable'],
  ['NotFoundError','error.micMissing']
 ])
 session.finish(false,key??device.get(error?.name)??fallback)
}

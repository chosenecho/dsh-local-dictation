// Bump the scope if the data shared for editing changes.
export const approvalKey=(provider,model)=>'dsh-local-dictation:editing:v1:'+JSON.stringify([provider,model])
const temporaryApprovals=new Set()
export function approved(key){
 try{return localStorage.getItem(key)==='1'||temporaryApprovals.has(key)}
 catch{return temporaryApprovals.has(key)}
}
export function remember(key){
 try{localStorage.setItem(key,'1');if(localStorage.getItem(key)==='1')return true}
 catch{}
 temporaryApprovals.add(key)
 return false
}

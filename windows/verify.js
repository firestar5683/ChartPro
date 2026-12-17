const crypto=require('node:crypto')
module.exports=({version,sha256,signature},publicKey)=>{
  const key=crypto.createPublicKey({key:{kty:'OKP',crv:'Ed25519',x:Buffer.from(publicKey,'base64').toString('base64url')},format:'jwk'})
  if(!/^1\.0\.\d+$/.test(version)||!/^[a-f0-9]{64}$/.test(sha256)||
    !crypto.verify(null,Buffer.from(version+' '+sha256),key,Buffer.from(signature,'base64')))throw Error('Invalid Windows update signature.')
}

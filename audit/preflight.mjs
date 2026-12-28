import {validateRelease} from '../mvp/release.mjs';
try{
  console.log('Deployment configuration valid',validateRelease(process.env));
}catch(error){
  console.error(error.code==='ERR_INVALID_URL'?'Invalid public origin or database URL.':error.message);
  process.exitCode=1;
}

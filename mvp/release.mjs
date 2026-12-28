import {settings} from './server.mjs';
import {poolOptions} from './postgres.mjs';
import {testGateway} from './billing.mjs';
import {latest} from './migrations.mjs';

export function validateRelease(env){
  if(env.NODE_ENV!=='production')throw Error('Set NODE_ENV=production for deployment.');
  const config=settings(env);
  poolOptions(env.DATABASE_URL);
  if(!['true','false'].includes(env.INVITE_ONLY))throw Error('Set INVITE_ONLY explicitly to true or false.');
  const gateway=testGateway(env);
  return {port:config.port,schema:latest,registration:env.INVITE_ONLY==='true'?'invitation':'open',checkout:gateway?'sandbox':'disabled'};
}

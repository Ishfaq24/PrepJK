import {settings,registrationPolicy} from './server.mjs';
import {poolOptions} from './postgres.mjs';
import {testGateway} from './billing.mjs';
import {latest} from './migrations.mjs';

export function validateRelease(env){
  if(env.NODE_ENV!=='production')throw Error('Set NODE_ENV=production for deployment.');
  const config=settings(env);
  poolOptions(env.DATABASE_URL);
  const inviteOnly=registrationPolicy(env);
  const gateway=testGateway(env);
  return {port:config.port,schema:latest,registration:inviteOnly?'invitation':'open',checkout:gateway?'sandbox':'disabled'};
}

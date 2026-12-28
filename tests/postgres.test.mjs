import test from 'node:test';
import assert from 'node:assert/strict';
import {poolOptions} from '../mvp/postgres.mjs';

test('Neon options enforce verified TLS and preserve the pooled endpoint',()=>{
  const options=poolOptions('postgresql://example:test@demo-pooler.example.neon.tech/db?sslmode=require&channel_binding=require&application_name=practice');
  const url=new URL(options.connectionString);
  assert.equal(url.hostname,'demo-pooler.example.neon.tech');
  assert.equal(url.searchParams.get('application_name'),'practice');
  assert.equal(url.searchParams.has('sslmode'),false);
  assert.equal(options.ssl.rejectUnauthorized,true);
  assert.equal(options.enableChannelBinding,true);
});
test('invalid database URLs are rejected without exposing credentials',()=>{
  assert.throws(()=>poolOptions('not-valid-private-value'),{message:'Set a valid PostgreSQL DATABASE_URL.'});
  assert.throws(()=>poolOptions('https://example.org'),/Expected a PostgreSQL/);
});
test('template connection string fails before a DNS lookup',()=>{
  assert.throws(()=>poolOptions('postgresql://USER:PASSWORD@HOST/DATABASE?sslmode=require'),/template values/);
});

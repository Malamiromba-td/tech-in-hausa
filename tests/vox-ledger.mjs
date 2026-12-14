import {PGlite} from '@electric-sql/pglite';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const db=new PGlite();
await db.exec(`create role service_role bypassrls; create role anon; create role authenticated;create schema auth;create table auth.users(id uuid primary key,email text,raw_user_meta_data jsonb,email_confirmed_at timestamptz,created_at timestamptz,raw_app_meta_data jsonb);`);
await db.exec(fs.readFileSync(new URL('../supabase/migrations/20261214_vox_credits.sql',import.meta.url),'utf8'));
const [a,b,r,j,k]=Array.from({length:5},()=>"'"+crypto.randomUUID()+"'");
const val=async q=>Object.values((await db.query("select "+q)).rows[0])[0];
await db.exec(`insert into auth.users(id) values(${a}),(${b});set role service_role; insert into vox_entries(ref,owner_id,mode,kind,units,kobo,state) values(${r},${a},'test','purchase',10,50000,'pending');`);
for(const [q,expected] of [
[`vox_complete(${r},'live',50000,true)`,false],[`vox_complete(${r},'test',1,true)`,false],
[`vox_balance(${a},'test')`,0],[`vox_complete(${r},'test',50000,true)`,true],[`vox_complete(${r},'test',50000,true)`,true],
[`vox_balance(${a},'test')`,10],[`vox_balance(${a},'live')`,0],[`vox_balance(${b},'test')`,0],
[`vox_buy_voice(${a},'test',${j},7)`,'paid'],[`vox_buy_voice(${a},'test',${j},7)`,'duplicate'],[`vox_buy_voice(${a},'test',${k},4)`,'payment'],
[`vox_complete(${j},'test',0,false)`,true],[`vox_complete(${j},'test',0,false)`,true],[`vox_balance(${a},'test')`,10],
[`vox_buy_voice(${a},'test',${k},4)`,'paid'],[`vox_complete(${k},'test',0,true)`,true],[`vox_complete(${k},'test',0,false)`,false],
[`vox_balance(${a},'test')`,6],["balance from vox_overview('test',0)",6],
["has_function_privilege('authenticated','vox_overview(text,integer)','execute')",false],
["has_table_privilege('anon','vox_entries','select')",false]])assert.equal(await val(q),expected,q);
console.log('21 PostgreSQL checks passed')
const t="'"+crypto.randomUUID()+"'",z="'"+crypto.randomUUID()+"'";
for(const [q,expected] of [
[`vox_trial(${a},'test',${t},1,0)`,'payment'],
[`vox_trial(${a},'test',${t},2,3)`,'trial'],
[`vox_trial_left(${a},'test',3)`,0],
[`vox_trial_left(${a},'live',1000)`,2],
[`vox_trial(${b},'test',${z},2,3)`,'payment'],
[`vox_trial(${b},'test',${z},1,3)`,'trial'],
[`vox_complete(${z},'test',0,false)`,true],
[`vox_trial_left(${b},'test',3)`,0],
[`vox_balance(${a},'test')`,6]
])assert.equal(await val(q),expected,q);
console.log("9 trial checks passed")
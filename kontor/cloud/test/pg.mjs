// Echte Postgres-Datenbank im Speicher mit den Migrationen – so werden die Zugriffsregeln wirklich geprüft.
import { PGlite } from '@electric-sql/pglite';
import { readFileSync, readdirSync } from 'node:fs';
const dir = new URL('../supabase/migrations/', import.meta.url);
export async function makeDb() {
  const db = new PGlite();
  await db.exec(`
    create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
    grant usage on schema public to anon,authenticated,service_role;
    -- wie bei Supabase: neue Tabellen und Funktionen sind erst einmal für alle offen, die Migration muss das selbst schließen
    alter default privileges in schema public grant all on tables to anon,authenticated,service_role;
    alter default privileges in schema public grant execute on functions to anon,authenticated,service_role;
    create schema auth; grant usage on schema auth to anon,authenticated,service_role;
    create table auth.users(id uuid primary key default gen_random_uuid(),email text unique,pw text,created_at timestamptz default now());
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.uid',true),'')::uuid $$;
    create schema storage; grant usage on schema storage to anon,authenticated,service_role;
    create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
    create table storage.objects(id uuid default gen_random_uuid(),bucket_id text,name text,body bytea,mime text,primary key(bucket_id,name));
    alter table storage.objects enable row level security; grant select,insert,update,delete on storage.objects to anon,authenticated,service_role;
    create function storage.foldername(n text) returns text[] language sql immutable as $$ select (string_to_array(n,'/'))[1:array_length(string_to_array(n,'/'),1)-1] $$;
  `);
  for (const f of readdirSync(dir).filter(x => x.endsWith('.sql')).sort()) await db.exec(readFileSync(new URL(f, dir), 'utf8'));
  // Abfrage als bestimmter Nutzer, wie über die Schnittstelle
  db.as = (role, uid, sql, params = []) => db.transaction(async tx => {
    await tx.query(`select set_config('request.uid',$1,true)`, [uid || '']);
    await tx.exec(`set local role ${role}`);
    return tx.query(sql, params);
  });
  db.newUser = async (email, pw = 'x') => (await db.query('insert into auth.users(email,pw) values($1,$2) returning id', [email, pw])).rows[0].id;
  return db;
}

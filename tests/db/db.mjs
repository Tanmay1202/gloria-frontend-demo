// In-memory Postgres with just enough of Supabase's auth schema to run the real migrations.
import { PGlite } from '@electric-sql/pglite';
import fs from 'node:fs';

const MIGRATIONS = new URL('../../supabase/migrations/', import.meta.url);
export const OWNER = '11111111-1111-1111-1111-111111111111';

export async function boot() {
  const db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema auth; create schema extensions;
    create table auth.users(id uuid primary key default gen_random_uuid(), instance_id uuid, aud text, role text,
      email text unique, encrypted_password text, email_confirmed_at timestamptz, raw_app_meta_data jsonb,
      raw_user_meta_data jsonb, created_at timestamptz, updated_at timestamptz, confirmation_token text,
      email_change text, email_change_token_new text, recovery_token text, is_super_admin boolean,
      last_sign_in_at timestamptz);
    create table auth.identities(id uuid, user_id uuid, provider_id text, identity_data jsonb, provider text,
      last_sign_in_at timestamptz, created_at timestamptz, updated_at timestamptz);
    create function auth.uid() returns uuid language sql stable
      as $$ select nullif(current_setting('request.uid', true),'')::uuid $$;
    create publication supabase_realtime;
    create function crypt(text,text) returns text language sql as $$ select md5($1) $$;
    create function gen_salt(text) returns text language sql as $$ select 'x' $$;
    create function extensions.crypt(text,text) returns text language sql as $$ select md5($1) $$;
    create function extensions.gen_salt(text) returns text language sql as $$ select 'x' $$;
    grant usage on schema public, auth to anon, authenticated;
    alter default privileges in schema public grant all on tables to anon, authenticated;`);

  for (const file of fs.readdirSync(MIGRATIONS).sort()) {
    const sql = fs.readFileSync(new URL(file, MIGRATIONS), 'utf8').replace(/create extension[^;]*;/gi, '');
    try {
      await db.exec(sql);
    } catch (e) {
      throw new Error(`${file}: ${e.message}`);
    }
  }
  await db.query(`insert into auth.users(id,email) values ($1,'local@test.test') on conflict do nothing`, [OWNER]);
  await db.query('insert into public.restaurant_owners(user_id) values ($1) on conflict do nothing', [OWNER]);
  return db;
}

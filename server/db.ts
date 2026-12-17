import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import * as schema from "@shared/schema";

const { Pool } = pg;

if (!process.env.DATABASE_URL) {
  throw new Error(
    "DATABASE_URL must be set. Did you forget to provision a database?",
  );
}

export const pool = new Pool({ connectionString: process.env.DATABASE_URL });
export const db = drizzle(pool, { schema });

export async function ensureDatabaseCompatibility() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS user_sessions (
      sid varchar NOT NULL COLLATE "default",
      sess json NOT NULL,
      expire timestamp(6) NOT NULL,
      CONSTRAINT user_sessions_pkey PRIMARY KEY (sid)
    );
  `);

  await pool.query(`
    CREATE INDEX IF NOT EXISTS "IDX_user_sessions_expire"
      ON user_sessions (expire);
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS notifications (
      id serial PRIMARY KEY,
      organization_id integer NOT NULL,
      user_id integer,
      staff_id integer,
      type text NOT NULL DEFAULT 'general',
      severity text NOT NULL DEFAULT 'info',
      source_module text NOT NULL DEFAULT 'system',
      title text NOT NULL,
      message text NOT NULL,
      action_url text,
      entity_type text,
      entity_id integer,
      dedupe_key text,
      metadata text,
      scheduled_for timestamp DEFAULT now(),
      delivered_at timestamp DEFAULT now(),
      read_at timestamp,
      cancelled_at timestamp,
      whatsapp_status text NOT NULL DEFAULT 'pending',
      whatsapp_attempts integer NOT NULL DEFAULT 0,
      whatsapp_sent_at timestamp,
      whatsapp_message_id text,
      whatsapp_error text,
      push_status text NOT NULL DEFAULT 'pending',
      push_attempts integer NOT NULL DEFAULT 0,
      push_sent_at timestamp,
      push_error text,
      created_at timestamp DEFAULT now()
    );
  `);

  await pool.query(`
    ALTER TABLE IF EXISTS notifications
      ADD COLUMN IF NOT EXISTS organization_id integer,
      ADD COLUMN IF NOT EXISTS user_id integer,
      ADD COLUMN IF NOT EXISTS staff_id integer,
      ADD COLUMN IF NOT EXISTS type text DEFAULT 'general',
      ADD COLUMN IF NOT EXISTS severity text DEFAULT 'info',
      ADD COLUMN IF NOT EXISTS source_module text DEFAULT 'system',
      ADD COLUMN IF NOT EXISTS title text,
      ADD COLUMN IF NOT EXISTS message text,
      ADD COLUMN IF NOT EXISTS action_url text,
      ADD COLUMN IF NOT EXISTS entity_type text,
      ADD COLUMN IF NOT EXISTS entity_id integer,
      ADD COLUMN IF NOT EXISTS dedupe_key text,
      ADD COLUMN IF NOT EXISTS metadata text,
      ADD COLUMN IF NOT EXISTS scheduled_for timestamp DEFAULT now(),
      ADD COLUMN IF NOT EXISTS delivered_at timestamp DEFAULT now(),
      ADD COLUMN IF NOT EXISTS read_at timestamp,
      ADD COLUMN IF NOT EXISTS cancelled_at timestamp,
      ADD COLUMN IF NOT EXISTS whatsapp_status text DEFAULT 'pending',
      ADD COLUMN IF NOT EXISTS whatsapp_attempts integer DEFAULT 0,
      ADD COLUMN IF NOT EXISTS whatsapp_sent_at timestamp,
      ADD COLUMN IF NOT EXISTS whatsapp_message_id text,
      ADD COLUMN IF NOT EXISTS whatsapp_error text,
      ADD COLUMN IF NOT EXISTS push_status text DEFAULT 'pending',
      ADD COLUMN IF NOT EXISTS push_attempts integer DEFAULT 0,
      ADD COLUMN IF NOT EXISTS push_sent_at timestamp,
      ADD COLUMN IF NOT EXISTS push_error text,
      ADD COLUMN IF NOT EXISTS created_at timestamp DEFAULT now();
  `);

  await pool.query(`
    UPDATE notifications
    SET whatsapp_status = COALESCE(NULLIF(whatsapp_status, ''), 'pending'),
        whatsapp_attempts = COALESCE(whatsapp_attempts, 0),
        push_status = COALESCE(NULLIF(push_status, ''), 'pending'),
        push_attempts = COALESCE(push_attempts, 0)
    WHERE whatsapp_status IS NULL
       OR whatsapp_status = ''
       OR whatsapp_attempts IS NULL
       OR push_status IS NULL
       OR push_status = ''
       OR push_attempts IS NULL;
  `);

  await pool.query(`
    CREATE INDEX IF NOT EXISTS notifications_org_user_read_idx
      ON notifications (organization_id, user_id, read_at);
  `);

  await pool.query(`
    CREATE INDEX IF NOT EXISTS notifications_org_created_idx
      ON notifications (organization_id, created_at);
  `);

  await pool.query(`
    CREATE UNIQUE INDEX IF NOT EXISTS notifications_org_user_dedupe_unique
      ON notifications (organization_id, user_id, dedupe_key);
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS push_subscriptions (
      id serial PRIMARY KEY,
      organization_id integer NOT NULL,
      user_id integer NOT NULL,
      endpoint text NOT NULL,
      p256dh text NOT NULL,
      auth text NOT NULL,
      user_agent text,
      active boolean NOT NULL DEFAULT true,
      last_seen_at timestamp DEFAULT now(),
      created_at timestamp DEFAULT now(),
      updated_at timestamp DEFAULT now()
    );
  `);

  await pool.query(`
    ALTER TABLE IF EXISTS push_subscriptions
      ADD COLUMN IF NOT EXISTS organization_id integer,
      ADD COLUMN IF NOT EXISTS user_id integer,
      ADD COLUMN IF NOT EXISTS endpoint text,
      ADD COLUMN IF NOT EXISTS p256dh text,
      ADD COLUMN IF NOT EXISTS auth text,
      ADD COLUMN IF NOT EXISTS user_agent text,
      ADD COLUMN IF NOT EXISTS active boolean DEFAULT true,
      ADD COLUMN IF NOT EXISTS last_seen_at timestamp DEFAULT now(),
      ADD COLUMN IF NOT EXISTS created_at timestamp DEFAULT now(),
      ADD COLUMN IF NOT EXISTS updated_at timestamp DEFAULT now();
  `);

  await pool.query(`
    UPDATE push_subscriptions
    SET active = COALESCE(active, true),
        last_seen_at = COALESCE(last_seen_at, now()),
        updated_at = COALESCE(updated_at, now())
    WHERE active IS NULL
       OR last_seen_at IS NULL
       OR updated_at IS NULL;
  `);

  await pool.query(`
    CREATE UNIQUE INDEX IF NOT EXISTS push_subscriptions_endpoint_unique
      ON push_subscriptions (endpoint);
  `);

  await pool.query(`
    CREATE INDEX IF NOT EXISTS push_subscriptions_org_user_active_idx
      ON push_subscriptions (organization_id, user_id, active);
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS audit_logs (
      id serial PRIMARY KEY,
      organization_id integer,
      user_id integer,
      actor_name text,
      actor_role text,
      action text NOT NULL,
      entity_type text NOT NULL,
      entity_id integer,
      message text NOT NULL,
      metadata text,
      ip_address text,
      user_agent text,
      created_at timestamp DEFAULT now()
    );
  `);

  await pool.query(`
    ALTER TABLE IF EXISTS audit_logs
      ADD COLUMN IF NOT EXISTS organization_id integer,
      ADD COLUMN IF NOT EXISTS user_id integer,
      ADD COLUMN IF NOT EXISTS actor_name text,
      ADD COLUMN IF NOT EXISTS actor_role text,
      ADD COLUMN IF NOT EXISTS action text,
      ADD COLUMN IF NOT EXISTS entity_type text,
      ADD COLUMN IF NOT EXISTS entity_id integer,
      ADD COLUMN IF NOT EXISTS message text,
      ADD COLUMN IF NOT EXISTS metadata text,
      ADD COLUMN IF NOT EXISTS ip_address text,
      ADD COLUMN IF NOT EXISTS user_agent text,
      ADD COLUMN IF NOT EXISTS created_at timestamp DEFAULT now();
  `);

  await pool.query(`
    CREATE INDEX IF NOT EXISTS audit_logs_org_created_idx
      ON audit_logs (organization_id, created_at);
  `);

  await pool.query(`
    CREATE INDEX IF NOT EXISTS audit_logs_user_created_idx
      ON audit_logs (user_id, created_at);
  `);

  await pool.query(`
    CREATE INDEX IF NOT EXISTS audit_logs_entity_idx
      ON audit_logs (entity_type, entity_id);
  `);

  await pool.query(`
    ALTER TABLE organizations
      ADD COLUMN IF NOT EXISTS active boolean DEFAULT true;
  `);

  await pool.query(`
    ALTER TABLE organizations
      ADD COLUMN IF NOT EXISTS status text DEFAULT 'active';
  `);

  await pool.query(`
    ALTER TABLE organizations
      ADD COLUMN IF NOT EXISTS stripe_customer_id text,
      ADD COLUMN IF NOT EXISTS stripe_subscription_id text,
      ADD COLUMN IF NOT EXISTS stripe_price_id text,
      ADD COLUMN IF NOT EXISTS stripe_subscription_status text,
      ADD COLUMN IF NOT EXISTS stripe_cancel_at_period_end boolean DEFAULT false,
      ADD COLUMN IF NOT EXISTS stripe_cancel_at timestamp,
      ADD COLUMN IF NOT EXISTS subscription_current_period_end timestamp,
      ADD COLUMN IF NOT EXISTS subscription_updated_at timestamp,
      ADD COLUMN IF NOT EXISTS billing_method text DEFAULT 'stripe',
      ADD COLUMN IF NOT EXISTS manual_billing_due_day integer,
      ADD COLUMN IF NOT EXISTS payment_grace_days integer DEFAULT 10,
      ADD COLUMN IF NOT EXISTS manual_access_until timestamp,
      ADD COLUMN IF NOT EXISTS trial_reminder_sent_for text;
  `);

  await pool.query(`
    ALTER TABLE users
      ADD COLUMN IF NOT EXISTS password_reset_token_hash text,
      ADD COLUMN IF NOT EXISTS password_reset_expires_at timestamp,
      ADD COLUMN IF NOT EXISTS last_login_at timestamp;
  `);

  await pool.query(`
    UPDATE organizations
    SET payment_grace_days = 10
    WHERE payment_grace_days IS NULL
       OR payment_grace_days < 0;
  `);

  await pool.query(`
    UPDATE organizations
    SET billing_method = CASE
      WHEN billing_method IS NULL OR btrim(billing_method) = '' THEN
        CASE
          WHEN manual_access_until IS NOT NULL
            AND stripe_customer_id IS NULL
            AND stripe_subscription_id IS NULL
          THEN 'manual_boleto'
          ELSE 'stripe'
        END
      ELSE billing_method
    END;
  `);

  const upsertManualBoletoClient = async (namePattern: string, dueDay: number) => {
    await pool.query(`
      WITH cutoff AS (
        SELECT
          date_trunc('month', CURRENT_DATE)
          + (($2::int - 1) * interval '1 day')
          + (10 * interval '1 day')
          + interval '23 hours 59 minutes 59 seconds' AS manual_access_until
      )
      UPDATE organizations
      SET billing_method = 'manual_boleto',
          manual_billing_due_day = $2,
          payment_grace_days = 10,
          manual_access_until = cutoff.manual_access_until,
          status = 'active',
          active = true
      FROM cutoff
      WHERE lower(organizations.name) LIKE lower($1)
        AND organizations.stripe_subscription_id IS NULL
        AND (
          organizations.billing_method IS DISTINCT FROM 'manual_boleto'
          OR organizations.manual_billing_due_day IS DISTINCT FROM $2
        );
    `, [namePattern, dueDay]);
  };

  await upsertManualBoletoClient("%consultoria ambiental%", 15);
  await upsertManualBoletoClient("%nosso cuidar%", 22);

  const billingPlanCapacityUpdates = [
    { priceId: process.env.STRIPE_MONTHLY_PRICE_ID?.trim() || process.env.STRIPE_PRICE_ID?.trim(), capacity: 30 },
    { priceId: process.env.STRIPE_SEMIANNUAL_PRICE_ID?.trim(), capacity: 40 },
    { priceId: process.env.STRIPE_ANNUAL_PRICE_ID?.trim(), capacity: 60 },
  ].filter((item): item is { priceId: string; capacity: number } => Boolean(item.priceId));

  for (const { priceId, capacity } of billingPlanCapacityUpdates) {
    await pool.query(`
      UPDATE organizations
      SET capacity = $2
      WHERE stripe_price_id = $1
        AND capacity IS DISTINCT FROM $2;
    `, [priceId, capacity]);
  }

  await pool.query(`
    ALTER TABLE organizations
      ADD CONSTRAINT organizations_manual_billing_due_day_check
      CHECK (manual_billing_due_day IS NULL OR manual_billing_due_day BETWEEN 1 AND 31)
      NOT VALID;
  `).catch((error) => {
    if (error?.code !== "42710") throw error;
  });

  await pool.query(`
    ALTER TABLE organizations
      ADD CONSTRAINT organizations_payment_grace_days_check
      CHECK (payment_grace_days IS NULL OR payment_grace_days BETWEEN 0 AND 60)
      NOT VALID;
  `).catch((error) => {
    if (error?.code !== "42710") throw error;
  });

  await pool.query(`
    UPDATE organizations
    SET status = CASE
      WHEN COALESCE(active, true) = true THEN 'active'
      ELSE 'inactive'
    END
    WHERE status IS NULL OR btrim(status) = '';
  `);

  await pool.query(`
    UPDATE organizations
    SET active = CASE
      WHEN status = 'active' THEN true
      ELSE false
    END
    WHERE active IS NULL;
  `);

  await pool.query(`
    CREATE INDEX IF NOT EXISTS organizations_stripe_customer_id_idx
      ON organizations (stripe_customer_id);
  `);

  await pool.query(`
    CREATE INDEX IF NOT EXISTS organizations_stripe_subscription_id_idx
      ON organizations (stripe_subscription_id);
  `);

  await pool.query(`
    ALTER TABLE staff
      ADD COLUMN IF NOT EXISTS work_schedule text;
  `);

  await pool.query(`
    ALTER TABLE staff
      ADD COLUMN IF NOT EXISTS employment_type text DEFAULT 'clt',
      ADD COLUMN IF NOT EXISTS cpf text,
      ADD COLUMN IF NOT EXISTS cnpj text,
      ADD COLUMN IF NOT EXISTS shift_value real DEFAULT 0,
      ADD COLUMN IF NOT EXISTS bonus_value real DEFAULT 0,
      ADD COLUMN IF NOT EXISTS bonus_notes text,
      ADD COLUMN IF NOT EXISTS bank_name text,
      ADD COLUMN IF NOT EXISTS bank_agency text,
      ADD COLUMN IF NOT EXISTS bank_account text,
      ADD COLUMN IF NOT EXISTS pix_key text,
      ADD COLUMN IF NOT EXISTS specialty text,
      ADD COLUMN IF NOT EXISTS coren text,
      ADD COLUMN IF NOT EXISTS crm text,
      ADD COLUMN IF NOT EXISTS cep text,
      ADD COLUMN IF NOT EXISTS address text,
      ADD COLUMN IF NOT EXISTS email text,
      ADD COLUMN IF NOT EXISTS photo_url text,
      ADD COLUMN IF NOT EXISTS admission_date date,
      ADD COLUMN IF NOT EXISTS active boolean DEFAULT true;
  `);

  // Compatibility for legacy typo: employument_type <-> employment_type
  await pool.query(`
    DO $$
    BEGIN
      IF EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = 'staff'
          AND column_name = 'employument_type'
      )
      AND NOT EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = 'staff'
          AND column_name = 'employment_type'
      ) THEN
        EXECUTE 'ALTER TABLE staff RENAME COLUMN employument_type TO employment_type';
      END IF;
    END $$;
  `);

  await pool.query(`
    ALTER TABLE staff
      ADD COLUMN IF NOT EXISTS employment_type text DEFAULT 'clt',
      ADD COLUMN IF NOT EXISTS employument_type text;
  `);

  await pool.query(`
    UPDATE staff
    SET employment_type = COALESCE(NULLIF(employment_type, ''), NULLIF(employument_type, ''), 'clt');
  `);

  await pool.query(`
    UPDATE staff
    SET employument_type = COALESCE(NULLIF(employument_type, ''), employment_type);
  `);

  await pool.query(`
    UPDATE staff
    SET shift_value = COALESCE(shift_value, 0)
    WHERE shift_value IS NULL;
  `);

  await pool.query(`
    UPDATE staff
    SET bonus_value = COALESCE(bonus_value, 0)
    WHERE bonus_value IS NULL;
  `);

  await pool.query(`
    ALTER TABLE staff
      ADD COLUMN IF NOT EXISTS portal_access boolean DEFAULT false,
      ADD COLUMN IF NOT EXISTS portal_username text,
      ADD COLUMN IF NOT EXISTS portal_user_id integer;
  `);

  await pool.query(`
    ALTER TABLE organizations
      ADD COLUMN IF NOT EXISTS environment_settings text;
  `);

  await pool.query(`
    ALTER TABLE IF EXISTS family_members
      ADD COLUMN IF NOT EXISTS portal_invite_token_hash text,
      ADD COLUMN IF NOT EXISTS portal_invite_expires_at timestamp,
      ADD COLUMN IF NOT EXISTS portal_invited_at timestamp,
      ADD COLUMN IF NOT EXISTS portal_last_login_at timestamp;
  `);

  await pool.query(`
    DO $$
    BEGIN
      IF to_regclass('public.family_members') IS NOT NULL THEN
        EXECUTE 'CREATE INDEX IF NOT EXISTS family_members_portal_invite_token_hash_idx ON family_members (portal_invite_token_hash)';
      END IF;
    END $$;
  `);

  await pool.query(`
    ALTER TABLE residents
      ADD COLUMN IF NOT EXISTS gender text,
      ADD COLUMN IF NOT EXISTS cpf text,
      ADD COLUMN IF NOT EXISTS rg text,
      ADD COLUMN IF NOT EXISTS sus_number text,
      ADD COLUMN IF NOT EXISTS blood_type text,
      ADD COLUMN IF NOT EXISTS marital_status text,
      ADD COLUMN IF NOT EXISTS nationality text DEFAULT 'Brasileiro(a)',
      ADD COLUMN IF NOT EXISTS status text DEFAULT 'active',
      ADD COLUMN IF NOT EXISTS health_notes text,
      ADD COLUMN IF NOT EXISTS allergies text,
      ADD COLUMN IF NOT EXISTS dietary_restrictions text,
      ADD COLUMN IF NOT EXISTS mobility_status text,
      ADD COLUMN IF NOT EXISTS cognitive_status text,
      ADD COLUMN IF NOT EXISTS contact_relationship text,
      ADD COLUMN IF NOT EXISTS photo_url text,
      ADD COLUMN IF NOT EXISTS care_type text DEFAULT 'residential',
      ADD COLUMN IF NOT EXISTS cep text,
      ADD COLUMN IF NOT EXISTS address text,
      ADD COLUMN IF NOT EXISTS address_number text,
      ADD COLUMN IF NOT EXISTS address_complement text,
      ADD COLUMN IF NOT EXISTS neighborhood text,
      ADD COLUMN IF NOT EXISTS city text,
      ADD COLUMN IF NOT EXISTS state text;
  `);

  await pool.query(`
    UPDATE residents
    SET care_type = COALESCE(NULLIF(care_type, ''), 'residential')
    WHERE care_type IS NULL OR care_type = '';
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS patient_documents (
      id serial PRIMARY KEY,
      organization_id integer NOT NULL,
      resident_id integer NOT NULL,
      title text NOT NULL,
      subtitle text,
      category text NOT NULL DEFAULT 'document',
      file_name text NOT NULL,
      file_type text,
      file_size integer,
      file_data text NOT NULL,
      created_by_user_id integer,
      created_at timestamp DEFAULT now()
    );
  `);

  await pool.query(`
    ALTER TABLE IF EXISTS patient_documents
      ADD COLUMN IF NOT EXISTS organization_id integer,
      ADD COLUMN IF NOT EXISTS resident_id integer,
      ADD COLUMN IF NOT EXISTS title text,
      ADD COLUMN IF NOT EXISTS subtitle text,
      ADD COLUMN IF NOT EXISTS category text DEFAULT 'document',
      ADD COLUMN IF NOT EXISTS file_name text,
      ADD COLUMN IF NOT EXISTS file_type text,
      ADD COLUMN IF NOT EXISTS file_size integer,
      ADD COLUMN IF NOT EXISTS file_data text,
      ADD COLUMN IF NOT EXISTS created_by_user_id integer,
      ADD COLUMN IF NOT EXISTS created_at timestamp DEFAULT now();
  `);

  await pool.query(`
    UPDATE patient_documents
    SET category = COALESCE(NULLIF(category, ''), 'document')
    WHERE category IS NULL OR category = '';
  `);

  await pool.query(`
    CREATE INDEX IF NOT EXISTS patient_documents_org_resident_idx
      ON patient_documents (organization_id, resident_id, created_at);
  `);

  // ===== Equipe: status operacional, formação, fardamento, documentos =====
  await pool.query(`
    ALTER TABLE staff
      ADD COLUMN IF NOT EXISTS workforce_status text NOT NULL DEFAULT 'contratado',
      ADD COLUMN IF NOT EXISTS formation text,
      ADD COLUMN IF NOT EXISTS uniform_size text;
  `);

  await pool.query(`
    ALTER TABLE residents
      ADD COLUMN IF NOT EXISTS preferred_staff_id_1 integer,
      ADD COLUMN IF NOT EXISTS preferred_staff_id_2 integer,
      ADD COLUMN IF NOT EXISTS preferred_staff_id_3 integer;
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS staff_documents (
      id serial PRIMARY KEY,
      organization_id integer NOT NULL,
      staff_id integer NOT NULL,
      title text NOT NULL,
      subtitle text,
      category text NOT NULL DEFAULT 'contrato',
      file_name text NOT NULL,
      file_type text,
      file_size integer,
      file_data text NOT NULL,
      created_by_user_id integer,
      created_at timestamp DEFAULT now()
    );
  `);
  await pool.query(`
    CREATE INDEX IF NOT EXISTS staff_documents_org_staff_idx
      ON staff_documents (organization_id, staff_id, created_at);
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS approved_processes (
      id serial PRIMARY KEY,
      organization_id integer NOT NULL,
      candidate_name text NOT NULL,
      phone text,
      email text,
      formation text,
      uniform_size text,
      notes text,
      status text NOT NULL DEFAULT 'aprovado',
      approved_at timestamp DEFAULT now(),
      converted_staff_id integer,
      created_at timestamp DEFAULT now()
    );
  `);
  await pool.query(`
    CREATE INDEX IF NOT EXISTS approved_processes_org_idx ON approved_processes (organization_id);
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS agenda_reminders (
      id serial PRIMARY KEY,
      organization_id integer NOT NULL,
      title text NOT NULL,
      description text,
      category text NOT NULL DEFAULT 'geral',
      due_at timestamp NOT NULL,
      notify_at timestamp,
      status text NOT NULL DEFAULT 'pending',
      assigned_staff_id integer,
      related_resident_id integer,
      created_by_user_id integer,
      completed_at timestamp,
      created_at timestamp DEFAULT now()
    );
  `);
  await pool.query(`
    CREATE INDEX IF NOT EXISTS agenda_reminders_org_due_idx ON agenda_reminders (organization_id, due_at);
  `);

  await pool.query(`
    ALTER TABLE IF EXISTS medical_records
      ADD COLUMN IF NOT EXISTS staff_id integer,
      ADD COLUMN IF NOT EXISTS glucose_level integer,
      ADD COLUMN IF NOT EXISTS daily_checklist text;
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS time_clock_locations (
      id serial PRIMARY KEY,
      organization_id integer NOT NULL,
      name text NOT NULL,
      address text,
      latitude real NOT NULL,
      longitude real NOT NULL,
      radius_meters integer NOT NULL DEFAULT 200,
      active boolean DEFAULT true,
      created_at timestamp DEFAULT now()
    );
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS time_clock_entries (
      id serial PRIMARY KEY,
      organization_id integer NOT NULL,
      staff_id integer NOT NULL,
      user_id integer,
      location_id integer,
      event_type text NOT NULL,
      event_time timestamp NOT NULL DEFAULT now(),
      latitude real,
      longitude real,
      accuracy real,
      distance_meters real,
      geofence_radius_meters integer,
      status text NOT NULL DEFAULT 'valid',
      notes text,
      ip_address text,
      user_agent text,
      created_at timestamp DEFAULT now()
    );
  `);

  await pool.query(`
    ALTER TABLE IF EXISTS time_clock_locations
      ADD COLUMN IF NOT EXISTS address text,
      ADD COLUMN IF NOT EXISTS radius_meters integer NOT NULL DEFAULT 200,
      ADD COLUMN IF NOT EXISTS active boolean DEFAULT true;
  `);

  await pool.query(`
    ALTER TABLE IF EXISTS time_clock_entries
      ALTER COLUMN latitude DROP NOT NULL,
      ALTER COLUMN longitude DROP NOT NULL;
  `);

  await pool.query(`
    ALTER TABLE IF EXISTS time_clock_entries
      ADD COLUMN IF NOT EXISTS user_id integer,
      ADD COLUMN IF NOT EXISTS location_id integer,
      ADD COLUMN IF NOT EXISTS accuracy real,
      ADD COLUMN IF NOT EXISTS distance_meters real,
      ADD COLUMN IF NOT EXISTS geofence_radius_meters integer,
      ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'valid',
      ADD COLUMN IF NOT EXISTS notes text,
      ADD COLUMN IF NOT EXISTS ip_address text,
      ADD COLUMN IF NOT EXISTS user_agent text;
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS time_clock_adjustment_requests (
      id serial PRIMARY KEY,
      organization_id integer NOT NULL,
      staff_id integer NOT NULL,
      requested_by_user_id integer,
      entry_id integer,
      event_type text NOT NULL,
      requested_event_time timestamp NOT NULL,
      reason text NOT NULL,
      notes text,
      status text NOT NULL DEFAULT 'pending',
      reviewed_by_user_id integer,
      reviewed_at timestamp,
      reviewer_notes text,
      applied_entry_id integer,
      created_at timestamp DEFAULT now()
    );
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS time_clock_audit_logs (
      id serial PRIMARY KEY,
      organization_id integer NOT NULL,
      staff_id integer,
      entity_type text NOT NULL,
      entity_id integer,
      action text NOT NULL,
      performed_by_user_id integer,
      previous_value text,
      new_value text,
      reason text,
      created_at timestamp DEFAULT now()
    );
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS time_clock_closures (
      id serial PRIMARY KEY,
      organization_id integer NOT NULL,
      reference_month text NOT NULL,
      status text NOT NULL DEFAULT 'closed',
      notes text,
      closed_by_user_id integer,
      closed_at timestamp DEFAULT now(),
      reopened_by_user_id integer,
      reopened_at timestamp,
      created_at timestamp DEFAULT now()
    );
  `);

  await pool.query(`
    ALTER TABLE IF EXISTS time_clock_adjustment_requests
      ADD COLUMN IF NOT EXISTS requested_by_user_id integer,
      ADD COLUMN IF NOT EXISTS entry_id integer,
      ADD COLUMN IF NOT EXISTS reviewed_by_user_id integer,
      ADD COLUMN IF NOT EXISTS reviewed_at timestamp,
      ADD COLUMN IF NOT EXISTS reviewer_notes text,
      ADD COLUMN IF NOT EXISTS applied_entry_id integer;
  `);

  await pool.query(`
    ALTER TABLE IF EXISTS time_clock_closures
      ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'closed',
      ADD COLUMN IF NOT EXISTS notes text,
      ADD COLUMN IF NOT EXISTS closed_by_user_id integer,
      ADD COLUMN IF NOT EXISTS closed_at timestamp DEFAULT now(),
      ADD COLUMN IF NOT EXISTS reopened_by_user_id integer,
      ADD COLUMN IF NOT EXISTS reopened_at timestamp;
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS accounts_payable (
      id serial PRIMARY KEY,
      organization_id integer NOT NULL,
      staff_id integer,
      resident_id integer,
      title text NOT NULL,
      category text NOT NULL DEFAULT 'staff',
      reference_month text,
      due_date date NOT NULL,
      amount real NOT NULL,
      discount real DEFAULT 0,
      extra real DEFAULT 0,
      status text NOT NULL DEFAULT 'pending',
      paid_at timestamp,
      payment_method text,
      notes text,
      created_at timestamp DEFAULT now()
    );
  `);

  await pool.query(`
    ALTER TABLE IF EXISTS accounts_payable
      ADD COLUMN IF NOT EXISTS staff_id integer,
      ADD COLUMN IF NOT EXISTS resident_id integer,
      ADD COLUMN IF NOT EXISTS title text,
      ADD COLUMN IF NOT EXISTS category text DEFAULT 'staff',
      ADD COLUMN IF NOT EXISTS reference_month text,
      ADD COLUMN IF NOT EXISTS due_date date,
      ADD COLUMN IF NOT EXISTS amount real,
      ADD COLUMN IF NOT EXISTS discount real DEFAULT 0,
      ADD COLUMN IF NOT EXISTS extra real DEFAULT 0,
      ADD COLUMN IF NOT EXISTS status text DEFAULT 'pending',
      ADD COLUMN IF NOT EXISTS paid_at timestamp,
      ADD COLUMN IF NOT EXISTS payment_method text,
      ADD COLUMN IF NOT EXISTS notes text,
      ADD COLUMN IF NOT EXISTS created_at timestamp DEFAULT now();
  `);

  await pool.query(`
    ALTER TABLE IF EXISTS contracts
      ADD COLUMN IF NOT EXISTS discount real DEFAULT 0;
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS crm_opportunities (
      id serial PRIMARY KEY,
      organization_id integer NOT NULL,
      title text NOT NULL,
      contact_name text,
      contact_phone text,
      contact_email text,
      source text,
      stage text NOT NULL DEFAULT 'lead',
      amount real DEFAULT 0,
      expected_close_date date,
      owner_id integer,
      owner_staff_id integer,
      notes text,
      follow_up_tasks text DEFAULT '[]',
      lost_reason text,
      position integer DEFAULT 0,
      created_at timestamp DEFAULT now(),
      updated_at timestamp DEFAULT now()
    );
  `);

  await pool.query(`
    ALTER TABLE IF EXISTS crm_opportunities
      ADD COLUMN IF NOT EXISTS organization_id integer,
      ADD COLUMN IF NOT EXISTS title text,
      ADD COLUMN IF NOT EXISTS contact_name text,
      ADD COLUMN IF NOT EXISTS contact_phone text,
      ADD COLUMN IF NOT EXISTS contact_email text,
      ADD COLUMN IF NOT EXISTS source text,
      ADD COLUMN IF NOT EXISTS stage text DEFAULT 'lead',
      ADD COLUMN IF NOT EXISTS amount real DEFAULT 0,
      ADD COLUMN IF NOT EXISTS expected_close_date date,
      ADD COLUMN IF NOT EXISTS owner_id integer,
      ADD COLUMN IF NOT EXISTS owner_staff_id integer,
      ADD COLUMN IF NOT EXISTS notes text,
      ADD COLUMN IF NOT EXISTS follow_up_tasks text DEFAULT '[]',
      ADD COLUMN IF NOT EXISTS lost_reason text,
      ADD COLUMN IF NOT EXISTS position integer DEFAULT 0,
      ADD COLUMN IF NOT EXISTS created_at timestamp DEFAULT now(),
      ADD COLUMN IF NOT EXISTS updated_at timestamp DEFAULT now();
  `);

  await pool.query(`
    UPDATE crm_opportunities
    SET follow_up_tasks = '[]'
    WHERE follow_up_tasks IS NULL OR btrim(follow_up_tasks) = '';
  `);

  await pool.query(`
    UPDATE crm_opportunities
    SET stage = 'no_interest'
    WHERE stage = 'lost';
  `);

  await pool.query(`
    ALTER TABLE organizations
      ADD COLUMN IF NOT EXISTS lifecycle_stage text DEFAULT 'trial',
      ADD COLUMN IF NOT EXISTS commercial_owner_user_id integer,
      ADD COLUMN IF NOT EXISTS tags text DEFAULT '[]',
      ADD COLUMN IF NOT EXISTS next_follow_up_at timestamp,
      ADD COLUMN IF NOT EXISTS commercial_notes text,
      ADD COLUMN IF NOT EXISTS churn_reason text,
      ADD COLUMN IF NOT EXISTS custom_plan_enabled boolean DEFAULT false,
      ADD COLUMN IF NOT EXISTS custom_plan_label text,
      ADD COLUMN IF NOT EXISTS custom_plan_amount_cents integer,
      ADD COLUMN IF NOT EXISTS custom_plan_interval text DEFAULT 'month',
      ADD COLUMN IF NOT EXISTS custom_plan_interval_count integer DEFAULT 1,
      ADD COLUMN IF NOT EXISTS custom_plan_patient_limit integer;
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS commercial_contacts (
      id serial PRIMARY KEY,
      organization_id integer NOT NULL,
      name text NOT NULL,
      role text,
      email text,
      phone text,
      is_primary boolean DEFAULT false,
      created_at timestamp DEFAULT now()
    );
  `);

  await pool.query(`
    CREATE INDEX IF NOT EXISTS commercial_contacts_org_idx
      ON commercial_contacts (organization_id);
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS commercial_activities (
      id serial PRIMARY KEY,
      organization_id integer NOT NULL,
      type text NOT NULL DEFAULT 'note',
      body text NOT NULL,
      actor_user_id integer,
      metadata text,
      created_at timestamp DEFAULT now()
    );
  `);

  await pool.query(`
    CREATE INDEX IF NOT EXISTS commercial_activities_org_created_idx
      ON commercial_activities (organization_id, created_at);
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS commercial_tasks (
      id serial PRIMARY KEY,
      organization_id integer NOT NULL,
      title text NOT NULL,
      due_at timestamp,
      status text NOT NULL DEFAULT 'open',
      assignee_user_id integer,
      queue text,
      dedupe_key text,
      created_at timestamp DEFAULT now(),
      completed_at timestamp
    );
  `);

  await pool.query(`
    CREATE INDEX IF NOT EXISTS commercial_tasks_org_status_idx
      ON commercial_tasks (organization_id, status);
  `);

  await pool.query(`
    CREATE INDEX IF NOT EXISTS commercial_tasks_dedupe_idx
      ON commercial_tasks (dedupe_key);
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS manual_billing_cycles (
      id serial PRIMARY KEY,
      organization_id integer NOT NULL,
      period_ym text NOT NULL,
      due_date date NOT NULL,
      amount_cents integer,
      status text NOT NULL DEFAULT 'pending',
      paid_at timestamp,
      note text,
      created_at timestamp DEFAULT now()
    );
  `);

  await pool.query(`
    CREATE UNIQUE INDEX IF NOT EXISTS manual_billing_cycles_org_period_unique
      ON manual_billing_cycles (organization_id, period_ym);
  `);

  await pool.query(`
    ALTER TABLE medications
      ADD COLUMN IF NOT EXISTS pharmacy_item_id integer,
      ADD COLUMN IF NOT EXISTS units_per_dose real DEFAULT 1,
      ADD COLUMN IF NOT EXISTS stock_scope text DEFAULT 'org';
  `);

  await pool.query(`
    UPDATE medications
    SET units_per_dose = 1
    WHERE units_per_dose IS NULL;
  `);

  await pool.query(`
    UPDATE medications
    SET stock_scope = 'org'
    WHERE stock_scope IS NULL OR btrim(stock_scope) = '';
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS pharmacy_items (
      id serial PRIMARY KEY,
      organization_id integer NOT NULL,
      name text NOT NULL,
      active_ingredient text,
      form text,
      strength text,
      strength_value real,
      strength_unit text,
      unit text NOT NULL DEFAULT 'cp',
      min_stock real NOT NULL DEFAULT 0,
      controlled boolean NOT NULL DEFAULT false,
      active boolean NOT NULL DEFAULT true,
      created_at timestamp DEFAULT now()
    );
  `);

  await pool.query(`
    CREATE INDEX IF NOT EXISTS pharmacy_items_org_idx
      ON pharmacy_items (organization_id);
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS pharmacy_lots (
      id serial PRIMARY KEY,
      organization_id integer NOT NULL,
      item_id integer NOT NULL,
      scope text NOT NULL DEFAULT 'org',
      resident_id integer,
      lot_code text,
      expiry_date date,
      quantity_on_hand real NOT NULL DEFAULT 0,
      received_at timestamp DEFAULT now(),
      source text NOT NULL DEFAULT 'purchase',
      notes text,
      created_at timestamp DEFAULT now()
    );
  `);

  await pool.query(`
    CREATE INDEX IF NOT EXISTS pharmacy_lots_org_item_idx
      ON pharmacy_lots (organization_id, item_id);
  `);

  await pool.query(`
    CREATE INDEX IF NOT EXISTS pharmacy_lots_scope_resident_idx
      ON pharmacy_lots (organization_id, scope, resident_id);
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS pharmacy_movements (
      id serial PRIMARY KEY,
      organization_id integer NOT NULL,
      type text NOT NULL,
      item_id integer NOT NULL,
      lot_id integer,
      quantity real NOT NULL,
      scope text NOT NULL DEFAULT 'org',
      resident_id integer,
      staff_id integer,
      medication_administration_id integer,
      reason text,
      stock_shortage boolean NOT NULL DEFAULT false,
      occurred_at timestamp DEFAULT now(),
      created_at timestamp DEFAULT now()
    );
  `);

  await pool.query(`
    CREATE UNIQUE INDEX IF NOT EXISTS pharmacy_movements_admin_unique
      ON pharmacy_movements (medication_administration_id);
  `);

  await pool.query(`
    CREATE INDEX IF NOT EXISTS pharmacy_movements_org_item_idx
      ON pharmacy_movements (organization_id, item_id);
  `);

  await pool.query(`
    ALTER TABLE pharmacy_items
      ADD COLUMN IF NOT EXISTS strength_value real,
      ADD COLUMN IF NOT EXISTS strength_unit text;
  `);

  await pool.query(`
    UPDATE pharmacy_items
    SET unit = lower(btrim(unit))
    WHERE unit IS NOT NULL;
  `);

  // Best-effort normalize common stock unit aliases
  await pool.query(`
    UPDATE pharmacy_items SET unit = 'cp'
    WHERE lower(btrim(unit)) IN ('comprimido', 'comprimidos', 'comp', 'comp.', 'tablet');
  `);
  await pool.query(`
    UPDATE pharmacy_items SET unit = 'ml'
    WHERE lower(btrim(unit)) IN ('mililitro', 'mililitros', 'ml.');
  `);
  await pool.query(`
    UPDATE pharmacy_items SET unit = 'ampola'
    WHERE lower(btrim(unit)) IN ('ampolas');
  `);
  await pool.query(`
    UPDATE pharmacy_items SET unit = 'gota'
    WHERE lower(btrim(unit)) IN ('gotas');
  `);
  await pool.query(`
    UPDATE pharmacy_items SET unit = 'un'
    WHERE unit IS NULL OR btrim(unit) = ''
       OR lower(btrim(unit)) NOT IN ('cp', 'ml', 'ampola', 'gota', 'aplicacao', 'un');
  `);

  // Best-effort normalize common pharmaceutical forms
  await pool.query(`
    UPDATE pharmacy_items SET form = 'comprimido'
    WHERE form IS NOT NULL AND lower(btrim(form)) IN ('comprimido', 'comprimidos', 'comp', 'comp.', 'tablet');
  `);
  await pool.query(`
    UPDATE pharmacy_items SET form = 'capsula'
    WHERE form IS NOT NULL AND lower(btrim(form)) IN ('capsula', 'cápsula', 'capsulas', 'cápsulas');
  `);
  await pool.query(`
    UPDATE pharmacy_items SET form = 'xarope'
    WHERE form IS NOT NULL AND lower(btrim(form)) IN ('xarope', 'xaropes', 'syrup');
  `);
  await pool.query(`
    UPDATE pharmacy_items SET form = 'solucao_oral'
    WHERE form IS NOT NULL AND lower(btrim(form)) IN ('solucao oral', 'solução oral', 'solucao_oral');
  `);
  await pool.query(`
    UPDATE pharmacy_items SET form = 'ampola'
    WHERE form IS NOT NULL AND lower(btrim(form)) IN ('ampola', 'ampolas');
  `);
  await pool.query(`
    UPDATE pharmacy_items SET form = 'gotas'
    WHERE form IS NOT NULL AND lower(btrim(form)) IN ('gota', 'gotas');
  `);
  await pool.query(`
    UPDATE pharmacy_items SET form = 'outro'
    WHERE form IS NOT NULL AND btrim(form) <> ''
      AND lower(btrim(form)) NOT IN (
        'comprimido', 'capsula', 'solucao_oral', 'xarope', 'gotas', 'ampola',
        'injecao', 'creme', 'pomada', 'adesivo', 'inalacao', 'supositorio', 'outro'
      );
  `);

  // Parse simple strength texts like "500 mg" into structured columns when empty
  await pool.query(`
    UPDATE pharmacy_items
    SET
      strength_value = replace(substring(btrim(strength) from '^([0-9]+([.,][0-9]+)?)'), ',', '.')::real,
      strength_unit = CASE
        WHEN lower(btrim(strength)) ~ 'mg/5\\s*ml' THEN 'mg_por_5ml'
        WHEN lower(btrim(strength)) ~ 'mg/ml' THEN 'mg_por_ml'
        WHEN lower(btrim(strength)) ~ '(^|[^a-z])(mcg|µg|ug)([^a-z]|$)' THEN 'mcg'
        WHEN lower(btrim(strength)) ~ '(^|[^a-z])ui([^a-z]|$)' THEN 'UI'
        WHEN lower(btrim(strength)) ~ '(^|[^a-z])meq([^a-z]|$)' THEN 'mEq'
        WHEN position('%' in btrim(strength)) > 0 THEN 'percent'
        WHEN lower(btrim(strength)) ~ '(^|[^a-z])g([^a-z]|$)' AND lower(btrim(strength)) !~ 'mg' THEN 'g'
        WHEN lower(btrim(strength)) ~ '(^|[^a-z])mg([^a-z/]|$)' THEN 'mg'
        ELSE NULL
      END
    WHERE strength IS NOT NULL
      AND btrim(strength) <> ''
      AND strength_value IS NULL
      AND btrim(strength) ~ '^[0-9]+([.,][0-9]+)?';
  `);

  // ===== Referral partners (influenciadores) =====
  await pool.query(`
    CREATE TABLE IF NOT EXISTS referral_partners (
      id serial PRIMARY KEY,
      name text NOT NULL,
      code text NOT NULL,
      active boolean NOT NULL DEFAULT true,
      notes text,
      created_at timestamp DEFAULT now()
    );
  `);
  await pool.query(`
    CREATE UNIQUE INDEX IF NOT EXISTS referral_partners_code_unique_idx
      ON referral_partners (code);
  `);
  await pool.query(`
    ALTER TABLE IF EXISTS organizations
      ADD COLUMN IF NOT EXISTS referral_partner_id integer,
      ADD COLUMN IF NOT EXISTS referral_code text;
  `);
  await pool.query(`
    CREATE INDEX IF NOT EXISTS organizations_referral_partner_idx
      ON organizations (referral_partner_id);
  `);

  // ===== Promo campaigns (R$1 primeiro mês) =====
  await pool.query(`
    CREATE TABLE IF NOT EXISTS promo_campaigns (
      id serial PRIMARY KEY,
      key text NOT NULL,
      active boolean NOT NULL DEFAULT false,
      "limit" integer NOT NULL DEFAULT 50,
      consumed integer NOT NULL DEFAULT 0,
      reserved integer NOT NULL DEFAULT 0,
      activated_at timestamp,
      stripe_coupon_id text,
      regular_price_cents integer,
      created_at timestamp DEFAULT now()
    );
  `);
  await pool.query(`
    CREATE UNIQUE INDEX IF NOT EXISTS promo_campaigns_key_unique_idx
      ON promo_campaigns (key);
  `);
  await pool.query(`
    INSERT INTO promo_campaigns (key, active, "limit", consumed, reserved)
    VALUES ('first_month_1', false, 50, 0, 0)
    ON CONFLICT (key) DO NOTHING;
  `);
  await pool.query(`
    ALTER TABLE IF EXISTS organizations
      ADD COLUMN IF NOT EXISTS promo_campaign_key text,
      ADD COLUMN IF NOT EXISTS promo_reserved_at timestamp,
      ADD COLUMN IF NOT EXISTS promo_consumed_at timestamp;
  `);
  await pool.query(`
    CREATE INDEX IF NOT EXISTS organizations_promo_campaign_idx
      ON organizations (promo_campaign_key);
  `);

  // ===== Service plans (catálogo editável pela org) =====
  await pool.query(`
    CREATE TABLE IF NOT EXISTS service_plans (
      id serial PRIMARY KEY,
      organization_id integer NOT NULL,
      code text NOT NULL,
      name text NOT NULL,
      description text,
      hours_label text,
      recurrence text NOT NULL DEFAULT 'recorrente',
      base_value real,
      active boolean NOT NULL DEFAULT true,
      sort_order integer NOT NULL DEFAULT 0,
      created_at timestamp DEFAULT now()
    );
  `);
  await pool.query(`
    CREATE UNIQUE INDEX IF NOT EXISTS service_plans_org_code_idx
      ON service_plans (organization_id, code);
  `);
  await pool.query(`
    CREATE INDEX IF NOT EXISTS service_plans_org_idx
      ON service_plans (organization_id);
  `);

  // Seed Standard/Premium/VIP for orgs that still have none
  await pool.query(`
    INSERT INTO service_plans (organization_id, code, name, description, recurrence, sort_order, active)
    SELECT o.id, d.code, d.name, d.description, 'recorrente', d.sort_order, true
    FROM organizations o
    CROSS JOIN (
      VALUES
        ('standard', 'Standard', 'Plano padrão', 0),
        ('premium', 'Premium', 'Plano intermediário', 1),
        ('vip', 'VIP', 'Plano completo', 2)
    ) AS d(code, name, description, sort_order)
    WHERE NOT EXISTS (
      SELECT 1 FROM service_plans sp WHERE sp.organization_id = o.id
    );
  `);
}

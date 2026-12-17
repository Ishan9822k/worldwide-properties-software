-- Row Level Security (defense in depth). The app's normal connection (table owner) is unaffected; requests made on behalf of an
-- associate or customer run inside a transaction that does SET LOCAL ROLE app_restricted and sets app.user_id / app.role.
DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_restricted') THEN CREATE ROLE app_restricted NOLOGIN NOINHERIT; END IF; END $$;
--> statement-breakpoint
GRANT app_restricted TO CURRENT_USER;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION app_uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('app.user_id', true), '')::uuid $$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION app_role() RETURNS text LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('app.role', true), '') $$;
--> statement-breakpoint
-- Lets an associate learn only WHETHER bank details are on file, without ever being able to read the encrypted column.
CREATE OR REPLACE FUNCTION app_has_bank() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$ SELECT coalesce((SELECT bank_details_enc IS NOT NULL FROM associates WHERE user_id = app_uid()), false) $$;
--> statement-breakpoint
GRANT USAGE ON SCHEMA public TO app_restricted;
--> statement-breakpoint
ALTER TABLE customers ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE bookings ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE installments ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE payments ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE payment_allocations ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE units ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE projects ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE leads ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE lead_activities ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE commission_entries ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE payouts ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE payout_items ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE associates ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE commission_rules ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE settings ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE counters ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE documents ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE payment_plans ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
GRANT SELECT ON customers TO app_restricted;
--> statement-breakpoint
GRANT SELECT ON bookings TO app_restricted;
--> statement-breakpoint
GRANT SELECT ON installments TO app_restricted;
--> statement-breakpoint
GRANT SELECT ON payments TO app_restricted;
--> statement-breakpoint
GRANT SELECT ON payment_allocations TO app_restricted;
--> statement-breakpoint
GRANT SELECT ON units TO app_restricted;
--> statement-breakpoint
GRANT SELECT ON projects TO app_restricted;
--> statement-breakpoint
GRANT SELECT ON leads TO app_restricted;
--> statement-breakpoint
GRANT SELECT ON lead_activities TO app_restricted;
--> statement-breakpoint
GRANT SELECT ON commission_entries TO app_restricted;
--> statement-breakpoint
GRANT SELECT ON payouts TO app_restricted;
--> statement-breakpoint
GRANT SELECT ON payout_items TO app_restricted;
--> statement-breakpoint
DO $$ DECLARE c text; BEGIN SELECT string_agg(quote_ident(column_name), ',') INTO c FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'associates' AND column_name <> 'bank_details_enc'; EXECUTE 'GRANT SELECT (' || c || ') ON associates TO app_restricted'; END $$;
--> statement-breakpoint
DO $$ DECLARE c text; BEGIN SELECT string_agg(quote_ident(column_name), ',') INTO c FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'users' AND column_name NOT IN ('password_hash', 'session_version', 'failed_logins', 'locked_until'); EXECUTE 'GRANT SELECT (' || c || ') ON users TO app_restricted'; END $$;
--> statement-breakpoint
GRANT INSERT ON customers, leads, lead_activities, audit_logs TO app_restricted;
--> statement-breakpoint
GRANT UPDATE (status, next_follow_up, notes, updated_at, interest) ON leads TO app_restricted;
--> statement-breakpoint
CREATE POLICY customers_select ON customers AS PERMISSIVE FOR SELECT TO app_restricted USING ((app_role() = 'associate' AND associate_id = app_uid()) OR (app_role() = 'customer' AND user_id = app_uid()));
--> statement-breakpoint
CREATE POLICY customers_insert ON customers AS PERMISSIVE FOR INSERT TO app_restricted WITH CHECK (app_role() = 'associate' AND associate_id = app_uid() AND source = 'associate' AND user_id IS NULL);
--> statement-breakpoint
CREATE POLICY bookings_select ON bookings AS PERMISSIVE FOR SELECT TO app_restricted USING ((app_role() = 'associate' AND (associate_id = app_uid() OR id IN (SELECT booking_id FROM commission_entries WHERE associate_id = app_uid()))) OR (app_role() = 'customer' AND customer_id IN (SELECT id FROM customers WHERE user_id = app_uid())));
--> statement-breakpoint
CREATE POLICY installments_select ON installments AS PERMISSIVE FOR SELECT TO app_restricted USING (booking_id IN (SELECT id FROM bookings WHERE (app_role() = 'associate' AND associate_id = app_uid()) OR (app_role() = 'customer' AND customer_id IN (SELECT id FROM customers WHERE user_id = app_uid()))));
--> statement-breakpoint
CREATE POLICY payments_select ON payments AS PERMISSIVE FOR SELECT TO app_restricted USING (booking_id IN (SELECT id FROM bookings WHERE (app_role() = 'associate' AND associate_id = app_uid()) OR (app_role() = 'customer' AND customer_id IN (SELECT id FROM customers WHERE user_id = app_uid()))));
--> statement-breakpoint
CREATE POLICY allocations_select ON payment_allocations AS PERMISSIVE FOR SELECT TO app_restricted USING (payment_id IN (SELECT id FROM payments));
--> statement-breakpoint
CREATE POLICY units_select ON units AS PERMISSIVE FOR SELECT TO app_restricted USING (app_role() = 'associate' OR (app_role() = 'customer' AND id IN (SELECT unit_id FROM bookings)));
--> statement-breakpoint
CREATE POLICY projects_select ON projects AS PERMISSIVE FOR SELECT TO app_restricted USING (app_role() IN ('associate', 'customer'));
--> statement-breakpoint
CREATE POLICY leads_select ON leads AS PERMISSIVE FOR SELECT TO app_restricted USING (app_role() = 'associate' AND associate_id = app_uid());
--> statement-breakpoint
CREATE POLICY leads_insert ON leads AS PERMISSIVE FOR INSERT TO app_restricted WITH CHECK (app_role() = 'associate' AND associate_id = app_uid());
--> statement-breakpoint
CREATE POLICY leads_update ON leads AS PERMISSIVE FOR UPDATE TO app_restricted USING (app_role() = 'associate' AND associate_id = app_uid()) WITH CHECK (app_role() = 'associate' AND associate_id = app_uid());
--> statement-breakpoint
CREATE POLICY lead_activities_select ON lead_activities AS PERMISSIVE FOR SELECT TO app_restricted USING (lead_id IN (SELECT id FROM leads));
--> statement-breakpoint
CREATE POLICY lead_activities_insert ON lead_activities AS PERMISSIVE FOR INSERT TO app_restricted WITH CHECK (lead_id IN (SELECT id FROM leads));
--> statement-breakpoint
CREATE POLICY commission_select ON commission_entries AS PERMISSIVE FOR SELECT TO app_restricted USING (app_role() = 'associate' AND associate_id = app_uid());
--> statement-breakpoint
CREATE POLICY payouts_select ON payouts AS PERMISSIVE FOR SELECT TO app_restricted USING (app_role() = 'associate' AND associate_id = app_uid());
--> statement-breakpoint
CREATE POLICY payout_items_select ON payout_items AS PERMISSIVE FOR SELECT TO app_restricted USING (payout_id IN (SELECT id FROM payouts));
--> statement-breakpoint
CREATE POLICY associates_select ON associates AS PERMISSIVE FOR SELECT TO app_restricted USING (user_id = app_uid());
--> statement-breakpoint
CREATE POLICY users_select ON users AS PERMISSIVE FOR SELECT TO app_restricted USING (id = app_uid());
--> statement-breakpoint
CREATE POLICY audit_insert ON audit_logs AS PERMISSIVE FOR INSERT TO app_restricted WITH CHECK (actor_id = app_uid());

-- Add self-service account deletion lifecycle columns on customer_users
-- Safe to run repeatedly (idempotent).

alter table public.customer_users
  add column if not exists deletion_requested_at timestamptz null,
  add column if not exists deletion_scheduled_for timestamptz null,
  add column if not exists deleted_at timestamptz null;

create index if not exists idx_customer_users_deletion_scheduled
  on public.customer_users (deletion_scheduled_for)
  where deletion_requested_at is not null and deleted_at is null;

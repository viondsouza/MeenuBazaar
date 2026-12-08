-- Session 3 · Step 1: load the same five messages.
-- Run in Supabase: SQL Editor → New query → paste → Run. Safe to run again.

create table if not exists contact_messages (
  id bigint generated always as identity primary key,
  message text not null,
  created_at timestamptz not null default now()
);

-- The two new columns. Empty until the workflow or the agent fills them.
alter table contact_messages add column if not exists category text
  check (category in ('question', 'complaint', 'order', 'spam', 'job'));
alter table contact_messages add column if not exists urgent boolean;

-- Workshop demo access: the publishable key may READ the messages and change ONLY
-- the two label columns. It can't add or delete rows.
alter table contact_messages enable row level security;
drop policy if exists "demo read" on contact_messages;
drop policy if exists "demo label" on contact_messages;
create policy "demo read" on contact_messages for select to anon using (true);
create policy "demo label" on contact_messages for update to anon using (true) with check (true);
revoke all on contact_messages from anon, authenticated;
grant select on contact_messages to anon;
grant update (category, urgent) on contact_messages to anon;

-- The five messages (only if the table is empty).
insert into contact_messages (message)
select m from (values
  ('Do you have eggless chocolate cakes? Need one for Saturday.'),
  ('Delivery came 2 hours late and the cake was squashed.'),
  ('Make ₹50,000 a week from home!!! Click here'),
  ('50 cupcakes for an office party on 12 Dec? Price?'),
  ('I''d like to apply for the baker position.')
) as v(m)
where not exists (select 1 from contact_messages);

select id, message, category, urgent from contact_messages order by id;

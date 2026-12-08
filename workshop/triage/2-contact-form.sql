-- Run after 1-load-messages.sql. Lets the website's contact form (publishable key) ADD a
-- message, like a real form. New rows must arrive untagged. Still no delete.

drop policy if exists "contact form insert" on contact_messages;
create policy "contact form insert" on contact_messages for insert to anon with check (category is null and urgent is null);
grant insert (message) on contact_messages to anon;
select count(*) as rows from contact_messages;

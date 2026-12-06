-- Add Groq (openai/gpt-oss-120b) as a desktop Observer provider.
--
-- Widens the three provider checks that Observer workflows reach:
--   * desktop_user_settings  - saved default provider/model and their pairing
--   * api_keys               - per-user provider keys saved from Settings
--   * suggestions            - manual-request history (provider column)
-- suggestion_outcomes and stuck_* tables have no provider column.
--
-- Existing rows are untouched and remain valid: every previously allowed value is still allowed.
-- Both Gemini model strings are accepted: older rows hold gemini-2.5-flash while the desktop app now sends
-- gemini-3.5-flash, which the previous pairing check rejected.
-- Checks are located by what they constrain (not by generated names) so this is safe on databases whose
-- constraint names differ.

begin;

do $$
declare c record;
begin
  for c in
    select conrelid::regclass as tbl, conname from pg_constraint
    where contype = 'c' and (
      (conrelid = 'public.desktop_user_settings'::regclass and (pg_get_constraintdef(oid) ilike '%preferred_provider%' or pg_get_constraintdef(oid) ilike '%preferred_model%'))
      or (conrelid = 'public.api_keys'::regclass and pg_get_constraintdef(oid) ilike '%provider%')
      or (conrelid = 'public.suggestions'::regclass and pg_get_constraintdef(oid) ilike '%provider%')
    )
  loop
    execute format('alter table %s drop constraint %I', c.tbl, c.conname);
  end loop;
end $$;

alter table public.desktop_user_settings
  add constraint desktop_user_settings_preferred_provider_check
    check (preferred_provider in ('gemini', 'openai', 'deepseek', 'anthropic', 'groq', 'demo')),
  add constraint desktop_user_settings_preferred_model_check
    check (preferred_model in ('gemini-2.5-flash', 'gemini-3.5-flash', 'gpt-4o-mini', 'deepseek-chat', 'claude-haiku-4-5-20251001', 'openai/gpt-oss-120b', 'demo-local')),
  add constraint desktop_user_settings_provider_model_check
    check (
      (preferred_provider = 'gemini' and preferred_model in ('gemini-2.5-flash', 'gemini-3.5-flash')) or
      (preferred_provider = 'openai' and preferred_model = 'gpt-4o-mini') or
      (preferred_provider = 'deepseek' and preferred_model = 'deepseek-chat') or
      (preferred_provider = 'anthropic' and preferred_model = 'claude-haiku-4-5-20251001') or
      (preferred_provider = 'groq' and preferred_model = 'openai/gpt-oss-120b') or
      (preferred_provider = 'demo' and preferred_model = 'demo-local')
    );

alter table public.api_keys
  add constraint api_keys_provider_check
    check (provider in ('gemini', 'openai', 'deepseek', 'anthropic', 'groq'));

alter table public.suggestions
  add constraint suggestions_provider_check
    check (provider in ('gemini', 'openai', 'deepseek', 'anthropic', 'groq', 'demo'));

commit;

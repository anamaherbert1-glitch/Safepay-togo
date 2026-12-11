-- Personal permanent user QR code on account creation & direct scan-to-send without escrow

alter table public.profiles
  add column if not exists qr_code text;

create or replace function public.assign_profile_qr_code()
returns trigger
language plpgsql
as $function$
begin
  if new.qr_code is null or length(trim(new.qr_code)) = 0 then
    new.qr_code := 'CY-' || upper(substr(md5(coalesce(new.id::text, '') || ':' || coalesce(new.phone, '')), 1, 8));
  end if;
  return new;
end;
$function$;

drop trigger if exists trg_profiles_assign_qr_code on public.profiles;
create trigger trg_profiles_assign_qr_code
  before insert or update on public.profiles
  for each row execute function public.assign_profile_qr_code();

update public.profiles
set qr_code = 'CY-' || upper(substr(md5(coalesce(id::text, '') || ':' || coalesce(phone, '')), 1, 8))
where qr_code is null or length(trim(qr_code)) = 0;

create unique index if not exists profiles_qr_code_idx
  on public.profiles (qr_code)
  where qr_code is not null;

-- Leads CME: o acesso inicial passa a seguir a Carteira E a WIP VN (tab 'retails'), não só a Carteira.
-- Para cada célula (local × equipa) de cada perfil não administrador, 'leads-cme' fica com o nível mais
-- alto entre 'carteira' e 'retails' (edit > view). Só sobe: nunca baixa nem retira um valor já dado.
-- Idempotente; o resto ajusta-se na matriz do tab Utilizadores.
update public.app_roles r
   set permissions_matriz = (
         select coalesce(jsonb_object_agg(l.key, coalesce((
           select jsonb_object_agg(
                    e.key,
                    case
                      when want.nivel is not null
                           and (case e.value->>'leads-cme' when 'edit' then 2 when 'view' then 1 else 0 end)
                               < (case want.nivel when 'edit' then 2 else 1 end)
                      then e.value || jsonb_build_object('leads-cme', want.nivel)
                      else e.value
                    end)
             from jsonb_each(l.value) e
             cross join lateral (
               select case
                        when 'edit' in (e.value->>'carteira', e.value->>'retails') then 'edit'
                        when 'view' in (e.value->>'carteira', e.value->>'retails') then 'view'
                      end as nivel
             ) want
         ), '{}'::jsonb)), '{}'::jsonb)
           from jsonb_each(r.permissions_matriz) l
       ),
       updated_at = now()
 where not r.is_admin
   and jsonb_typeof(r.permissions_matriz) = 'object'
   and r.permissions_matriz <> '{}'::jsonb;

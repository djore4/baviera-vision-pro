-- Kaizen · Bizagi: novo sub-tab (chave 'bizagi'), só consulta. Lê control_records, que já tem a sua RLS;
-- esta chave só decide quem vê o sub-tab.
-- Acesso inicial: em cada célula (local × equipa) de cada perfil não administrador, 'bizagi' fica 'view'
-- onde já houver acesso (view ou edit) à WIP VN ('retails'), à Carteira ou às Leads CME. Só sobe: não
-- mexe onde 'bizagi' já tem valor. Idempotente; o resto ajusta-se na matriz do tab Utilizadores.
update public.app_roles r
   set permissions_matriz = (
         select coalesce(jsonb_object_agg(l.key, coalesce((
           select jsonb_object_agg(
                    e.key,
                    case
                      when not (e.value ? 'bizagi')
                           and ('view' in (e.value->>'retails', e.value->>'carteira', e.value->>'leads-cme')
                                or 'edit' in (e.value->>'retails', e.value->>'carteira', e.value->>'leads-cme'))
                      then e.value || jsonb_build_object('bizagi', 'view')
                      else e.value
                    end)
             from jsonb_each(l.value) e
         ), '{}'::jsonb)), '{}'::jsonb)
           from jsonb_each(r.permissions_matriz) l
       ),
       updated_at = now()
 where not r.is_admin
   and jsonb_typeof(r.permissions_matriz) = 'object'
   and r.permissions_matriz <> '{}'::jsonb;

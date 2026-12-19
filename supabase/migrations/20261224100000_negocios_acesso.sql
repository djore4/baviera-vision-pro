-- Negócios (chave 'negocio') substitui os tabs WIP VN ('retails'), Produção e Carteira, que vão para o Arquivo
-- e saem da matriz de permissões. Esta chave só decide quem vê o tab: os dados continuam com a sua RLS.
-- Acesso inicial: em cada célula (local × equipa) de cada perfil não administrador, 'negocio' fica com o
-- nível mais alto entre 'retails', 'producao' e 'carteira' (edit > view). Só sobe: não mexe onde 'negocio'
-- já tem valor. Idempotente; o resto ajusta-se na matriz do tab Utilizadores.
update public.app_roles r
   set permissions_matriz = (
         select coalesce(jsonb_object_agg(l.key, coalesce((
           select jsonb_object_agg(
                    e.key,
                    case
                      when e.value ? 'negocio' then e.value
                      when 'edit' in (e.value->>'retails', e.value->>'producao', e.value->>'carteira')
                        then e.value || jsonb_build_object('negocio', 'edit')
                      when 'view' in (e.value->>'retails', e.value->>'producao', e.value->>'carteira')
                        then e.value || jsonb_build_object('negocio', 'view')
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

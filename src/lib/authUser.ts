import { supabase } from "@/integrations/supabase/client";
import type { User } from "@supabase/supabase-js";

/**
 * Usuário logado SEM ida ao servidor.
 *
 * `supabase.auth.getUser()` faz uma requisição ao Supabase Auth toda vez que é
 * chamado — o CRM fazia isso em quase toda ação (criar cliente, visita,
 * carregar telas), somando centenas de milissegundos a cada clique.
 * `getSession()` lê a sessão já guardada no aparelho (e renova o token sozinho
 * quando precisa). A segurança continua no banco: o RLS valida o token em
 * cada consulta.
 *
 * Mesmo formato de retorno de getUser(), para trocar sem mexer no resto.
 */
export async function getAuthUser(): Promise<{ data: { user: User | null }; error: null }> {
  const { data } = await supabase.auth.getSession();
  return { data: { user: data.session?.user ?? null }, error: null };
}

export async function getAuthUserId(): Promise<string | null> {
  const { data } = await supabase.auth.getSession();
  return data.session?.user?.id ?? null;
}

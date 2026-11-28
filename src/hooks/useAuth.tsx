import { useEffect, useState } from "react";
import { Session, User } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";

export function useAuth() {
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    // Só atualiza o estado quando algo REALMENTE muda (id do usuário ou token).
    // Evita re-render de toda a árvore /admin em eventos de foco/refresh de token
    // do Supabase, que causavam cliques "perdidos" (precisar clicar várias vezes).
    const apply = (next: Session | null) => {
      setSession((prev) => (prev?.access_token === next?.access_token ? prev : next));
      setUser((prev) => (prev?.id === next?.user?.id ? prev : (next?.user ?? null)));
      setLoading((prev) => (prev ? false : prev));
    };

    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      (_event, session) => apply(session)
    );

    supabase.auth.getSession().then(({ data: { session } }) => apply(session));

    return () => subscription.unsubscribe();
  }, []);

  const signOut = async () => {
    await supabase.auth.signOut();
  };

  return { session, user, loading, signOut };
}

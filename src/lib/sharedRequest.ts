/**
 * Junta leituras iguais que acontecem ao mesmo tempo numa única requisição.
 *
 * O Dashboard, por exemplo, pedia a lista de contratos 4 vezes, pagamentos 3,
 * despesas 3… em cadeias que esperavam umas às outras. Agora, enquanto uma
 * leitura está em andamento, quem pedir a mesma coisa recebe o mesmo
 * resultado. Não é cache: assim que a resposta chega, a próxima chamada busca
 * de novo — então nada fica desatualizado depois de criar/editar algo.
 */
const inflight = new Map<string, Promise<unknown>>();

export function sharedRequest<T>(key: string, fn: () => Promise<T>): Promise<T> {
  let p = inflight.get(key) as Promise<T> | undefined;
  if (!p) {
    p = fn().finally(() => inflight.delete(key));
    inflight.set(key, p);
  }
  // Cópia rasa por chamador: ordenar/filtrar em uma tela não mexe na outra.
  return p.then((r) => (Array.isArray(r) ? ([...r] as unknown as T) : r));
}
